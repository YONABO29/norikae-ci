# 水戸駅での接続変更を2本で再現する

[JR東日本 水戸支社「2026年3月 ダイヤ改正について」3ページ](https://www.jreast.co.jp/press/2025/mito/20251212_mt01.pdf#page=3) に掲載された日立発、水戸着、水戸発、土浦着の時刻を使った独立の小さなテストです。

日立を同時刻に出発しても、水戸での接続が変わります。乗換時間を180秒と仮定すると、到着は35分早まります。240秒を要求すると、改正後はこの2本だけではつながりません。他の列車は収録していないので、実際に土浦まで行けないという意味ではありません。

## What the test represents

This is a hand-built, two-train regression fixture using eight time facts from page 3 of the linked JR East Mito announcement. The original table and graphic are not reproduced. Only the named connection is modeled. Three minutes permits that connection after the change. Four minutes rules it out. Neither buffer is an official transfer rule.

Dates are test labels bracketing the change. Service IDs, trip IDs, a single stop per station and stop sequences are modeling choices. Arrival and departure at the ends of a modeled leg share the published time. Coordinates and the rest of the network are omitted. These files exercise a subset of GTFS fields, not a complete published GTFS feed. This example is independent of JR East and does not represent an endorsement, an official itinerary, or an operator pilot.

```sh
node bin/norikae.js examples/mito/before examples/mito/after examples/mito/checks.json --review
```
