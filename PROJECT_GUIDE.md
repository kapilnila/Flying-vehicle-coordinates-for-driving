# Distributed Spatial ID System — Complete Project Guide

**Repository guide prepared on 5 December 2026.** This is a single-file explanation of the current implementation, how to run it, why it works, what was tested, and how to discuss it in an interview.

The latest documented Python verification is from **2 December 2026**; the latest documented browser verification is from **4 December 2026**. Benchmark figures are from **21 October 2026**. Creating this guide does not constitute a new test or benchmark run.

**Suggested reading:** start with sections 1–7 for the core design, section 14 to run it, sections 16–19 for failures and evidence, and section 23 to prepare a demonstration or interview explanation.

## Contents

1. [The project in plain English](#1-the-project-in-plain-english)
2. [What exists today](#2-what-exists-today)
3. [Architecture and deployment modes](#3-architecture-and-deployment-modes)
4. [The 128-bit ID algorithm](#4-the-128-bit-id-algorithm)
5. [A worked example](#5-a-worked-example)
6. [Concurrency, clocks, and uniqueness](#6-concurrency-clocks-and-uniqueness)
7. [Durable generation and retries](#7-durable-generation-and-retries)
8. [Database tables and history](#8-database-tables-and-history)
9. [HTTP API reference](#9-http-api-reference)
10. [Dashboard walkthrough](#10-dashboard-walkthrough)
11. [Movement paths and A*](#11-movement-paths-and-a)
12. [Fleet visibility and nearby vehicles](#12-fleet-visibility-and-nearby-vehicles)
13. [API connections and external imports](#13-api-connections-and-external-imports)
14. [Run the application](#14-run-the-application)
15. [Use the Python library and CLI](#15-use-the-python-library-and-cli)
16. [Failure handling and the Test Lab](#16-failure-handling-and-the-test-lab)
17. [Monitoring and troubleshooting](#17-monitoring-and-troubleshooting)
18. [Backups, restore, and migrations](#18-backups-restore-and-migrations)
19. [Testing and measured results](#19-testing-and-measured-results)
20. [Security and production boundaries](#20-security-and-production-boundaries)
21. [Code map and development workflow](#21-code-map-and-development-workflow)
22. [Design decisions and complexity](#22-design-decisions-and-complexity)
23. [Interview explanation and demo](#23-interview-explanation-and-demo)
24. [Future improvements and glossary](#24-future-improvements-and-glossary)

## 1. The project in plain English

Imagine a vehicle sending a position sample: latitude, longitude, altitude, speed, and capture time. A client submits that observation to this system. The system generates a permanent identifier, saves the original observation, and makes it available for history and monitoring.

The identifier is a **128-bit value represented as 32 lowercase hexadecimal characters**. It embeds generation time and approximate spatial metadata. It can be decoded without consulting a database.

The difficult engineering problem is coordinating concurrent generators and preserving correctness when requests are retried, clocks move backward, a worker pauses, the database disconnects, or a response is lost after a successful commit.

The project therefore has two distinct layers:

| Layer | Responsibility |
|---|---|
| Core Python library | Validate coordinates, quantize fields, pack/decode IDs, and coordinate threads within one generator |
| Durable application | Coordinate workers through one database, save records atomically, resolve retries, serve history, and expose operations/test tools |

The core generator does not need a database. Its caller must safely assign worker IDs. The application adds database-backed ownership and restart coordination.

**The system consumes coordinates; it does not manufacture real GPS measurements.** Device location is an optional browser input, and external telemetry import is an optional connector. Repeating a coordinate in a batch produces multiple event IDs at that coordinate; it does not simulate movement.

This is a systems-engineering portfolio/reference application. It is not flight control, collision avoidance, autonomous navigation, or a safety-certified fleet platform.

## 2. What exists today

| Area | Implemented capability |
|---|---|
| ID library | Dependency-free Python runtime, thread-safe generator, immutable decode/cell types, validation and clock/sequence errors |
| CLI | Generate, decode, benchmark, and run the durable HTTP service |
| Generation API | Strict JSON, batches of 1–1,000, optional vehicle/capture metadata, durable records |
| Coordination | Worker leases, increasing fencing tokens, persisted timestamp/sequence, transactional locking |
| Retry handling | Stable idempotency keys, normalized payload fingerprints, stored responses, conflict detection |
| Storage | Shared PostgreSQL or separately selected standalone SQLite |
| History | Capture-time filters, cursor pagination, latest record, record details, JSONL export |
| Paths | Consecutive-event validation, explained gaps, bounded derived graphs, A* over accepted edges |
| Fleet operations | Latest observations, freshness, coordinate overview, bounded nearby search, following |
| API console | Destination connection checks, API calls, response inspection, paginated collection, masked cURL |
| Telemetry import | Browser JSON fetch/paste, field mapping, unit/time conversion, validation, stable per-row retry keys |
| UI | React/TypeScript dashboard, keyboard tool switcher, responsive layouts, saved appearance settings |
| Monitoring | Liveness/readiness, process statistics, Prometheus counters and latency histograms |
| Failure testing | Bounded load/latency/disconnect scenarios, cancellation, independent network-fault cleanup watchdog |
| Delivery | Docker Compose, migration job, test containers, optional monitoring, repository CI/deployment configuration |

The application package is version **0.3.0**. The encoded ID format is **version 1**, the HTTP prefix is **/v1**, and the current database schema version is **1**. These are separate version numbers.

Not included: road/airspace-aware routing, geofences and alert delivery, vehicle identity management, multi-region allocation, PostgreSQL replication/failover, offline synchronization, durable background feed synchronization, or a complete production identity/security system.

## 3. Architecture and deployment modes

### Networked application

~~~mermaid
flowchart LR
    UI["React / TypeScript browser"] --> G["Nginx gateway"]
    G --> A["FastAPI worker 0"]
    G --> B["FastAPI worker 1"]
    A --> DB[("PostgreSQL primary")]
    B --> DB
    M["Migration job"] --> DB
    P["Prometheus — optional profile"] --> A
    P --> B
~~~

Nginx serves the compiled frontend and proxies API calls. Two API processes have distinct encoded worker IDs. PostgreSQL is the shared durable coordination point and record store. The migration job completes before the APIs start.

Each API is a worker-owning process. Do not configure several independent Uvicorn processes with the same fixed worker ID.

### Failure-testing overlay

~~~mermaid
flowchart LR
    A["API replicas"] --> X["Toxiproxy"]
    X --> DB[("PostgreSQL")]
    G["Gateway"] --> L["Test Lab runner"]
    L --> A
    L --> X
    L --> R[("Separate SQLite report volume")]
    W["Independent watchdog"] --> R
    W --> X
~~~

The testing overlay replaces the APIs' direct database connection with a proxy connection. The runner applies controlled faults. The watchdog restores expired test faults if the runner becomes unavailable.

The separate report volume survives PostgreSQL outages. It is still local storage; it does not protect against loss of the entire host or all its volumes.

### Standalone SQLite

One API and the same frontend/gateway use a persistent SQLite file. Connections use WAL, full synchronization, and foreign keys. Writes serialize through SQLite.

SQLite is an explicitly selected operating mode. PostgreSQL failures never trigger an automatic switch to SQLite.

**Separate databases are separate coordination domains.** Two demo stacks can reuse worker IDs internally, but their generated IDs must not be combined under a global uniqueness claim without additional namespace/ownership coordination.

## 4. The 128-bit ID algorithm

### Layout

Custom epoch: **2026-01-01T00:00:00Z**, Unix milliseconds **1767225600000**.

| Field | Bits | Shift | Encoding |
|---|---:|---:|---|
| Timestamp | 41 | 87 | Milliseconds since custom epoch |
| Version | 4 | 83 | Fixed value 1 |
| Latitude cell | 19 | 64 | 524,288 cells across 180 degrees |
| Longitude cell | 20 | 44 | 1,048,576 cells across 360 degrees |
| Altitude | 12 | 32 | 1 m buckets, offset by 1,024 |
| Speed | 8 | 24 | 1 m/s buckets |
| Vehicle class | 4 | 20 | Integer 0–15 |
| Worker ID | 10 | 10 | Integer 0–1,023 |
| Sequence | 10 | 0 | Integer 0–1,023 |

~~~text
Most significant bit                                          Least significant bit
| timestamp 41 | version 4 | latitude 19 | longitude 20 | altitude 12 |
| speed 8 | vehicle class 4 | worker 10 | sequence 10 |

Total = 41 + 4 + 19 + 20 + 12 + 8 + 4 + 10 + 10 = 128 bits
~~~

Packing uses left shifts and bitwise OR:

~~~text
id = (timestamp << 87)
   | (1 << 83)
   | (latitude_bucket << 64)
   | (longitude_bucket << 44)
   | (altitude_bucket << 32)
   | (speed_bucket << 24)
   | (vehicle_class << 20)
   | (worker_id << 10)
   | sequence
~~~

Canonical text is equivalent to Python's `f"{id:032x}"`. Every character represents four bits.

The timestamp range is `0 .. 2**41 - 1`, approximately 69.7 years. The final representable UTC millisecond is **2095-09-07T15:47:35.551Z**.

### Input validation

| Input | Accepted service range |
|---|---|
| Latitude | Finite number, -90 through 90 inclusive |
| Longitude | Finite number, -180 inclusive through 180 exclusive |
| Altitude | Finite number, -1,024 inclusive through 3,072 exclusive, metres |
| Speed | Finite number, 0 inclusive through 256 exclusive, metres/second |
| Vehicle class | Integer 0–15 |
| Worker ID | Integer 0–1,023 |
| Count | Integer 1–1,000 per HTTP batch |
| Vehicle ID | Optional; 1–128 ASCII letters, digits, dots, underscores, colons, or hyphens |
| Capture time | Optional nonnegative Unix millisecond integer, within the supported datetime range |
| Altitude reference | `unknown` or `msl`; defaults to unknown |

The HTTP boundary rejects numeric strings, booleans used as numbers, non-finite numbers, duplicate JSON keys, unknown fields, malformed JSON, and oversized bodies.

The core Python API converts finite numeric spatial inputs; the HTTP service deliberately adds stricter JSON type validation.

### Quantization

~~~text
latitude_bucket =
    min(524287, floor((latitude + 90) * 524288 / 180))

longitude_bucket =
    floor((longitude + 180) * 1048576 / 360)

altitude_bucket = floor(altitude_m + 1024)
speed_bucket    = floor(speed_mps)
~~~

The latitude endpoint 90 maps to the final cell. Longitude 180 is rejected.

Both angular cell widths are **0.00034332275390625 degrees**. This is about 38 m north/south and about 38 m east/west at the equator. Longitude cells become physically narrower toward the poles.

The core implementation uses the supplied float's exact integer ratio for latitude/longitude bucket selection, avoiding intermediate rounding across adjacent cell boundaries.

For a bucket with global minimum `minimum` and angular width `width`:

~~~text
lower  = minimum + bucket * width
upper  = lower + width
center = (lower + upper) / 2
~~~

Decoding reports these bounds and approximate centers. It cannot recover a precise original measurement. Original normalized inputs are available only if a durable record was saved.

### Decoding and ordering

An individual field is extracted as:

~~~text
field = (id >> shift) & ((1 << field_bits) - 1)
~~~

The decoder accepts a nonnegative 128-bit integer or canonical lowercase hexadecimal string. Uppercase hex, a `0x` prefix, incorrect width, and unsupported versions are rejected.

Fixed-width hexadecimal sorting follows **encoded generation-millisecond order**. It does not guarantee exact creation order inside one millisecond. Across machines, wall-clock skew also prevents an exact global physical-time ordering guarantee.

The format contains neither a checksum nor a cryptographic signature. A syntactically valid decoded ID is not proof that this service issued it.

## 5. A worked example

Use a deterministic clock for an explanation or test, not for a running deployment:

~~~python
from spatial_id import SpatialIdGenerator, decode

generator = SpatialIdGenerator(
    worker_id=21,
    clock=lambda: 1767225601234,  # 1,234 ms after the custom epoch
)
value = generator.generate(
    latitude=12.9716,
    longitude=77.5946,
    altitude_m=120.4,
    speed_mps=17.8,
    vehicle_class=3,
)

print(value)
decoded = decode(value)
print(decoded.to_dict())
~~~

The generated ID is:

~~~text
00000002690c9396b72da47811305400
~~~

| Decoded field | Value |
|---|---|
| Generation time | 2026-01-01T00:00:01.234Z |
| Version | 1 |
| Latitude bucket | 299926 |
| Latitude bounds | [12.971420288085938, 12.971763610839844) |
| Latitude center | 12.97159194946289 |
| Longitude bucket | 750298 |
| Longitude bounds | [77.59437561035156, 77.59471893310547) |
| Longitude center | 77.59454727172852 |
| Altitude bucket / bounds | 1144 / [120, 121) m |
| Speed bucket / bounds | 17 / [17, 18) m/s |
| Vehicle class / worker / sequence | 3 / 21 / 0 |

A second call to this same generator at that millisecond increments the sequence. No database record is created by this Python example.

A database lookup and a decode answer different questions: **decode** explains the embedded buckets; **record retrieval** returns the original saved observation and request metadata.

## 6. Concurrency, clocks, and uniqueness

### In-process generator

A thread lock protects timestamp and sequence state.

1. Read the current Unix millisecond and subtract the custom epoch.
2. Reject a clock value outside the representable range.
3. If time is behind the previous timestamp, raise a clock-regression error.
4. If time advanced, start sequence 0.
5. Otherwise increment the sequence.
6. After sequence 1,023, wait for actual time to advance, bounded by 100 ms.
7. Fail with sequence exhaustion if time does not advance.

It does not wrap the sequence or fabricate future timestamps. The core generator's wait occurs while it protects its own thread state. The durable service instead releases database locks between capacity attempts.

### Uniqueness argument

The safety invariant is that **the tuple (generation timestamp, worker ID, sequence) is never allocated twice within the coordinated ID domain**. Therefore, the complete ID cannot repeat regardless of its spatial fields.

Each worker has 1,024 sequence values in each encoded millisecond. There are 1,024 worker values. This is the format's allocation-space capacity, not a measurement of sustainable application or database throughput.

For the raw library, callers must ensure exclusive worker assignment and safe restart behavior. A fresh in-memory process does not know what an earlier process emitted.

In particular, do not restart the same raw worker in a millisecond in which its previous process already emitted IDs. The in-memory sequence would start again without knowing the earlier allocation. Use the durable service when automatic restart coordination is required.

For the durable service, ownership and allocation state are stored together. Uniqueness still assumes that all participating workers use the intended coordination database, its commits are honored, and operators do not restore or reset state unsafely.

### Leases and fencing

A lease is renewable ownership of one worker row. The default lease TTL is **30 seconds**. Database time determines expiry.

Every acquisition increments a **fencing token**. Allocation verifies process owner, token, and expiry while holding the worker lock. It verifies ownership again after writing, before commit. Ownership transfer uses the same serialization point.

Example:

~~~text
Process A acquires worker 7, fence 10
A pauses long enough for its lease to expire
Process B acquires worker 7, fence 11
A resumes with fence 10
A's next allocation fails ownership validation
~~~

An expired lease alone would be insufficient if a paused process could resume unchecked. The increasing token identifies the stale owner.

### The three time concepts

| Time | Used for |
|---|---|
| Process wall clock | Generation timestamp encoded in the ID |
| Database clock | Shared lease expiry and fleet snapshot time |
| Local monotonic clock | Deadlines, capacity waits, and retry budgets |

Capture time is a fourth, separate value supplied by the event source or assigned at receipt. It orders history; it does not allocate IDs.

## 7. Durable generation and retries

### One request, one atomic batch

The service validates and quantizes identical batch inputs once, then performs:

~~~mermaid
sequenceDiagram
    participant C as Client
    participant A as API worker
    participant D as Database
    C->>A: POST observation + stable idempotency key
    A->>A: Parse, normalize, validate, quantize
    A->>D: Begin transaction; serialize key
    alt Matching committed key exists
        D-->>A: Stored original response
        A-->>C: 200 replay
    else New key
        A->>D: Lock worker; validate lease and fence
        A->>A: Check clock; allocate sequence range
        A->>D: Save response, records, allocation state
        A->>D: Revalidate ownership; commit
        A-->>C: 201 after commit
    end
~~~

PostgreSQL uses a transaction advisory lock derived from the idempotency key and a row-level `FOR UPDATE` lock for the worker. SQLite serializes writes using `BEGIN IMMEDIATE`.

The stored response, records, and allocation state commit together or roll back together. The service returns success after commit. Database primary keys provide an additional duplicate-insertion barrier.

### Idempotency contract

An idempotency key identifies one logical request, not one HTTP attempt.

| Submission | Result |
|---|---|
| New key and valid payload | Commit once; HTTP 201 |
| Same key and same normalized payload | Return original IDs; HTTP 200 |
| Same key with changed normalized payload | HTTP 409 |
| Lost response or timeout | Outcome uncertain; resend original key and payload |

The payload fingerprint is a SHA-256 digest of canonical normalized JSON. Member order and insignificant whitespace do not create a new request.

When capture time is omitted, the fingerprint retains the omitted/default representation. The actual capture time is assigned once for creation and preserved by replay. A retry does not create a new capture timestamp.

Omitted and explicit unknown altitude references retain the compatible legacy representation. An explicit `msl` reference changes the payload identity.

A server-generated key is available if the client omits one, but a client that loses that response may also lose the key. Automated clients should always supply a key themselves.

### Uncertain commit example

~~~text
1. Database commits a 100-ID batch.
2. Connection fails before the client receives the response.
3. Client retries the same payload and original key through either API replica.
4. The committed request row returns the original 100 IDs.
5. No new sequence range is allocated.
~~~

Do not change keys just because an HTTP request timed out. A cancellation or disconnected client does not undo a committed transaction.

### Bounds

The HTTP boundary has a **five-second request deadline**, a **64 KiB body limit**, bounded body-read time, and a **64-request process concurrency bound**.

The storage path makes at most **three transaction attempts** for recognized transient failures within its local deadline. Connection pools are bounded. PostgreSQL also has statement/lock timeouts.

An atomic batch that cannot fit the remaining sequence space waits outside database locks for up to **100 ms** for actual time to advance. The batch is not split across milliseconds.

These are bounded-failure mechanisms, not a promise that every request succeeds during an outage. Streaming/export work and distributed cancellation have their own practical limits.

## 8. Database tables and history

| Table | Important fields | Purpose |
|---|---|---|
| `schema_version` | version | Migration compatibility |
| `allocations` | worker_id, owner, fence, expires, timestamp, sequence | Ownership and durable high-water mark |
| `requests` | request_key, fingerprint, response | Exact committed retry result |
| `records` | id, vehicle_id, captured_at_ms, generated_at_ms, request_key, payload | Original observation and generation metadata |
| `request_logs` | request_id, time, route/status/duration, vehicle, replay and point association | Operational request tracing |

The vehicle-history index is on `(vehicle_id, captured_at_ms, id)`. Records reference their creating request. Original normalized coordinates, altitude, speed, class, optional vehicle ID, altitude reference, capture/generation times, and request association are retained.

Records and idempotency results are retained indefinitely by default. Operational request logs have a separate 90-day lifetime and best-effort write behavior. They are not a tamper-proof security audit system.

### History behavior

- History defaults to 100 records and caps a page at 1,000.
- It orders by `(captured_at_ms, id)`.
- Filters are inclusive capture-time bounds.
- Latest means greatest capture time, then greatest ID.
- An older sample arriving late is inserted without overwriting another record.
- IDs without a vehicle identifier remain retrievable by ID but cannot form a named vehicle history/fleet entry.

Follow opaque cursors exactly. Pages and JSONL exports are live reads rather than a frozen database snapshot. A concurrent late insertion before an already-consumed cursor can require restarting the scan to see it.

Deleting request results independently of records breaks retry semantics. Any future retention policy must define and coordinate record lifetime and the supported idempotency window.

## 9. HTTP API reference

All examples below use the local testing gateway at **http://localhost:18081**. The normal networked default is port 8080.

### Main routes

| Method and path | Purpose |
|---|---|
| POST `/v1/ids` | Generate and save one atomic batch |
| GET `/v1/ids/{id}` | Decode without requiring a saved record |
| GET `/v1/records/{id}` | Retrieve saved original inputs and metadata |
| GET `/v1/vehicles/{vehicle}/records` | Filtered, cursor-paginated history |
| GET `/v1/vehicles/{vehicle}/latest` | Latest capture-time record |
| GET `/v1/vehicles/{vehicle}/export` | Streaming JSONL history |
| GET `/v1/vehicles/{vehicle}/trajectory` | Bounded segment classification |
| GET `/v1/vehicles/{vehicle}/route` | A* over the accepted trajectory graph |
| GET `/v1/fleet` | Latest observation per named vehicle |
| GET `/v1/fleet/nearby` | Fresh latest observations within a ground radius |
| GET `/v1/config` | Public-mode configuration |
| GET `/v1/operator/request-logs` | Operator-only request tracing |
| GET `/v1/operator/request-logs/{request_id}/points` | Saved points associated with a successful attempt/replay |

URL-encode vehicle identifiers when constructing URLs.

### A complete write, replay, decode, and history example

Run from PowerShell with the stack already running:

~~~powershell
$base = 'http://localhost:18081'
$headers = @{
  'Idempotency-Key' = 'guide-vehicle-42-sample-0001'
}
# When API_TOKEN is configured:
# $headers['Authorization'] = 'Bearer your-api-token'

$body = @{
  vehicle_id = 'GUIDE-VEH-42'
  latitude = 12.9716
  longitude = 77.5946
  altitude_m = 120.4
  altitude_reference = 'unknown'
  speed_mps = 17.8
  vehicle_class = 3
  count = 3
} | ConvertTo-Json

$first = Invoke-RestMethod -Method Post -Uri "$base/v1/ids" -Headers $headers -ContentType 'application/json' -Body $body
$replay = Invoke-RestMethod -Method Post -Uri "$base/v1/ids" -Headers $headers -ContentType 'application/json' -Body $body

$first.ids
$replay.ids
Invoke-RestMethod -Uri "$base/v1/ids/$($first.ids[0])" -Headers $headers
Invoke-RestMethod -Uri "$base/v1/records/$($first.ids[0])" -Headers $headers
Invoke-RestMethod -Uri "$base/v1/vehicles/GUIDE-VEH-42/records?limit=100" -Headers $headers
~~~

The first successful body contains `ids`, `count`, `worker_id`, and `request_key`. The replay returns the original IDs. Use a new key for a genuinely new observation.

IDs stay strings in HTTP and JavaScript. Even the decoded 128-bit decimal value is a string over HTTP because JavaScript numbers cannot represent arbitrary 128-bit integers exactly. Python's decode value can remain an integer.

### Errors

~~~json
{"error":{"code":"storage_unavailable","message":"storage unavailable; retry with the same Idempotency-Key"}}
~~~

| HTTP | Typical code | Action |
|---:|---|---|
| 400 | invalid_json / validation_error | Fix payload, ID, cursor, or query |
| 401 | unauthorized | Supply the configured token |
| 403 | operator_disabled | Configure a distinct operator token |
| 404 | not_found | Record/history/association is absent |
| 409 | idempotency_conflict | A changed logical request needs a new key |
| 413 | request_too_large | Reduce body size |
| 415 | unsupported_media_type | Send application/json |
| 500 | internal_error | Preserve generation key and investigate |
| 503 | overloaded / deadline_exceeded | Back off; retry original key/payload |
| 503 | storage_unavailable / worker_lease | Wait for safe storage/ownership recovery |
| 503 | clock_regression / sequence_exhausted | Repair time or reduce/wait for capacity |

Transient failures generated by the API boundary include `Retry-After: 1`. Add jitter and a client-side retry budget. A failure response does not prove that an uncertain earlier attempt never committed.

## 10. Dashboard walkthrough

| Screen | How to use it |
|---|---|
| Generate | Enter a vehicle observation, optional capture time, class and batch size; generate, inspect, copy/export IDs |
| Decode | Paste a canonical ID; inspect fields, approximate bounds/centers, UTC timestamp, and bit layout |
| History | Search vehicle/capture filters, page records, inspect latest/details, export JSONL; operator request log is a separate protected view |
| Operations | Monitor latest positions, freshness and page counts; pause/refresh, select nearby center, or follow a vehicle |
| Paths | Analyze bounded historical segments or opt into live following |
| API Connections | Configure a destination, call APIs, collect history, or map/import external telemetry |
| Health | Inspect each backend's readiness, storage/lease state, throughput, errors and recent latency |
| Test Lab | Enter the separate test token; run bounded scenarios, cancel, inspect timelines and download reports |
| Help | Read application guidance and examples |

The **Spatial Studio** interface has a near-black Midnight default, optional Daylight mode, Lime/Violet/Cyan accents, Syne display type, Manrope interface text, and IBM Plex Mono technical values. Fonts and their licenses are bundled locally.

The top-bar moon/sun button opens Appearance. Only mode, accent, and motion are saved in `spatial-id.appearance` localStorage. Tokens stay in memory. Invalid/blocked storage has a safe fallback. System reduced-motion preferences take priority over ambient animation.

The Generate globe is an **unsaved input schematic**, not a map or historical trace. Its marker is projected from the entered latitude/longitude. Decorative rings do not move the data marker. The preview itself does not save an observation.

The keyboard tool switcher supports Ctrl/Cmd K, filtering, arrow keys, Enter, Escape, and focus restoration. Mobile layouts stack panels and contain wide tables in scroll regions.

Optional timed generation is bounded browser work. Each new observation uses a new key; retries of that observation reuse its key. Changing views or stopping ends scheduling, but an already in-flight successful request can still commit.

## 11. Movement paths and A*

There are two algorithms here: constructing a valid observed trajectory, and searching that derived graph.

### Building the trajectory

1. Select a bounded vehicle history window, maximum 1,000 points.
2. Order by capture time and ID.
3. Examine consecutive candidate pairs.
4. Calculate elapsed time, Haversine ground distance, vertical difference, and combined distance.
5. Accept or reject each segment using configured thresholds.

~~~text
a = sin²((lat2-lat1)/2)
  + cos(lat1) * cos(lat2) * sin²((lon2-lon1)/2)

ground_distance = 2 * R * asin(min(1, sqrt(a)))
R = 6,371,008.8 m

distance_3d = hypot(ground_distance, altitude2-altitude1)
implied_speed = distance_3d / elapsed_seconds
~~~

Angles in the formula are radians.

Checks run in this order:

| Reason | Meaning |
|---|---|
| non_positive_time | Capture-time difference is zero or negative |
| time_gap | Sampling gap exceeds the policy |
| distance_gap | 3D distance exceeds the policy |
| speed_violation | Implied speed exceeds the policy |
| connected | All checks pass |

Defaults: maximum gap **300,000 ms**, speed **100 m/s**, and distance **50,000 m**. These are configurable validation policies, not universal vehicle safety limits.

### Searching the graph

Each accepted segment is a directed edge from the earlier record to the later one.

- Edge cost: observed elapsed seconds.
- A* heuristic: 3D straight-line distance to destination divided by configured maximum speed.
- Result: minimum observed travel time across accepted edges, or an explained disconnected result.

The current graph connects only consecutive points, so each point has at most one forward edge. A forward scan would find the same route. A* is an explicit tested boundary for future richer graphs, not evidence of a road-routing engine.

This does not calculate every physically possible future path. It analyzes recorded samples. There is no obstacle, terrain, road, airspace, wind, or traffic model.

Late samples can change adjacency in a later query. Stored records and IDs are unchanged. Paths are derived at read time rather than persisted as authoritative route artifacts.

### Live following and optional terrain

The live view requests the latest 100 records every five seconds and leaves gaps where segment validation failed. Failed refreshes retain the last observation and show its increasing age.

A relative coordinate plot works without an external map. Google Maps is optional and requires a separately configured browser key. Map loading and terrain lookup failures fall back visibly.

For explicit mean-sea-level altitude, estimated height above terrain is reported altitude minus terrain elevation. Unknown altitude references cannot provide a reliable above-ground estimate. Terrain is opt-in, coordinate-matched, and throttled; it is not navigation-grade data.

## 12. Fleet visibility and nearby vehicles

### Latest and freshness

Each named vehicle contributes its greatest `(captured_at_ms, id)` record.

~~~text
age_ms = database_snapshot_time - captured_at_ms

future: age_ms < 0
fresh:  0 <= age_ms <= stale_after_ms
stale:  age_ms > stale_after_ms
~~~

Default freshness is **60 seconds**. Allowed API thresholds are one second through 24 hours.

The dashboard refreshes five seconds after the previous request completes, avoiding overlapping polling. Disconnects preserve the last successful snapshot. Page counts and the coordinate plot apply to the current page, not automatically the whole fleet.

### Nearby search

The algorithm scans up to **10,000 latest vehicle observations**, keeps fresh positions, optionally excludes the selected vehicle, computes exact Haversine ground distance, filters by radius, and sorts by distance then vehicle ID.

The radius must be positive and at most **1,000,000 metres**. The boundary is inclusive. Membership uses unrounded distance; displayed distances are rounded.

Altitude is displayed but does not determine radius membership because altitude references may be unknown or inconsistent.

Response completeness is explicit:

| Field | Meaning |
|---|---|
| scanned_vehicles | Number examined in the bounded snapshot |
| matched_in_scan | Matches before applying result limit |
| scan_truncated | Fleet exceeded the 10,000-vehicle scan cap |
| results_truncated | More scanned matches than requested result limit |
| complete | Neither scan nor result cap truncated the answer |

This is an exact bounded scan, **not a geospatial index**. It does not guarantee all nearby vehicles in an arbitrarily large fleet. The next scaling step is a maintained latest-position projection plus a spatial index.

Vehicle class is only an encoded integer category. It does not automatically define physical dimensions, an allowed operating range, geofences, or collision rules.

## 13. API connections and external imports

### API console

The page starts with the current dashboard origin. A different destination must be a valid HTTP/HTTPS origin without an embedded credential, path, query, or fragment.

Apply/test a connection, select an allowlisted application endpoint, and inspect status, timing, request ID, replay metadata, and JSON/text output. Copy cURL masks tokens. Console settings are in-memory and do not change other dashboard pages.

Remote sources/destinations must allow browser CORS. There is no arbitrary backend URL-fetch proxy. Providers needing OAuth, vendor SDKs, cookie sessions, or server-only secrets require a dedicated integration.

Collection limits: history collection stops at ten pages / 10,000 records / 8 MiB. Individual response/export previews cap at 2 MiB. Browser requests have a 12-second timeout. Completeness and continuation cursors are reported.

### External GPS/fleet import

1. Fetch a JSON response from a browser-accessible source, or paste its JSON.
2. Select the records array using a dot path.
3. Map vehicle, position, altitude, speed, class, and capture-time fields.
4. Choose capture-time format, speed units, and altitude reference.
5. Preview and validate every mapped row.
6. Explicitly import; review/download the result report.

Supported time formats: Unix milliseconds, Unix seconds, or timezone-qualified ISO 8601. Speed can be m/s or km/h. Altitude is metres. Missing required measurements are not invented.

Each observation uses `external-<SHA-256(normalized payload)>` as its retry key. Identical normalized observations converge to one logical observation, even across previews/reloads. Source credentials go only to the source; destination credentials go only to the destination.

An import consists of **independent per-row transactions**. It is not one atomic transaction for the whole file. It stops on the first failure and reports committed, replayed, rejected, or uncertain rows. Retrying unchanged observations safely resolves uncertain outcomes.

Limits: **100 observations**, **2 MiB source response**, **60-second import deadline**, and **12 seconds per request**. Oversized source arrays are rejected before writing.

Verification used a mock provider and real local PostgreSQL persistence. This is not a claim of completed integration with a particular GPS vendor or unattended background synchronization.

## 14. Run the application

Commands assume PowerShell in the repository root. Initial image/package downloads need network access.

### Prerequisites

- Python 3.11+ for local library/development commands.
- Docker Desktop/Engine with Compose v2 for the complete application.
- Node.js 22 for the documented frontend/container workflow.
- A browser; approximately 4 GB free memory is recommended for the full test stack.

### Local testing stack — port 18081

This is the stack used by the documented acceptance workflow:

~~~powershell
$env:WEB_PORT = '18081'
$env:TEST_TOKEN = 'choose-a-local-test-token'

docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml up -d --build --wait
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml ps
~~~

Open **http://localhost:18081**. Enter the configured test token in Test Lab.

Configuration may also be placed in a root `.env` based on `.env.example`. Keep real secrets out of committed files.

| Variable | Meaning |
|---|---|
| WEB_PORT | Loopback gateway port; normal default 8080 |
| POSTGRES_PASSWORD | Database credential; example/default is for local development |
| API_TOKEN | Optional shared bearer token for data and stats routes |
| PUBLIC_API | If true, explicitly permits public vehicle APIs and stats |
| TEST_TOKEN | Separate credential required by the testing overlay |
| OPERATOR_TOKEN | Distinct operator-log credential; disabled when absent or equal to API_TOKEN |
| VITE_GOOGLE_MAPS_API_KEY | Optional browser map key; included in the frontend bundle |
| DATABASE_URL | Backend storage connection, configured inside service containers |
| WORKER_ID | Fixed worker ID, or auto-selection where the launcher supports it |

Changing a build-time frontend key requires rebuilding the frontend/gateway.

Only the gateway is published on loopback by default. Database, API, proxy administration, and monitoring services remain inside the Docker network.

### Normal networked mode — port 8080

For a separate demonstration without failure controls:

~~~powershell
$env:WEB_PORT = '8080'
docker compose -p spatial-id-demo -f compose.yaml up -d --build --wait
~~~

It contains two APIs, PostgreSQL, migrations, and the gateway. Optional monitoring can be enabled with the same project/configuration and `--profile monitoring`.

Do not merge IDs from independent demo databases as if their worker ownership were coordinated.

### Standalone SQLite — port 18082

~~~powershell
$env:WEB_PORT = '18082'
docker compose -p spatial-id-sqlite -f compose.local.yaml up -d --build
~~~

Open **http://localhost:18082**. One backend is expected; PostgreSQL failure-testing services are not part of this mode.

### Rebuild only the frontend gateway

With the testing stack already running:

~~~powershell
$env:WEB_PORT = '18081'
$env:TEST_TOKEN = 'choose-a-local-test-token'
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml up -d --build --no-deps --wait gateway
~~~

### Stop while keeping records

~~~powershell
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml down
~~~

Use the same project name/configuration that started the stack. Named volumes survive ordinary container recreation and `down`. Adding `-v` deletes volumes and is not a recovery procedure.

Repository artifacts also include a combined frontend/API hosted-deployment template using PostgreSQL and automatic worker selection. Source files do not prove an actual deployment or a successful hosted CI run. Review public-mode settings before exposing private telemetry.

## 15. Use the Python library and CLI

### Install

~~~powershell
python -m venv .venv
./.venv/Scripts/python -m pip install -e .
~~~

The base package has no runtime dependencies. Add development, HTTP, and PostgreSQL extras when needed:

~~~powershell
./.venv/Scripts/python -m pip install -e '.[dev,service,postgres]'
~~~

### Generate and decode

~~~python
from spatial_id import SpatialIdGenerator, decode

generator = SpatialIdGenerator(worker_id=21)
value = generator.generate(12.9716, 77.5946, 120.4, 17.8, vehicle_class=3)
print(value)
print(decode(value).latitude.center)
~~~

The decode and spatial-cell result types are immutable. Named failures include validation, malformed ID, clock regression, sequence exhaustion, and worker lease failures in coordinated paths.

### CLI

~~~powershell
./.venv/Scripts/spatial-id generate --worker 21 --lat 12.9716 --lon 77.5946 --altitude 120.4 --speed 17.8 --vehicle-class 3 --count 2
./.venv/Scripts/spatial-id decode 00000002690c9396b72da47811305400
./.venv/Scripts/spatial-id benchmark --worker 21 --lat 12.9716 --lon 77.5946 --altitude 120 --speed 18 --count 100000 --threads 1
~~~

Generate emits one JSON metadata object per ID. CLI generation is an in-memory loop; `--count` is not a durable HTTP batch. Decode accepts a canonical ID. Benchmark reports count, elapsed time, throughput, duplicates, width, and timestamp-order checks.

### Run a local durable API

~~~powershell
./.venv/Scripts/spatial-id serve --worker 21 --state .spatial-id/state.db --host 127.0.0.1 --port 8080
~~~

This uses persistent SQLite by default and requires the service extra. `--database-url` can select PostgreSQL with its extra installed. Use exactly one owner per worker.

### Develop the frontend

With an API on port 8080, use another terminal:

~~~powershell
Set-Location frontend
npm ci
npm run dev
~~~

Vite serves the development frontend on port 5173 and proxies the application API. A second development health node may be unavailable if no API is listening on port 8081.

## 16. Failure handling and the Test Lab

### Failure matrix

| Failure | Intended behavior | Recovery |
|---|---|---|
| Invalid JSON/range/non-finite input | Reject before allocation | Correct input |
| Changed payload under an existing key | 409 conflict | New key for new logical observation |
| Frozen clock and exhausted sequence | Bounded sequence failure | Wait for real time or reduce load |
| Clock moves backward | Fail closed | Repair time; respect persisted high-water mark |
| Worker already owned | Acquisition fails | Stop duplicate owner or use an unowned ID |
| Expired/replaced worker | Ownership validation fails | Safe reacquisition with higher fence |
| Transaction fails before commit | No partial batch | Retry original key/payload |
| Commit succeeds; response is lost | Client sees uncertain outcome | Replay original key/payload |
| Database disconnect/latency | Bounded errors; readiness can fail | Restore storage/network and retry safely |
| Pool/concurrency saturation | Bounded overload/storage response | Backoff and capacity investigation |
| Disk-full/corruption exception | Roll back/fail closed | Repair storage; verify data; resolve uncertain requests |
| API process dies | Durable state remains | Restart with safe ownership |
| Runner dies while fault active | Independent expiry cleanup | Watchdog restores test connectivity |
| Entire storage volume lost | No automatic history recovery | Restore backup with controlled worker-state recovery |

Disk-full and corruption tests inject database errors. They do not demonstrate how every real filesystem or damaged database page behaves.

### Test Lab limits

| Control | Limit |
|---|---|
| Active runs | One at a time |
| Duration | 1–60 seconds |
| Concurrency | 1–32 requests |
| Requested IDs | Up to 100,000 |
| Batch | 1–1,000 |
| Fault duration | 1–10 seconds |
| Scenarios | load, database_latency, database_disconnect |

Fixed internal targets are used. Arbitrary URLs, shell commands, and Docker-socket access are not accepted.

The fault expiry is persisted **before** activation. Runner cleanup, startup reconciliation, and the separate watchdog restore connectivity. The watchdog is a **network-fault cleanup service**, not database replication/failover.

Routes under `/test-api` launch/list/poll/cancel runs and download reports. All require the separate test bearer token. Cancellation restores connectivity and stops scheduling; already in-flight requests may finish.

Kill/restart scenarios use scoped host-side scripts against an isolated Compose project. Development volumes are not removed by the documented test workflows.

## 17. Monitoring and troubleshooting

| Endpoint | Meaning |
|---|---|
| /livez | Process can respond |
| /readyz | Database accessible and worker lease valid |
| /healthz | Readiness alias |
| /stats | Process counters and recent latency |
| /metrics | Prometheus text |
| /v1/config | Public API access configuration |

A live process can be unready. Readiness failure is not a reason to delete allocation state. The application may need time to reacquire an expired lease after storage recovery.

Prometheus includes request/error/generated/replay counters, request and commit latency histograms, and storage-retry/sequence-wait values. Process counters reset on restart. They are not durable historical record totals.

The dashboard labels unavailable metrics as unavailable rather than treating them as zero.

Useful local checks:

~~~powershell
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml ps
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml logs --tail 100 api-0 api-1 db gateway test-runner watchdog
Invoke-RestMethod http://localhost:18081/livez
Invoke-RestMethod http://localhost:18081/readyz
Invoke-WebRequest http://localhost:18081/metrics
~~~

Health/metrics routes do not require the normal API token. Stats/data access follows API authentication settings.

| Symptom | Investigate |
|---|---|
| Browser cannot connect | Docker engine, gateway state, port binding, browser reload |
| Compose rejects test configuration | Missing TEST_TOKEN |
| API live but unready | Database/proxy, lease expiry, startup/migration logs |
| Worker already leased | Duplicate process or old owner not yet expired |
| 409 retry conflict | Payload/default/reference changed under the same key |
| History missing under vehicle | Vehicle ID, capture filters, unnamed records, cursor/window |
| Nearby results partial | Scan cap/result limit and complete flags |
| Google map missing | Optional key/configuration; coordinate plot remains usable |
| Import fetch fails | Source CORS, HTTPS/origin rules, response size/auth |
| Test fault seems stuck | Runner/watchdog/proxy state; restore connectivity without deleting database state |
| IDs/sec seems zero after restart | Process counters restarted; unavailable is distinct from zero |

The server drains active requests for up to ten seconds on graceful shutdown; Compose gives a longer stop grace period. Abrupt termination can leave clients uncertain, so idempotent retry remains necessary.

## 18. Backups, restore, and migrations

### Backup the whole correctness state

A useful backup includes allocation rows, request results, and records. Backing up only records does not preserve safe sequence/retry state.

For a local SQLite file, use the SQLite backup API through the administration command:

~~~powershell
./.venv/Scripts/python -m spatial_id.admin backup --database-url sqlite:///.spatial-id/state.db --output backup.db
~~~

The destination must not already exist. A consistent backup includes committed WAL state. Copying only an active SQLite file can omit required WAL contents.

For PostgreSQL, use a consistent `pg_dump -Fc` backup, store it outside the database volume, and rehearse `pg_restore` into a separate database. Preserve binary files as files rather than passing them through text-shell redirection.

### Restore safely

1. Stop every generator and revoke old worker ownership.
2. Restore into a controlled environment; verify records, requests, and allocation state.
3. Establish a generation-time barrier **later than every timestamp emitted after the backup point**.
4. Keep stale processes unable to resume.
5. Re-enable generation only after ownership and the time barrier are safe.
6. Verify an acknowledged record, replay, readiness, and a fresh durable write.

A stale backup may omit acknowledged allocations. Persisted state in that backup alone cannot prove that the omitted timestamp range was unused.

If the emitted-time bound cannot be established, keep the restored service read-only. Do not reset timestamps or claim global uniqueness after uncontrolled restore.

### Migration behavior

The migrator records schema version and rejects unknown future versions. Compose runs it before APIs.

Legacy SQLite state is imported only after legacy generators are stopped and active leases have expired. The old last timestamp is treated as fully consumed by assigning sequence 1,023. Missing historical records are not invented.

There is no automatic PostgreSQL primary failover, disaster-recovery orchestration, or recovery from total volume loss without backups.

## 19. Testing and measured results

### Latest documented evidence

| Evidence | Result | Date |
|---|---|---|
| Full Python suite including real services | 134 passed | 2 December 2026 |
| Complete enabled Chromium suite | 36 passed, 9 environment-gated skipped | 4 December 2026 |
| Final focused appearance/workspace checks | 7 passed after visual fixes | 4 December 2026 |
| Frontend TypeScript/Vite production build | Passed | 4 December 2026 |
| Final page, theme stylesheet, bundled display font | HTTP 200 | 4 December 2026 |

The seven focused cases repeat part of the browser suite; do not add them to 36 as distinct tests. The earlier 83-test summary came from older 79-Python/4-browser results and is outdated.

The skipped browser cases need separate configurations such as hosted/public mode, Help verification servers, operator credentials, or the dedicated timed-API flag. They are not passing results.

### Reproduce tests

Install the local extras first for local Python scripts. Start the testing stack before real-service tests:

~~~powershell
./.venv/Scripts/python -m pytest -ra

$env:WEB_PORT = '18081'
$env:TEST_TOKEN = 'choose-a-local-test-token'
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml up -d --build --wait
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml --profile test run --build --no-deps --rm integration
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml --profile test run --build --no-deps --rm browser-tests npx playwright test --workers=2
~~~

Local network tests can skip without their live-service environment variables. The Compose integration service supplies URLs for both APIs.

Run destructive-to-test-connectivity scenarios **sequentially**, never during benchmarks or unrelated browser verification:

~~~powershell
./.venv/Scripts/python -m scripts.lab_acceptance
./.venv/Scripts/python -m scripts.watchdog_acceptance
./.venv/Scripts/python -m scripts.postgres_restore_test
./.venv/Scripts/python -m scripts.failure_test
~~~

The host failure workflow uses the separate project `spatial-id-failure-test` on port 18080. The restore workflow verifies a disposable restored database rather than overwriting the live one.

Test coverage includes field/clock boundaries, concurrent generation, stale fencing, atomicity, concurrent retries, crashes around commit, client disconnects, migrations, pagination/late arrivals, storage errors, overload, network recovery, backup/restore, and browser workflows.

Browser screenshots and traces are written under ignored `frontend/test-results/`. Some external integrations are mocked while the local storage destination is real. A test definition or CI YAML file does not prove a hosted run occurred.

### Benchmarks — 21 October 2026

Core Windows CLI, Python 3.11.8, 100,000 IDs:

| Threads sharing one generator | IDs/sec | Seconds | Duplicates |
|---:|---:|---:|---:|
| 1 | 89,959 | 1.112 | 0 |
| 8 | 15,066 | 6.637 | 0 |

Shared-lock and scheduling overhead made this threaded workload slower. Extra threads do not automatically increase Python generation throughput.

Direct generation/storage in Docker Desktop/WSL2, Python 3.12.15, 10,000 IDs in 100-ID batches:

| Mode | IDs/sec | p50 batch ms | p95 batch ms | p99 batch ms |
|---|---:|---:|---:|---:|
| Core memory in container | 40,558 | 1.453 | 8.793 | 9.962 |
| SQLite WAL/FULL | 6,498 | 11.300 | 40.002 | 49.579 |
| PostgreSQL synchronous commit | 1,293 | 75.033 | 103.829 | 120.517 |

End-to-end Nginx → two APIs → PostgreSQL, 16 concurrent clients:

| Batch | Requests | IDs | IDs/sec | p50 request ms | p95 request ms | p99 request ms |
|---:|---:|---:|---:|---:|---:|---:|
| 10 | 1,000 | 10,000 | 494 | 272.506 | 544.659 | 1,418.148 |
| 100 | 100 | 10,000 | 2,393 | 389.582 | 1,700.123 | 2,145.770 |

All these measured ID-generation runs reported zero duplicates. The HTTP runs returned every requested ID without failed requests. Fault scenarios separately included expected failed requests and uncertain outcomes.

The **89,959** figure is an in-memory Windows run. The **2,393** figure is durable API IDs/sec, not requests/sec. The container-memory figure is another environment; these numbers are not a controlled cross-environment comparison.

Larger batches amortize commit/HTTP overhead while increasing individual request latency. Tail latency includes queueing. The samples are short development measurements without a sustained production warm-up/load profile.

### Benchmark reproduction

~~~powershell
./.venv/Scripts/spatial-id benchmark --worker 21 --lat 12.9716 --lon 77.5946 --altitude 120 --speed 18 --count 100000 --threads 1
./.venv/Scripts/python -m scripts.benchmark_storage --count 10000 --batch 100
./.venv/Scripts/python -m scripts.load_test --url http://127.0.0.1:18081/v1/ids --requests 100 --concurrency 16 --batch 100
~~~

The storage script uses worker 999, which must be free. For a direct PostgreSQL comparison, run it inside an API container with that container's DATABASE_URL. Compare equivalent durability settings, batch sizes, sample counts, hardware, and network topology. Record p50/p95/p99 with enough observations to make percentiles meaningful.

## 20. Security and production boundaries

Implemented controls include strict input validation, parameterized SQL, bounded resources, optional shared bearer authentication, distinct operator/test credentials, internal database/proxy administration, loopback gateway binding, masked copied commands, and memory-only browser credentials.

Important boundaries:

- Spatial IDs reveal coarse time and position. They are not secrets, authentication tokens, or encrypted coordinates.
- Saved records contain more precise vehicle data than the ID.
- PUBLIC_API=true intentionally exposes vehicle APIs and statistics.
- Shared tokens are not a user account, tenant, role, or per-record authorization system.
- Operational request tracing is best-effort; it is not an immutable security audit.
- Process concurrency limits are not per-user rate limits.
- The default Compose HTTP/password configuration is for local development.
- Optional browser map keys are public bundle configuration and need provider/origin restrictions.
- Import reports can contain vehicle IDs, generated IDs, and retry keys.

Before production exposure: add TLS, an identity/authorization model, tenant isolation where needed, managed secrets and rotation, least-privilege database roles, per-principal quotas, retention/privacy policies, security auditing, dependency/container scanning, and deployment-specific review.

The database has one primary. Two API replicas do not make storage highly available. Horizontal API replication is not multi-region consensus.

## 21. Code map and development workflow

| File or directory | Responsibility |
|---|---|
| spatial_id/core.py | Validation, quantization, field layout, packing, decoding, thread-safe generator |
| spatial_id/storage.py | Pools, migration, durable worker ownership, atomic generation, history/fleet queries |
| spatial_id/api.py | FastAPI routes, strict boundary, auth, deadlines, metrics |
| spatial_id/cli.py | CLI parsing, generate/decode/benchmark/serve |
| spatial_id/trajectory.py | Segment validation, distance model, A* |
| spatial_id/operations.py | Freshness and nearby-radius filtering |
| spatial_id/request_log.py | Operational request IDs, tracing, retention and associations |
| spatial_id/test_lab.py | Bounded runs, proxy faults, reports, watchdog |
| spatial_id/admin.py | Migration, proxy initialization, SQLite backup |
| spatial_id/hosted.py | Combined hosted frontend/API startup |
| spatial_id/coordination.py and service.py | Earlier coordination/service components retained in the repository and tests |
| frontend/src/main.tsx | Dashboard screen/state composition |
| frontend/src/Workspace.tsx | Navigation, tool switcher, status, top bar |
| frontend/src/AppearanceSettings.tsx | Validated saved appearance controls |
| frontend/src/ObservationPreview.tsx | Input-driven globe schematic |
| frontend/src/Operations.tsx | Fleet monitoring and nearby UI |
| frontend/src/ApiConnections.tsx | API calling/connection console |
| frontend/src/ExternalTelemetry.tsx | Mapping, conversion, validation, import reports/retry keys |
| frontend/src/LiveMap.tsx and GoogleTrail.tsx | Following, optional map and coordinate fallback |
| frontend/src/style.css and studio.css | Base layout plus theme/presentation tokens |
| tests/ | Python unit, integration, crash, HTTP and recovery checks |
| frontend/tests/ | Playwright workflows and UI checks |
| scripts/ | Benchmarks and bounded acceptance/recovery workflows |
| compose.yaml | Two-replica PostgreSQL stack and optional test/monitoring services |
| compose.test.yaml | Proxy, runner, watchdog and testing connection overlay |
| compose.local.yaml | SQLite stack |
| deploy/ | Monitoring and standalone proxy configuration |
| .github/workflows/ | CI and optional hosted-health workflow definitions |
| docs/ | Focused contracts, runbooks, evidence and deeper discussions |

A safe change workflow is: identify the invariant, modify the relevant layer, run focused meaningful tests, build the frontend if changed, run affected real-service/browser workflows, and append dated evidence. Preserve the distinction between intended behavior and an observed passing run.

## 22. Design decisions and complexity

| Decision | Reason | Tradeoff |
|---|---|---|
| Custom format | Embeds approximate metadata and encoded-time ordering | Nonstandard format; leaks metadata |
| Floor quantization | Predictable bucket boundaries and error | Original precision is lost |
| Generation time controls allocation | Late/client timestamps cannot reuse allocation history | Capture time must be stored separately |
| Fail on rollback | Avoid unsafe timestamp reuse/fabricated future time | Reduced availability during bad clocks |
| Database-backed coordination | Reuse one durable serialization point | Database availability/write latency limits the service |
| Lease plus fencing | Reject a paused stale worker after replacement | Heartbeats, expiry and transaction complexity |
| Stored idempotency result | Resolve retries even after lost responses/restarts | Retention/storage growth |
| Atomic batch | Acknowledged records and response remain consistent | Batch commit latency and size limits |
| Separate SQLite mode | Useful local deployment with the same contract | No automatic network failover or offline sync |
| Derived paths | Late events can be reinterpreted without changing IDs | Query results can change as records arrive |
| Bounded exact nearby scan | Simple explicit correctness within a cap | Does not scale as a spatial index |
| Independent fault reports/watchdog | Test observability survives database faults | Separate service/storage to operate |

### Complexity

| Operation | Main cost |
|---|---|
| Pack/decode one ID | O(1), excluding any capacity wait |
| In-memory batch of B IDs | O(B) |
| Durable batch of B | O(B) record work plus transaction/lock/commit cost |
| Pure trajectory builder with P points | O(P log P) sorting plus O(P) segment work |
| General heap-based A* | O((V + E) log V) |
| Current consecutive trajectory graph | At most one forward edge; effectively a chain |
| Nearby snapshot with N scanned and M matching vehicles | O(N + M log M) application filtering/sorting |

Database query complexity depends on index choice, history size, storage, and the query plan. A 10,000-vehicle application scan cap does not imply that selecting latest records from all historical rows is free.

Batching, quantize-once work, bounded pools, indexed history, and distinct worker-owned processes are the implemented performance mechanisms. The next likely bottlenecks are durable commits, latest-position selection, index/write growth, and long-term retention.

## 23. Interview explanation and demo

### A 30-second explanation

> I built a spatial event-ID system with a dependency-free Python generator and a durable API. IDs encode generation time, approximate location, worker, and sequence in 128 bits. The main systems work is transactional allocation, idempotent retries, and lease fencing so crashes, lost responses, and stale workers do not create unsafe allocations. I added a dashboard, PostgreSQL/SQLite modes, and controlled network-failure tests with an independent cleanup watchdog.

### A deeper explanation

Explain the uniqueness tuple first, then the transaction boundary. Describe a response lost after commit and show why the same key retrieves the original IDs. Next explain why lease expiry needs fencing, why capture time is separate, and why an old backup can invalidate allocation safety.

When discussing scale, distinguish format capacity from measured durable throughput. When discussing reliability, identify the single PostgreSQL primary and the absence of automatic failover.

### Questions you should be able to answer

| Question | Short answer |
|---|---|
| Is this Snowflake? | It uses timestamp/worker/sequence ideas, with a custom 128-bit spatial layout and a durable transactional application |
| Why not UUID? | Standard UUIDs simplify identifiers; this project deliberately needs embedded approximate metadata and custom decoding |
| Why not derive the ID solely from coordinates? | Many valid events occur in the same cell; worker/time/sequence provide allocation uniqueness |
| Is an ID a vehicle ID? | No; it identifies one event/allocation. Vehicle ID is separate optional record metadata |
| Why can a retry go to another replica? | The key, fingerprint and committed response are shared in PostgreSQL |
| Does idempotency mean exactly-once networking? | No; requests can repeat and outcomes can be uncertain. A stable key produces one committed logical batch |
| What stops a stale process? | Transactional owner/fence/expiry validation serialized with worker takeover |
| Why not switch to SQLite during an outage? | Independent allocation state would break the shared uniqueness/retry domain |
| Does A* find a drivable/flyable route? | No; it searches accepted edges in recorded event history |
| Does nearby return every vehicle globally? | Only fresh matches in its bounded scan; completeness flags expose truncation |
| What is the main production limitation? | Single-primary storage plus incomplete production identity/security/retention/HA controls |
| What would you scale next? | Latest-position projection/spatial index, durable throughput/retention, identity, and controlled database failover |

### A practical demo

1. Start the testing stack and show both backend readiness states.
2. Generate one event with a named vehicle; inspect its ID and original record.
3. Replay the exact same key/payload and show unchanged IDs.
4. Change the payload under that key and show the conflict.
5. Show capture-ordered history and explain a late sample.
6. Open Operations and explain fresh/stale and nearby completeness.
7. Show a path discontinuity and its deterministic reason.
8. Run one short allowlisted fault scenario; observe readiness/errors and recovery.
9. Retrieve the original event after recovery and download the test report.
10. State the measured results and their dates/environment limits.

For a resume, emphasize the coordination/recovery work and measured evidence. Say **134 Python tests and 36 Chromium tests passed in the latest documented runs; nine additional browser cases were skipped**. Do not claim an old 83-test total, production-scale capacity, zero possible failures, real vendor integration without evidence, or a highly available database.

## 24. Future improvements and glossary

### Prioritized next work

1. Maintain latest vehicle positions separately and add a spatial index for larger nearby searches.
2. Run sustained comparable benchmarks with warm-up, larger samples, raw reports, and target hardware.
3. Add production identity, tenant/role authorization, per-user quotas, TLS and secret management.
4. Define retention/archival and an explicit client idempotency window.
5. Add monitored backups, restore rehearsals, recovery objectives and controlled PostgreSQL failover tests.
6. Add provider-specific authenticated connectors and durable scheduling if ingestion becomes a product requirement.
7. Add stronger release hygiene: explicit repository license, lint/type/link checks, scanning, and reproducible artifact delivery.

These are future tasks, not features implied by the existing dashboard.

### Glossary

| Term | Meaning here |
|---|---|
| Quantization | Mapping a precise numeric value into a fixed bucket |
| Epoch | Starting instant for the encoded timestamp |
| Worker ID | Small encoded allocation namespace, owned by one active process |
| Sequence | Per-worker counter inside one generation millisecond |
| High-water mark | Latest durable timestamp/sequence that must not be reused |
| Lease | Time-limited ownership renewed through the database |
| Fence | Increasing acquisition token that identifies stale owners |
| Idempotency key | Stable identity for one logical request across retries |
| Fingerprint | Digest of normalized request contents used to detect key conflicts |
| Atomicity | Records, response and allocation state commit together or not at all |
| Durability | Acknowledged commits survive according to database/storage guarantees |
| Clock rollback | Observed generation time falls behind persisted allocation time |
| Liveness | Process can respond |
| Readiness | Process can safely serve under its storage/ownership conditions |
| Capture time | When the source says the observation occurred |
| Generation time | When this service allocated its identifier |
| Cursor | Opaque continuation token for an ordered query |
| Haversine | Great-circle ground-distance calculation on a spherical Earth model |
| A* | Graph search using path cost plus a lower-bound heuristic |
| Toxiproxy | Controlled TCP fault proxy used in the testing stack |
| Watchdog | Independent process that restores expired test network faults |
| p50/p95/p99 | Latencies below which 50%/95%/99% of measured observations fall |

### Where this guide was checked

The guide was consolidated from the implementation and the repository's architecture, API, data-model, fleet, connector, trajectory, operations, testing, security, and verification documents. The deterministic worked ID was checked using the local Python package.

For focused source references, use [README](README.md), [architecture](docs/architecture.md), [API contract](docs/api.md), [data model](docs/data-model.md), [trajectory](docs/trajectory.md), [fleet monitoring](docs/fleet-monitoring.md), [API connections](docs/api-connections.md), [operations](docs/operations.md), [failure matrix](docs/failure-matrix.md), [verification report](docs/verification.md), and [UI design](frontend/DESIGN.md).

