# Verification report

Executed locally through 6 December 2026. These are measured smoke-test results, not
production capacity guarantees. No hosted CI execution is claimed.

## Laptop dashboard proportions — 6 December 2026

The compact desktop layout passed its TypeScript/Vite production build and 17
existing Chromium cases covering appearance, keyboard navigation, responsive
screens, generation/replay/history, device-location errors and late responses,
Test Lab reporting, and trajectory routing. The initial responsive run caught
mobile overflow from the revised sidebar padding; that was corrected before
the passing run. No backend logic or database format was changed.

A separate browser inspection at device scale factor 2 checked 1440×732,
1366×768, 1280×800, 1024×768, 900×800, 390×844, and 320×740. There was no
page-level horizontal overflow. At the three wider laptop sizes, all nine
observation inputs and the Generate button fit without scrolling. At 1440×732,
the form began at y=271 and the button ended at y=707; the root font remained
16 px. Tablet and phone layouts retain normal vertical scrolling. Keyboard
brand focus remained visible, and appearance/viewport changes made no POSTs.

Midnight, Daylight, mobile, and laptop screenshots were reviewed. The one-off
inspection report and images are in ignored `frontend/test-results/` as
`compact-layout-report.json`, `compact-*.png`, and
`compact-daylight-1440.png`. These are local checks; the live Render site needs
a deployment of the source changes before it shows this layout. Earlier Python
test totals and benchmark figures below were not remeasured for this UI change.

## Spatial Studio appearance checks — 4 December 2026

The TypeScript/Vite production build passed and the local Docker gateway was
rebuilt. The complete Chromium suite passed 36 tests, with nine environment-gated
tests skipped for the same separate-server, hosted/public, operator-credential,
and timed-API configurations described below. Enabled tests exercised real
generation/history and the existing import, fleet, live-map, and retry journeys.

Five new appearance cases covered Midnight/Daylight and accent persistence,
reset, invalid preferences, blocked storage, system reduced motion, an
input-driven globe marker, bundled Syne availability, dialog focus, and mobile
bounds. The preference tests verified that credentials were not saved and
appearance changes submitted no observations. Desktop and 390-pixel mobile
screenshots were inspected for Generate, Operations, API Connections, Health,
and the settings panel. Daylight/Violet was inspected separately. Review found
and corrected a clipped sidebar wordmark and faint globe lines in Daylight.

After those refinements, all seven focused appearance/workspace checks passed
again. The rebuilt gateway returned HTTP 200 for the document, theme stylesheet,
and bundled Syne font. The final desktop/mobile screenshots were reviewed.

The implementation and preference contract are documented in
[frontend/DESIGN.md](../frontend/DESIGN.md). Screenshot artifacts are generated
under the ignored `frontend/test-results/` directory. Reproduce the focused checks
against the running local stack with:

```powershell
$env:WEB_PORT='18081'
$env:TEST_TOKEN='choose-a-local-test-token'
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml up -d --build --no-deps --wait gateway
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml --profile test run --build --no-deps --rm browser-tests npx playwright test tests/appearance.spec.ts tests/workspace.spec.ts --workers=2
```

## Fieldwork interface checks — 2 December 2026

The redesigned local dashboard passed its production TypeScript/Vite build and
31 Chromium tests. Nine tests requiring separate Help verification servers,
hosted/public deployment configurations, operator credentials, or the dedicated
timed-API flag were skipped. Generation, history, trajectory analysis, live maps,
location-permission failures, timed generation, fleet recovery, and external
import retry behavior were exercised by the enabled tests.

The new workspace checks cover the keyboard tool switcher, Escape/focus
restoration, changing unsaved coordinate previews without POST requests,
locally bundled fonts, real plot zoom/fit controls, and page overflow across the
screens at 390 px. Desktop and mobile screenshots were reviewed; observations
led to refinements in panel alignment, short-window navigation, and the skip link.
The design source notes and font attribution are in
[frontend/DESIGN.md](../frontend/DESIGN.md).

After the visual refinements, six focused workspace/API tests passed again,
including skip-link focus, modal keyboard behavior, import replay, pagination,
credential isolation, and mobile layout. The final build emits the font files
and their license documents under `/assets/` for local delivery.

## API Connections checks — 2 December 2026

