# Journey model and limits

## What is measured

The input specifies one service date per feed, origin and destination IDs, and a window of integer seconds when the passenger is already at the origin. A departure at exactly that second is catchable. For each second, find the earliest scheduled arrival. Ties favor fewer rides, then a later initial departure. Report one witness, even if several itineraries tie.

Every result interval is half-open `[start, end)` in JSON and Markdown. The UI subtracts one second from the end for its inclusive clock display. Adjacent intervals with identical witness objects merge. Itinerary changes can leave adjacent segments with the same arrival delay. Times are seconds on that feed's service-day axis, never a real-time ETA.

| Field | Contract |
|---|---|
| `beforeDate`, `afterDate` | Calendar dates in YYYY-MM-DD or YYYYMMDD, in matching agency timezones |
| `checks` | 1–100 objects. Unknown properties are rejected |
| `id` | Unique 1–60 character name using ASCII letters, digits, dots, underscores or hyphens |
| `from`, `to` | Distinct stop or station IDs in the baseline. Their sets of platforms must not overlap |
| `afterFrom`, `afterTo` | Optional explicit candidate IDs. Missing stops produce an error, not a fabricated service loss |
| `start`, `end` | H:MM:SS or HH:MM:SS in increasing order, through 99:59:59 |
| `minTransferSec` | Integer 0–86400 seconds. No buffer on initial boarding or staying aboard |
| `maxTransfers` | Integer 0–4. Zero requires a direct ride |
| `toleranceSec` | Integer 0–359999. A delay equal to the threshold is allowed |
| `arriveBy` | Optional inclusive deadline. A newly missed deadline fails even inside tolerance |

The verdict is relative to the chosen baseline. If both feeds already miss a deadline, this alone does not fail the test. If the baseline is unreachable for part of the window, those seconds do not count as regressions. If the entire baseline window is unreachable, the check has status `NO_BASELINE`. An empty candidate service day inside calendar bounds can represent a loss and carries a warning. Verify that both dates are actually covered.

In JSON, each result includes the validated check, both sets of endpoint names, `stats`, `intervals`, `worst` and optional `sensitivity`. Each interval contains both journeys or null, signed `delaySec` or null, `failed`, `missedDeadline` and a change label. The labels are `lost`, `gained`, `slower`, `faster`, `same` or `neither`. Counts such as `failedSec` and `deadlineMissSec` overlap. Never add them together. `maxDelaySec` only compares finite arrivals. See `lostSec` separately.

The focus interval prioritizes failures, lost service and new deadline misses. For a failing focus, rerun at its first second with the user buffer set to zero, keeping feed rules. If this finds an earlier arrival, report the shortest transfer on that alternative. The shortfall is specific to the witness. It is neither the smallest possible change to the timetable nor advice to attempt the transfer.

## Search

1. Read UTF-8 CSV and resolve active services using weekday calendars plus removals and additions. Sort stop events by numeric sequence. Expand exact frequencies with an exclusive end.
2. Work backward along each trip. At a boarding stop keep the best downstream exit to the destination. With another round available, the exit may also lead to a journey from the previous round. Continuing on the same vehicle consumes no transfer.
3. Group boardings by stop and sort by departure time. For every index, record the best arrival in the suffix. A binary search finds a valid onward trip after the transfer buffer. When a transfer rule depends on trip or route IDs, consider eligible departures individually, since the best generic option might be forbidden.
4. The set of feasible first boardings changes only one second after a scheduled departure. Evaluate the union of those boundaries from both profiles and the two window edges. Every second between boundaries has the same feasible options. No sampling interval is needed.

For N active calls and K allowed rides, the usual same-stop case needs O(K N log N) time per query and O(K N) worst-case storage for the linked witnesses. Multiple explicit links add lookups. Scoped rules can require a linear scan per arrival, bounded by a comparison budget. Computation is per check. Split large workloads by service area and retain all relevant connections.

## Schedule subset

See the [GTFS Schedule reference](https://gtfs.org/documentation/schedule/reference/). Use a dedicated validator for full specification compliance.

- Inputs include `agency`, `stops`, `routes`, `trips`, `stop_times` and a calendar from `calendar`, `calendar_dates` or both. ZIP members must use their usual lowercase .txt names in a single directory. CLI folders are flat. Files must be UTF-8. Optional BOM and CSV quoting are supported.
- The two service days are evaluated separately. The program does not pull in adjacent days, infer timezones between agencies, or perform daylight-saving wall-clock conversion. Times above 24 hours retain their service-day value.
- A station endpoint covers child platforms without access time. Transfers have directed edges only at the same stop or when explicitly declared. A shared parent alone is insufficient. No routing along streets or `pathways`. No arbitrary walking between nearby stops.
- Stop, route and trip rules use GTFS specificity precedence. Equally specific matching rules raise an error when encountered. Types 0 and 1 use the scheduled gap. No waiting beyond schedule is inferred for type 1. Type 2 enforces the greater of the user buffer and the supplied minimum. Type 3 forbids transfers. Linked-trip types 4 and 5 are unsupported. Block IDs do not grant through rides.
- Only regular pickup and drop-off are used. On-request stops can be passed through. No flexible-service windows, interpolating absent times or non-exact frequencies. Scheduled times flagged as estimates are used with a warning.
- No routing based on fares, capacity, accessibility, bicycles or real-time updates. Do not interpret the transfer buffer as a verified walking time. Feed errors, incomplete service coverage, estimated times and intentional policy changes warrant review.
- Limits per feed are 64 MiB archive size and 64 MiB expanded selected tables, 4096 ZIP members, 1 million active/expanded stop calls and 250,000 expanded transfer pairs. Stored and raw DEFLATE archives are supported. ZIP64, encryption and multipart archives are unsupported. A profile stops after roughly 25 million scoped-rule comparisons. Available memory can be a tighter limit.

## Reproduce the checks

```js
import { readFile } from 'node:fs/promises'
import { compare, readZip } from './src/index.js'

const load = async path => readZip(await readFile(path))
const config = JSON.parse(await readFile('examples/checks.json', 'utf8'))
const report = compare(await load('examples/before.zip'), await load('examples/after.zip'), config)
console.log(report.results[0].stats)
```

The deterministic oracle enumerates forward journeys on 160 pairs of small networks and checks 60 individual seconds each. It covers ordinary same-stop transfers, repeated stops and pickup restrictions. Focused tests cover scoped rules, calendars, ZIP input and the local app's worker. These do not replace field testing on production feeds or manual browser checks.

`node scripts/bench.js 10000` creates two synthetic corridors with 100,000 calls each, one origin–destination pair and one hour of ready times. It prints parsing and comparison times separately. No real feed, ZIP decoding, file I/O or UI rendering is timed. The intentionally changed connection may return FAIL.
