# Reproduce the XR comparison

Use the [engineering workspace](README.md). Run these commands separately, on an idle machine with a consistent power mode. Local data and a pinned copy of the original 90 solver are included. Each comparison reconstructs the reference in a temporary directory, checks the source digests and removes it on completion.

~~~sh
node tools/compare93.cjs > full.json
node tools/matrix93.cjs > pairs.json
node tools/energy93.cjs --edits
node tools/energy93.cjs
~~~

## Interpreting the measurements

1. The first command rebuilds the stock aircraft and 110 revisions with reuse disabled in the 90 reference. The other arms use 90 accelerated and the 93 design session. The order rotates through six permutations. Every revision must match the full result and both accelerated section receipts must agree. The counts cover 1,264,732 numbers including the stock calculation.
2. The second runs 15 sweeps in a fixed order. Each sweep starts from a stock review. Timing begins at recipe input and ends after the section check. Aircraft loading, drawing, and comparing the two completed outputs are excluded. Each edit has its own median for each version. A strict win requires a lower 93 median. Individual trials, including losses, stay in the output.
3. The third times complete equal-work editing blocks, including result comparisons. The fourth checks fresh-process first review and late control changes. The fresh-process metric covers the numerical engine, without browser drawing or networking. A CPU-time reduction cannot answer the energy question. Follow [the meter protocol](additions/docs/ENERGY-93.md).

The [independent host replay](HOSTED.md) compares the complete fields locally and then compares exact fingerprints across hosts. Both hosts use the same underlying solver formulas. Hardware measurements and flight qualification are separate work.

## Cross-host and editor evidence

The [release job](https://github.com/andrefp-co/flighttrace/actions/runs/52790809779) and [pull request job](https://github.com/andrefp-co/flighttrace/actions/runs/52790885332) independently matched the local result digests on Linux x64. The local machine used Node 24.24.0 and the Ubuntu runners used Node 24.22.3. Each host matched all 1,264,732 design numbers and 127,468 flight numbers, including two 1,201-frame gust histories. Out of 10,656 part occurrences, the design session captured 195 and reused 10,461. See [the exact fingerprints](xr93-expected.json).

A separate Studio transaction replay compared every revision with a full 90 rebuild carrying the same file schema, units and source hash. It matched all 1,399,414 scalar fields and separately checked 167,166 model numbers. Run `node ../flighttrace/release93/editor-replay.cjs` from the assembled engineering directory with the public checkout at `../flighttrace`.

Chromium at 1440 × 844 and 390 × 844 reproduced the baseline, an avionics mass change of +20 g and a P26 move of +1 mm in Z. Each case matched 11,320 numbers on both displays. The mass change reused all 520,842 triangles. The geometry edit rescanned 19,038 and reused 501,804. All 15 theme variables and 202 computed style comparisons agreed with 92. In Design and Review, pixel differences were confined to the release digits.

The replay uses two independent installations of the same numerical model. It makes no claim about a physical airframe, thermal behavior, peer network throughput, or energy savings on an unmetered host.
