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
