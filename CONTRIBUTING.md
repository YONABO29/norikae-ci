# Contributing

Bug reports and documentation improvements in Japanese or English are welcome. Please start with the smallest journey that reproduces the issue. Never attach a confidential feed. Replace real IDs, names and coordinates if you are unsure.

## Local checks

1. Use Node.js 22.15+ and a clean checkout. No runtime packages need to be installed.
2. Edit `src/` for schedule behavior, `web/` for the UI and `bin/` for terminal output. Do not edit the generated HTML directly.
3. If you change the example tables, run `python3 scripts/fixtures.py`. Python is only needed for rebuilding these ZIP archives.
4. Run `node scripts/build.js`, `node scripts/figure.js` and `npm test`. Refresh `docs/example.md` with `node bin/norikae.js examples/before examples/after examples/checks.json --review` redirected as UTF-8.
5. For UI changes, open `dist/norikae.html` locally in a browser with JavaScript, Blob workers and DecompressionStream. Check the two examples, language switch, narrow layout, keyboard controls, ZIP selection and JSON round trip.

## Review priorities

- An inaccurate pass or failure needs a small reproducible regression test first.
- Keep parser failures distinct from service losses. Document newly supported GTFS features.
- Include cases at the exact second of departure, one second later, and at a transfer threshold.
- Avoid undeclared network calls. Reports may contain sensitive operational details.
- Submit only material you have permission to share under the project license.

## Useful first contributions

- Reproduce a result using a small, openly licensed feed and document its license and limitations.
- Test Japanese station search and keyboard navigation on another browser.
- Compare the chosen journey with a hand calculation, including platform-specific transfer rules.

When preparing a release, review the diff and changelog, run the tests, reproduce the demo, and describe any changes to the meaning of a pass. Do not mark unsupported schedules as verified.