The production TypeScript/Vite build passed. Four focused Chromium cases passed
against the local gateway, with a mocked external GPS feed and a real
PostgreSQL-backed import destination. They covered service connection checks,
generation replay, saved-record reads, paginated collection, text metrics,
mobile overflow, external mapping and unit/time conversion, source/destination
credential isolation, validation before writes, 100-row bounds, HTTP errors,
masked cURL commands, and console settings clearing on reload/navigation.

The uncertain-commit scenario saved a source observation, dropped its HTTP
response, and retried with the same normalized payload/key. The original ID was
replayed and history contained exactly one record. Five existing browser
generation, history, trajectory, Test Lab, and Operations journeys also passed.
Desktop/import and mobile screenshots were reviewed. No real provider credentials
were used, and no unattended feed synchronization is claimed.

Initial container checks lacked secure-context APIs at the internal gateway
hostname. The focused test browser now treats only that test address as secure
to match localhost/HTTPS; application security settings are unchanged.

## Fleet monitoring checks — 2 December 2026

The Operations increment passed 14 focused Windows Python 3.11 API tests and the
complete 134-test Linux Python 3.12 suite, including real HTTP tests across both
PostgreSQL-backed replicas. Frontend TypeScript and the Vite production build
passed. The rebuilt gateway and fleet endpoint returned HTTP 200. Earlier results
below retain their original scope; older benchmark numbers were not remeasured.

Eleven existing Chromium journey/live-map tests passed. The new Operations
journey passed after fixing a latest-record query timeout, then passed again
with an exact reconnect-state assertion. It exercised real PostgreSQL ingestion,
nearby exclusion of stale/self observations, following, disconnect retention,
successful retry, and mobile layout. Desktop and mobile screenshots were reviewed.

The PostgreSQL query review found that an OR-based comparison filtered thousands
of historical rows per vehicle lookup. On roughly 30,600 named event rows,
`EXPLAIN (ANALYZE, BUFFERS)` measured about 16.18 seconds before the correction and
0.74 seconds with an indexed `(captured_at_ms, id)` row-value range comparison.
The full 134-test suite passed again after that change. These are development
samples, not a large-fleet capacity guarantee.

## Earlier executed checks — October 2026

| Check | Result |
|---|---|
| Windows Python 3.11 local suite | 76 passed; 3 live-service tests skipped |
| Linux Python 3.12 full suite with real services | 79 passed, no skipped tests |
| Real HTTP across two PostgreSQL-backed replicas | All skipped tests run separately: 3 passed, including client disconnect followed by retry |
| Chromium browser acceptance | 4 passed: generation/retry/decode/history/reload; mobile disconnected health; Test Lab/report; trajectory/A* path |
| Frontend TypeScript and production build | Passed |
| Trajectory validation | Haversine + altitude distance, every break reason, ordering, limits, API, and A* route passed |
| npm dependency audit after Playwright update | Zero reported vulnerabilities |
| API kill/restart and database restart | Passed on 13 October; acknowledged history and idempotent replay retained |
| Bounded load, latency, disconnection, cancellation | All passed; fresh committed record retrieved after every scenario |
| Independent watchdog with runner paused | Proxy restored; runner unpaused and cancelled safely |
| Runner restart | Existing report retained and retrieved |
| PostgreSQL binary backup/restore | 19,659 records, 2,766 request results, 3 allocation rows restored; no orphan records |
| Standalone SQLite HTTP and restart | 3 HTTP tests passed; history and original retry response survived API restart |

The browser tests found an HTTP-origin `randomUUID` issue; generation now uses
128 cryptographically random bits from `getRandomValues`. Other hardening covers
oversized numeric inputs, safe unexpected-error responses, configured batch
limits, a total request deadline, concurrent fault cleanup, and publishing test
completion only after its report is ready.

The Python container suite emits a Starlette deprecation warning about its
httpx-based test client. Tests pass; runtime HTTP traffic uses Uvicorn.

## Live fault results

Two API workers, Toxiproxy, PostgreSQL 18, four concurrent requests, batch 10,
eight-second run budget, maximum 10,000 requested IDs, two-second faults.
The duration budget can stop a run before the maximum ID count is reached.

| Scenario | Requested IDs | Received unique IDs | Failed requests | Duplicate IDs |
|---|---:|---:|---:|---:|
| Load | 7,080 | 7,080 | 0 | 0 |
| Database latency | 5,440 | 5,400 | 4 | 0 |
| Database disconnect | 4,640 | 4,600 | 4 | 0 |
| Cancel during disconnect | 40 | 20 | 2 | 0 |

