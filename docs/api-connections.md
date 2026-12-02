# API Connections console and external telemetry import

Open **API Connections** in the dashboard. The page has shared destination
connection settings and two tools: **Call data APIs** and **Import external
telemetry**. It starts with the current dashboard origin.

## Connect to a Spatial ID service

1. Enter an API origin such as `http://localhost:18081` or an HTTPS service origin.
   An origin has no path, query, fragment, or embedded credentials.
2. Enter that service's API token if required, then select **Apply connection**.
3. Select **Test connection**. It reads configuration, liveness, readiness, and
   one fleet record to verify both availability and vehicle-API access.

These settings affect this console only. Other dashboard pages continue using
their existing same-origin connection. Settings and credentials remain in memory
while this page is open; navigating away or reloading clears console-specific
settings. The sidebar token, if already supplied, initializes the console token.
Changing the destination clears import previews and reports. Active imports
disable connection changes so their destination cannot change halfway through.

Remote origins must permit browser access through CORS, including authorization
headers and preflight requests. An HTTPS dashboard generally requires HTTPS API
origins. Source APIs requiring OAuth flows, cookies, redirects, vendor SDKs, or
server-side credentials need a provider-specific integration; this page is a
direct JSON API connector. It introduces no arbitrary server-side URL proxy.

## Call data APIs

The endpoint selector covers generation, decoding, saved records, vehicle
history/latest/export, trajectories, routes, fleet/nearby queries, readiness,
liveness, process statistics, Prometheus metrics, and operator request logs/points.
Fault-testing controls remain in Test Lab.

Fill the relevant fields and select **Send API request**. The response panel
shows HTTP status, elapsed time, request ID, replay header, and JSON or text.
Non-success HTTP responses stay visible with their status and error body.
Network errors include retry guidance. Responses can be downloaded, and a returned
history/fleet cursor can populate the next request. **Copy cURL** replaces tokens
with placeholders; copy access requires HTTPS or localhost and browser permission.
The last ten completed calls retain metadata only, not request headers or bodies.

**Generate IDs and save records** requires selecting its endpoint and explicitly
sending generation JSON. The current idempotency key survives repeated sends.
Editing the JSON or selecting **Start a new generation request** creates a new
key. After an uncertain outcome, keep the original JSON/key and resend it before
making a new logical observation.

Operator routes require their distinct operator credential, entered separately.
The normal API token is never substituted for the operator token.

### History collection and limits

**Collect history pages** follows the selected vehicle's history cursor and time
filters, using pages of 1,000. It collects at most ten pages / 10,000 records /
8 MiB. Its response includes `complete` and `next_cursor`; a limit must not be
mistaken for the end of history. Collection is a live read, not a frozen snapshot.
Individual responses and JSONL export previews are limited to 2 MiB, and each
HTTP request has a 12-second browser timeout. Cancellation does not undo a
generation that has already committed.

The Docker Nginx gateway and Vite proxy forward `/livez`, `/readyz`, `/healthz`,
`/stats`, and `/metrics` to the backend so the console receives API output rather
than the SPA HTML fallback. API authentication behavior is unchanged.

## Import external GPS / fleet data

1. Select **Import external telemetry**.
2. Enter the source URL, choose no authentication, a bearer token, or `X-API-Key`,
   and select **Fetch external data**. Fetching does not save records. Alternatively,
   paste an API JSON response when the provider does not allow browser CORS.
3. Set **Records array path** to the array, for example `vehicles` or
   `data.positions`. Leave it empty for a root JSON array.
4. Map each field using dot paths such as `device.id` or `position.latitude`.
   Review capture-time format, source speed units, and altitude reference.
5. Select **Preview mapped observations**. Every row must validate before the
   import button becomes available. Inspect the normalized coordinates and times.
6. Select **Import observations** to save them, then review/download the report.

Supported capture-time formats are Unix milliseconds, Unix seconds, and ISO 8601
strings carrying `Z` or an explicit timezone offset. Coordinates are degrees;
altitude must be metres. Speed accepts metres/second or kilometres/hour and is
converted to metres/second. Vehicle identifiers must be stable supported strings.
The vehicle class defaults to 0 when absent or unmapped. All other mapped fields
are required; missing positions, altitude, speed, or timestamps are not invented.

Example source response:

```json
{"vehicles":[{"vehicle_id":"GPS-01","latitude":12.9716,"longitude":77.5946,
"altitude_m":120,"speed_mps":10,"captured_at_ms":1796169600000,"vehicle_class":0}]}
```

Source IDs do not replace generated spatial IDs. The server continues validating,
allocating IDs, and saving records through `POST /v1/ids`.
Only the mapped normalized observation fields are saved; additional provider
fields remain in the preview JSON and are not copied into event records.

### Retry identity and partial results

Each normalized observation receives the key `external-<SHA-256(payload)>`.
The payload includes the vehicle ID, capture time, coordinates, altitude,
altitude reference, speed, class, and `count: 1` in a fixed field order. Identical
normalized observations use the same key across retries, previews, and reloads.
Changing observation values changes the key. Exact identical observations from
different feeds deliberately converge to one stored logical observation.

Each row is an independent durable transaction, so an import can partially
complete. Reports distinguish `committed`, `replayed`, `rejected`, and `uncertain`.
The run stops on the first failure. A lost response may follow a successful
commit; retry the unchanged preview to recover the original result safely. Review
the attempted count against the total to identify observations not yet attempted.
Leaving the page stops browser work and does not undo committed observations.

Limits are a 2 MiB source response, 100 observations per run, a 12-second timeout
per request, and a 60-second import deadline. Oversized source arrays are rejected
as a whole before any import. Fetch smaller source pages explicitly. Automatic
feed pagination, background polling, durable connector credentials, and vendor
OAuth are future integration work. Stable-key hashing requires HTTPS or localhost.

Source credentials go only to the configured source; the destination API token
goes only to the destination. Both use browser fetch with omitted cookies and
redirect rejection. Neither credential is included in reports or recent-call
metadata. The import report contains vehicle identifiers, generated IDs, and
retry keys, so treat it as operational data.

## Verification

The focused browser suite is `frontend/tests/api-connections.spec.ts`. It uses a
mock external provider response and the real local PostgreSQL-backed destination
for import and retrieval. It checks mapping/unit conversion, validation before
any writes, replay after commit with a dropped response, history pagination,
token isolation, visible HTTP errors, console-state reset, and mobile layout.
No real third-party provider integration is claimed without its URL and credentials.

The Docker browser test marks only its internal `http://gateway` address as a
secure test origin so SHA-256 and clipboard APIs match localhost/HTTPS behavior.
This flag is confined to the test runner and is not shipped to application users.
