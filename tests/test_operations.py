import time

import pytest
from fastapi.testclient import TestClient

from spatial_id.api import create_app
from spatial_id.operations import nearby


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(database_url=str(tmp_path / "fleet.db"))) as active:
        yield active


def save(client, vehicle, stamp, **overrides):
    payload = dict(vehicle_id=vehicle, captured_at_ms=stamp, latitude=0, longitude=0,
                   altitude_m=0, speed_mps=4)
    payload.update(overrides)
    response = client.post("/v1/ids", json=payload)
    assert response.status_code == 201, response.text
    return response.json()["ids"]


def test_latest_per_vehicle_pagination_and_late_events(client):
    now = time.time_ns() // 1000000
    save(client, "A", now - 1000, latitude=1)
    newest = save(client, "A", now, latitude=2, count=3)
    save(client, "A", now - 500, latitude=3)
    save(client, "B", now - 120000)
    save(client, "C", now + 120000)
    save(client, None, now)
    page = client.get("/v1/fleet?limit=2").json()
    assert [v["vehicle_id"] for v in page["items"]] == ["A", "B"]
    assert page["items"][0]["id"] == max(newest)
    assert page["items"][0]["latitude"] == 2
    assert page["counts"] == {"fresh": 1, "stale": 1, "future": 0}
    second = client.get("/v1/fleet", params={"after": page["next_cursor"], "limit": 2}).json()
    assert [v["vehicle_id"] for v in second["items"]] == ["C"]
    assert second["items"][0]["freshness"] == "future"
    assert second["next_cursor"] is None


def test_radius_latest_positions_freshness_exclusion_and_limits(client):
    now = time.time_ns() // 1000000 - 1000
    save(client, "center", now)
    save(client, "near", now, longitude=.001, altitude_m=2000)
    save(client, "far", now, longitude=1)
    save(client, "far", now - 500, longitude=0)  # historical proximity must not count
    save(client, "stale", now - 120000)
    save(client, "future", now + 120000)
    result = client.get("/v1/fleet/nearby", params={"latitude": 0, "longitude": 0,
                        "radius_m": 200, "exclude_vehicle": "center"}).json()
    assert [v["vehicle_id"] for v in result["items"]] == ["near"]
    assert result["items"][0]["ground_distance_m"] == pytest.approx(111.195, abs=.001)
    assert result["complete"] is True
    limited = client.get("/v1/fleet/nearby?latitude=0&longitude=0&radius_m=200&limit=1").json()
    assert limited["matched_in_scan"] == 2
    assert limited["items"][0]["vehicle_id"] == "center"
    assert limited["results_truncated"] is True
    assert limited["complete"] is False


def test_dateline_poles_and_empty(client):
    assert client.get("/v1/fleet").json()["items"] == []
    empty = client.get("/v1/fleet/nearby?latitude=0&longitude=0").json()
    assert empty["items"] == [] and empty["complete"] is True
    now = time.time_ns() // 1000000 - 1000
    save(client, "dateline", now, longitude=-179.999)
    save(client, "pole", now, latitude=90, longitude=-100)
    assert client.get("/v1/fleet/nearby?latitude=0&longitude=179.999&radius_m=300").json()["items"][0]["vehicle_id"] == "dateline"
    assert client.get("/v1/fleet/nearby?latitude=90&longitude=100&radius_m=1").json()["items"][0]["vehicle_id"] == "pole"


@pytest.mark.parametrize("query", ["latitude=nan&longitude=0", "latitude=91&longitude=0",
    "latitude=0&longitude=180", "latitude=0&longitude=inf", "latitude=0&longitude=0&radius_m=0",
    "latitude=0&longitude=0&radius_m=1000001", "latitude=0&longitude=0&limit=1001",
    "latitude=0&longitude=0&stale_after_ms=0", "latitude=0&longitude=0&exclude_vehicle=bad/name"])
def test_invalid_range_queries(client, query):
    assert client.get("/v1/fleet/nearby?" + query).status_code == 400


def test_scan_cap_is_explicit_and_feed_failure_not_empty(client, monkeypatch):
    assert client.get("/v1/fleet?limit=1001").status_code == 400
    assert client.get("/v1/fleet?after=bad/name").status_code == 400
    class CappedStore:
        def nearby_candidates(self):
            return [], 100000, True
    assert nearby(CappedStore(), 0, 0, 500)["complete"] is False
    def failed(*args):
        raise OSError("offline")
    monkeypatch.setattr(client.app.state.store, "fleet", failed)
    response = client.get("/v1/fleet")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "storage_unavailable"


def test_fleet_respects_api_auth_and_explicit_public_mode(tmp_path, monkeypatch):
    with TestClient(create_app(database_url=str(tmp_path / "private.db"), token="secret")) as api:
        assert api.get("/v1/fleet").status_code == 401
        assert api.get("/v1/fleet", headers={"Authorization": "Bearer secret"}).status_code == 200
    monkeypatch.setenv("PUBLIC_API", "true")
    with TestClient(create_app(database_url=str(tmp_path / "public.db"), token="secret")) as api:
        assert api.get("/v1/fleet").status_code == 200
