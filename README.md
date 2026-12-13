# Norikae CI

[日本語](README.ja.md) · [Model and limits](docs/model.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

**Test journeys before you ship a timetable.** Compare two GTFS Schedule feeds and find exactly when someone who used to make a connection would arrive later, miss a deadline or lose the last ride.

![A 07:57 departure is one minute too early for a two-minute transfer. The next train arrives at 08:43 instead of 08:13.](docs/school.svg)

An operator can move just one departure and still pass a format validator. A trip-level diff will show a one-minute change. This check asks what that means **at the destination**, including the next available option. It works even when all trip IDs change.

## Try it in a minute

- **Browser** — Download [the standalone HTML](dist/norikae.html) using GitHub's download button and open it locally in a modern browser. Select **EN** in the header. A fictional railway opens immediately. Choose the Mito example for two connections reconstructed from a published timetable change. No account, API key, install, telemetry or upload.
- **Command line** — Use Node.js 22.15 or newer from the repository root. No package install or build is needed.

```sh
node bin/norikae.js examples/before.zip examples/after.zip examples/checks.json --review
```

| Check | Outcome | What the report shows |
|---|---|---|
| School run | Fail | Ready from 07:24:01 through 07:36:00 → 30 minutes later, crossing the 08:30 deadline |
| Last bus | Fail | Part of the window loses the 24:32 arrival |
| Evening express | Pass | 18 minutes saved |

The two failures are intentional. Remove `--review` for the CI exit code. Use `--json` for the actual trip IDs and itineraries behind every interval. [See the generated Markdown report](docs/example.md).

## Use your own timetable

1. Pick a service date in each feed, e.g. equivalent Mondays on opposite sides of the change.
2. Choose an origin and destination by `stop_id`. Set the time range for being **ready to board** at the origin. Give different endpoint IDs with `afterFrom` or `afterTo` if needed.
3. Set a minimum transfer buffer, maximum transfer count and permitted delay. Optionally specify a deadline. Export `checks.json` from the browser to run the exact same checks later.

```json
{
  "beforeDate": "2026-12-07",
  "afterDate": "2026-12-14",
  "checks": [
    {
      "id": "school",
      "from": "YNG",
      "to": "AOB",
      "start": "07:20:00",
      "end": "08:00:00",
      "minTransferSec": 120,
      "maxTransfers": 1,
      "toleranceSec": 300,
      "arriveBy": "08:30:00"
    }
  ]
}
```

Both ZIP archives and flat GTFS directories work in the CLI. New and old schedules can also live in the same feed on different dates.

| Exit | Meaning |
|---|---|
| 0 | All checks passed, or explicitly report-only with `--review` |
| 1 | At least one reachable baseline journey was lost, delayed above tolerance or newly missed a deadline |
| 2 | Invalid input, unsupported data, or any check without a reachable baseline. `--review` does not suppress this |

The window includes `start` and excludes `end`. The UI shows the last included second. Durations measure start times, never passenger counts. A faster journey elsewhere cannot cancel a failed second.

## Integrate in a pull request

[The composite action](action.yml) writes a Markdown table to the job summary. The snippet assumes this project is checked out under `tools/norikae` in the consuming repository. For a remote action, use the published repository path pinned to its reviewed commit. The bundled [workflow](.github/workflows/ci.yml) exercises the local action using the intentional failures in review mode.

```yaml
permissions:
  contents: read
steps:
  - uses: actions/checkout@v7
    with:
      persist-credentials: false
  - uses: ./tools/norikae
    with:
      before: feeds/current.zip
      after: feeds/candidate.zip
      checks: journeys.json
```

The snippet above lists job permissions and steps. Keep private feeds out of public repositories and job logs. Avoid exposing private names in check IDs. The CLI also works in a local or self-hosted pipeline.

## Scope

Fixed-schedule service on **one service day** per feed, with up to four transfers. Same-stop transfers and explicit directed `transfers.txt` rules only. No street walking, delay prediction, real-time data or merging of adjacent service days. The results depend on feed completeness, transfer policy and dates. See [supported data, warnings and algorithm](docs/model.md) before using this for a review.

Use a [GTFS validator](https://gtfs.org/documentation/schedule/validate/) alongside this tool. A [semantic feed diff](https://diff.gtfs.jp/) can explain which records changed. Norikae CI is for testing the trips your users care about.

## Develop

```sh
node scripts/build.js
node scripts/figure.js
npm test
npm run bench
```

The UI and CLI share a dependency-free JavaScript core. The tests include a second, exhaustive solver for small synthetic networks and a [two-train example from JR East's published times](examples/mito/README.md). The software is an initial release candidate. There is no claim of operator deployment or partnership.

Code and original examples are available under the MIT License. Timetable source notes are in the example directory.
