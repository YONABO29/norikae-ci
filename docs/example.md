# Norikae CI · FAIL

2026-12-07 → 2026-12-14 · Service-day seconds · End times are exclusive.

| Check | Result | Failed / window (s) | Lost (s) | Max delay (s) | Focus interval | Arrival before → after |
|---|---|---:|---:|---:|---|---|
| `school` | FAIL | 720 / 2400 | 0 | 1800 | 07:24:01 → 07:36:01 | 08:13:00 → 08:43:00 |
| `last-bus` | FAIL | 1079 / 1500 | 1079 | 0 | 23:32:01 → 23:50:00 | 24:32:00 → — |
| `express` | PASS | 0 / 1800 | 0 | 0 | 16:00:00 → 16:30:00 | 17:20:00 → 17:02:00 |

- `school` at 07:24:01: alternative with a 60 s connection (60 s below the requested buffer). Sensitivity only.
- `school`: newly misses deadline for 720 s of ready times.
- `last-bus` at 23:32:01: alternative with a 120 s connection (60 s below the requested buffer). Sensitivity only.

Durations measure origin-ready times, not riders. Same stop or explicit transfers only. No adjacent service days.
