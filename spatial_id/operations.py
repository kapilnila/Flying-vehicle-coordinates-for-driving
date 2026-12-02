"""Freshness and bounded radius queries over latest original vehicle observations."""
import math

from .errors import ValidationError
from .trajectory import haversine_m


def observation(record, now_ms, stale_after_ms):
    age = now_ms - record["captured_at_ms"]
    return dict(record, age_ms=age, freshness=("future" if age < 0 else
                "stale" if age > stale_after_ms else "fresh"))


def fleet_page(store, limit=200, after=None, stale_after_ms=60000):
    page = store.fleet(limit, after)
    page["items"] = [observation(r, page["observed_at_ms"], stale_after_ms) for r in page["items"]]
    page["counts"] = {status: sum(r["freshness"] == status for r in page["items"])
                      for status in ("fresh", "stale", "future")}
    page["stale_after_ms"] = stale_after_ms
    return page


def nearby(store, latitude, longitude, radius_m, stale_after_ms=60000, limit=200, exclude_vehicle=None):
    for name, value, low, high in (("latitude", latitude, -90, 90),
                                   ("longitude", longitude, -180, 180),
                                   ("radius_m", radius_m, 0, 1000000)):
        if not math.isfinite(value) or not low <= value <= high:
            raise ValidationError(f"invalid {name}")
    if longitude == 180 or radius_m <= 0:
        raise ValidationError("longitude must be below 180 and radius_m must be positive")
    records, now, scan_truncated = store.nearby_candidates()
    matches = []
    for record in records:
        item = observation(record, now, stale_after_ms)
        if item["freshness"] != "fresh" or item["vehicle_id"] == exclude_vehicle:
            continue
        distance = haversine_m(latitude, longitude, item["latitude"], item["longitude"])
        if distance <= radius_m:
            matches.append(dict(item, ground_distance_m=distance))
    matches.sort(key=lambda item: (item["ground_distance_m"], item["vehicle_id"]))
    for item in matches:
        item["ground_distance_m"] = round(item["ground_distance_m"], 3)
    return {"items": matches[:limit], "observed_at_ms": now, "radius_m": radius_m,
            "center": {"latitude": latitude, "longitude": longitude},
            "distance_model": "haversine_ground", "stale_after_ms": stale_after_ms,
            "scanned_vehicles": len(records), "matched_in_scan": len(matches),
            "scan_truncated": scan_truncated, "results_truncated": len(matches) > limit,
            "complete": not scan_truncated and len(matches) <= limit}
