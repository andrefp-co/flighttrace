# Compare one design change

Start in **Workspace → Verify → Continuum** and select **Cruise energy** for a snapshot of the nominal geometry. The cruise tool treats all inputs as editable. It does not pass a lift limit, an added payload or a flight model into a steady-cruise calculation. It starts at 1 g. Set the total mass explicitly. The estimate assumes a low-speed electric fixed-wing aircraft.

## Five-minute exercise

Build a separate, fictional example in an unused file. From the repository root, run

~~~sh
node tools/build-power-demo.cjs FlightTrace-Cruise.html
~~~

Open the file in a browser. Everything in the example works without a network or an account, except that AI text requires a compatible browser with a model already available. The example uses 2 kg, 0.45 m², 1.8 m and a 90 Wh budget. Try it before reading the expected results.

1. Check whether the model covers 60 km with a 2 m/s headwind. Save the case.
2. Change only headwind to 5 m/s. Recheck the saved file and describe what changed.
3. Return the wind to 2 m/s. Recheck the original file. Now test the weather range.
4. Use **Give feedback**. The downloaded plain text contains only perspective, outcome and your two comments. Review before sharing. No feedback is uploaded.

The example should change from about 75.00 to 51.12 km. A second person with different inputs should see a hold. A teammate can independently re-enter the original conditions to obtain a match. Hold the mass constant for a capacity sensitivity study. For a different pack, also enter its updated installed mass. Level cruise excludes climb, wind variation along the route, reserve and return. Never use it to plan a flight.

## What the review file means

The file records model inputs and the two optima under the specified weather scenario. The receiver supplies local inputs and runs the solver again without reusing the sender's cache. Inputs and scenario must match the canonical JSON exactly. Numeric result comparisons allow 1e−10 times the larger of one and the expected magnitude. This is a reproducibility test of one implementation. It cannot establish physical validity or authorship. The file is unsigned. Keep proprietary values private.

Changes to usable energy at fixed mass rescale duration and distance. Other physical inputs or weather mode must match the cache key. The cache holds at most eight cases in memory. A separate explanation button uses the [browser Prompt API](https://developer.chrome.com/docs/ai/prompt-api) only when the browser reports an installed model. Only the calculated engineering note is included. The explanation never changes the solver, exports or checks.

## Tests

~~~sh
node --test tests/flight-power.test.cjs tests/power-review.test.cjs
~~~

Read [the equations and validation scope](flight-power.md).
