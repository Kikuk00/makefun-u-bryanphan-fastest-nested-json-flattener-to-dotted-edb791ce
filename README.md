# Fastest Nested JSON Flattener to Dotted CSV

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/c/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/Kikuk00/makefun-u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/rank.svg)](https://make.fun/c/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/Kikuk00/makefun-u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/reward.svg)](https://make.fun/c/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

Node 22, stdlib only (`node:fs`). Optimized JSON.parse path: one walk,
dotted names via a segment trie (each path's full name built once, hash
and column index cached; a dotted key and the equivalent nested path
resolve to the same column), cells formatted during the walk into flat
(index, text) pair arrays with no per-row Map, default UTF-16 column
sort, dense rows scatter-joined, sparse rows gap-emitted with cached
comma runs, output written in ~16KiB pieces.

Local benchmark vs a reference-like baseline (JSON.parse + Map per row):
0.60x total CPU across 10 hidden-shape synthetics (74.9 vs 125.8 ms),
practice p1 36.6 vs 75.6 ms. All 5 kit examples byte-identical;
228-case / 7,092-row fuzz vs oracle clean.

Reads the file in `/input`, writes dotted CSV to `/output`.