Failed HTTP requests can have uncertain commit outcomes; received IDs are not
the total number of durable records. Applications must retry their original
key to resolve such outcomes. The lab reports these requests as failures rather
than silently assuming that no data committed. Readiness and a fresh durable
write were verified after every scenario. Reports remain in the lab-results
volume and can be downloaded in Test Lab.

## Benchmark results

Repeated on 21 October 2026 with no artificial faults. The raw CLI ran on
Windows 10 build 26200 with Python 3.11.8. Durable benchmarks ran in Docker
Desktop / WSL2 Linux 6.6.87.2 with Python 3.12.15. SQLite used WAL/FULL in a
temporary file; PostgreSQL used synchronous commits through the fault-free
local proxy. The host also ran the development containers, so these are noisy
development measurements rather than production capacity guarantees.

Raw generator, 100,000 IDs:

| Threads | IDs/sec | Seconds | Duplicates |
|---:|---:|---:|---:|
| 1 | 89,959 | 1.112 | 0 |
| 8 | 15,066 | 6.637 | 0 |

The shared generator deliberately serializes timestamp and sequence allocation.
On this workload, additional threads added lock and scheduling contention rather
than throughput. Scale with distinct worker-owned processes instead of threads
sharing one generator.

Direct generation/storage, 10,000 IDs in 100-ID batches:

| Mode | IDs/sec | p50 batch ms | p95 batch ms | p99 batch ms | Duplicates |
|---|---:|---:|---:|---:|---:|
| Core memory in container | 40,558 | 1.453 | 8.793 | 9.962 | 0 |
| SQLite durable | 6,498 | 11.300 | 40.002 | 49.579 | 0 |
| PostgreSQL durable | 1,293 | 75.033 | 103.829 | 120.517 | 0 |

End-to-end through Nginx, two APIs and PostgreSQL, 16 concurrent clients:

| Batch | Requests | IDs | IDs/sec | p50 request ms | p95 request ms | p99 request ms |
|---:|---:|---:|---:|---:|---:|---:|
| 10 | 1,000 | 10,000 | 494 | 272.506 | 544.659 | 1,418.148 |
| 100 | 100 | 10,000 | 2,393 | 389.582 | 1,700.123 | 2,145.770 |

Both HTTP runs returned every requested ID, zero duplicate IDs, zero failed
requests, and only canonical 32-character IDs. Larger batches raised individual
request latency but increased ID throughput about 4.8x by amortizing transaction
and HTTP overhead. Concurrent request latency includes queueing. Repeat on target
hardware with a longer warm-up and sustained run before capacity planning.

## Reproduce

From the repository root in PowerShell:

```powershell
$env:WEB_PORT='18081'
$env:TEST_TOKEN='choose-a-local-test-token'
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml up -d --build --wait
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml --profile test run --build --no-deps --rm integration
docker compose -p spatial-id-acceptance -f compose.yaml -f compose.test.yaml --profile test run --build --no-deps --rm browser-tests
.venv\Scripts\python -m scripts.lab_acceptance
.venv\Scripts\python -m scripts.watchdog_acceptance
.venv\Scripts\python -m scripts.postgres_restore_test
.venv\Scripts\python -m scripts.failure_test
.venv\Scripts\python -m scripts.benchmark_storage --count 10000 --batch 100
.venv\Scripts\python -m scripts.load_test --url http://127.0.0.1:18081/v1/ids --requests 1000 --concurrency 16 --batch 10
```

For the PostgreSQL comparison, execute `scripts.benchmark_storage` inside api-0
and pass that container's `DATABASE_URL` as `--database-url`. Repeat with
`--batch 1` as the single-record baseline. Benchmark worker 999 must be free.
Do not run fault scenarios concurrently with benchmark or browser tests.

## Scope of evidence

Disk-full and corruption coverage injects SQLite exceptions at transaction
boundaries; it does not damage a real disk. Crash tests use abrupt subprocess
exit before commit and after commit before response delivery. SQLite backup
restore and PostgreSQL binary dump/restore are verified. Restored worker state
was not used for generation: production recovery still requires the documented
safe timestamp barrier and operator control.
This is not proof against every hardware, kernel, filesystem or network failure.
No external security audit, container-image vulnerability scan, sustained
production load test, database HA or multi-region failover is claimed.

The Sites skill's local-preview checks were used to inspect desktop/mobile
screenshots and keep this application local; no hosted Site was created.
