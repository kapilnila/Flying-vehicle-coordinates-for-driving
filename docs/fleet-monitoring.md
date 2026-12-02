# Fleet visibility and nearby vehicles

Open **Operations** in the dashboard to monitor saved vehicle observations.
The feed refreshes five seconds after the previous request finishes. Requests do
not overlap. Pause/resume, manual refresh, and retry controls are available.
Navigating away aborts pending requests and stops polling.

## Latest position and freshness

Each named vehicle appears once, using the greatest `(captured_at_ms, id)`.
An older sample arriving later stays in history without replacing that position.
An equal capture time is resolved deterministically by ID. Records without a
vehicle identifier cannot be grouped into vehicles and are excluded.

The database supplies `observed_at_ms` in the same read transaction. Freshness
is calculated from `observed_at_ms - captured_at_ms`:

| State | Rule |
|---|---|
| `future` | Capture time is after the snapshot time |
| `fresh` | Age is between zero and `stale_after_ms`, inclusive |
| `stale` | Age exceeds the threshold |

The default freshness threshold is 60 seconds. The API allows 1 second through
24 hours. The nearby search form also applies this threshold to the fleet view.
Statuses describe the last successful snapshot. The timestamp remains visible
when paused or disconnected; the dashboard retains observations on refresh
failure rather than replacing them with zero counts or an empty fleet.

## Fleet endpoint

```http
GET /v1/fleet?limit=200&stale_after_ms=60000
GET /v1/fleet?limit=200&after=VEH-1024
```

Response fields are `items`, `next_cursor`, `observed_at_ms`, `counts`, and
`stale_after_ms`. Each item includes original coordinates, altitude, speed,
vehicle class, capture/generation times, ID, `age_ms`, and `freshness`.
Vehicle IDs are ordered by the database collation. Pass `next_cursor` unchanged
as `after`. The limit is 1–1,000. Dashboard pages contain up to 200 vehicles.
Counts, the text filter, and the coordinate overview apply to the current page.

Paging is a live view, not a frozen cross-page snapshot. A newly added vehicle
whose key precedes the current cursor appears when the first page is revisited.

## Nearby endpoint

```http
GET /v1/fleet/nearby?latitude=12.9716&longitude=77.5946&radius_m=1000
    &stale_after_ms=60000&limit=200&exclude_vehicle=VEH-1024
```

Only fresh latest observations qualify. Selecting **Nearby** on a vehicle uses
its snapshot coordinates as the center and excludes that vehicle. The center is
fixed until selected again or the form is submitted; it does not follow a moving
vehicle automatically. Results refresh while monitoring is active.

The query uses Haversine ground distance on a mean-radius sphere. It handles
the date line and poles. The radius is positive and at most 1,000,000 metres.
Latitude accepts [-90, 90] and longitude [-180, 180). Results include
`ground_distance_m`, sort by exact distance then vehicle ID, and report distances
rounded to millimetres. Membership uses the unrounded distance and includes the
radius boundary. Altitude remains visible but does not affect membership because
observations can have different or unknown altitude reference systems.

The first version performs an exact scan of up to 10,000 latest vehicle
observations, independently of the current dashboard page. It does not claim a
spatial index. Existing vehicle-history indexes support selecting latest records;
large historical datasets can still make the query expensive. Latest-record
comparisons use the `(captured_at_ms, id)` row value so the database can apply
the composite index range rather than filter older records one at a time. Existing request
and statement deadlines bound failures. A latest-position projection with a
spatial index is the next scaling step.

`scanned_vehicles` and `matched_in_scan` describe the scanned snapshot.
`scan_truncated` means the fleet exceeded the 10,000-vehicle cap.
`results_truncated` means more matches were found than the requested result
limit. `complete` is true only when neither cap truncated the answer. The UI
shows a partial-results notice whenever completeness is false.

## Coordinate overview and following

The fleet overview is an interactive coordinate plot with north up and east right.
It is not a geographic basemap or a distance-preserving projection. Longitudes
unwrap around the first point to keep nearby date-line crossings adjacent.
Select a point to search nearby; use **Follow** to open the existing single-vehicle
live map and latest 100-record trail. Its coordinate-plot fallback works when
Google Maps is not configured or unavailable.

## Access and verification

Fleet endpoints use the existing API bearer token. `PUBLIC_API=true` explicitly
makes them public along with the existing vehicle history endpoints. Do not use
public mode for private fleet data. No separate telemetry ingestion protocol is
introduced: vehicles or simulators continue posting observations to `POST /v1/ids`.

Focused checks:

```powershell
.venv\Scripts\python -m pytest tests/test_operations.py -q
# With the application running, from frontend/:
$env:BASE_URL='http://localhost:18081'
npx playwright test tests/operations.spec.ts
```

API tests cover late arrivals, tie-breaking, unnamed records, paging, freshness,
radius membership, stale/future exclusion, date-line/pole cases, malformed
parameters, access controls, bounded scans, and storage failure. Browser checks
exercise real ingestion, fleet visibility, range search, following, disconnect,
retry, and mobile layout. Geofence rules and alert delivery remain outside this
first fleet-monitoring increment.
