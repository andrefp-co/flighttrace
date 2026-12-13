# SWORT FlightTrace

**Build a mechanism, simulate the circuit that drives it and analyze the results in one browser project.** FlightTrace also includes a flight simulator, aircraft editor, electrical bus model and log analysis tools.

[Open the motor bench](https://andrefp-co.github.io/flighttrace/#bench) · [See a 3840 × 2160 flight render](teton-4k.jpg) · [Bench guide and equations](docs/STUDIO.md#circuit-and-motion-bench)

[Open aircraft CAD](https://andrefp-co.github.io/flighttrace/#cad) · [Open FlightTrace](https://andrefp-co.github.io/flighttrace/) · [Try the bus margin study](https://andrefp-co.github.io/flighttrace/#bus-study) · [Analyze a flight](https://andrefp-co.github.io/flighttrace/analyzer.html) · [ALFA and NASA research](https://andrefp-co.github.io/flighttrace/research.html) · [Working paper](docs/PAPER.md)

[![FlightTrace over the Teton Range](studio.jpg)](https://andrefp-co.github.io/flighttrace/)

## Start an aircraft

Choose **CAD → New** to assemble parts, extrude a convex sketch or import STEP. Select an object to edit its dimensions and mass. Drag it to move it, or drag empty space to orbit. Choose **Test in flight** to apply the measured shape and mass distribution. Save the draft and applied flight together as project JSON.

[Assembly handbook, import requirements and worked example](docs/STUDIO.md#assembly-editor)

## Reproduce a design question

Can a simulated 2.2 A accessory supply cover the demand during a banked turn? Open the [worked example](https://andrefp-co.github.io/flighttrace/#bus-study) or download [teton-project.json](https://andrefp-co.github.io/flighttrace/teton-project.json) and choose **Open project**.

- **Electrical** shows 199 flagged frames out of 601, starting at 13.2 s. Change the monitor limit to 2.4 A and test again. The computed load stays the same. Only the threshold changes.
- **Code** plots the calculated reserve. The example formula uses a fixed 2.2 A comparison. Edit it to test a different value.
- **Flight** replays the simulated manoeuvre. Use **Pin run** to keep it for comparison.
- **CAD** changes the planform and displays the assembly. Apply the design and select **Example flight** to run the profile again.
- **Export** creates a source ZIP with a project file, OBJ, telemetry, scripts, generated C++17 monitor and a test executable's source. Unzip it, enter the electrical folder and run the included check.

The example is a simulation with assumed accessory loads. The bank-dependent servo load is illustrative. The 2.2 A setting is a software threshold. No measured component ratings are inferred.

[Engineering handbook](docs/STUDIO.md) · [Sample CSV](example.csv) · [Report a problem](https://github.com/andrefp-co/flighttrace/issues)


On first visit, **Flight** opens a 60-second turn. Choose **Replay**, hover over a chart, or select **Open run in Log analysis** to inspect the same flight with its electrical warnings. Switch the flight display between m/s and metres or knots and feet. Exported data stays in SI units.

## Run and test

Run `python3 -m http.server 8000 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8000/). No build step is required. Run **`npm test`** with Node.js 22 or newer. CI runs the same checks on pushes and pull requests. Use `npm run format` to format hand-written web and Node sources using pinned Prettier.

[CSV and ULog reference](docs/METHODS.md#csv-format) · [Interval summary](docs/METHODS.md#how-to-read-the-interval-summary) · [Developer checks](docs/METHODS.md#development)

## Privacy and licensing

The studio autosaves one project in browser storage on this site. Select **Saved locally** to clear it and pause saving. Export JSON before clearing site data or changing devices. Imported recordings stay in memory. Sending a simulated run to the analyzer keeps its telemetry in that tab’s session storage.

No analytics or log uploads. On a cache miss, STEP import tries a local kernel and may download pinned JavaScript and WebAssembly from jsDelivr or unpkg. Both files are hash-checked. STEP files stay local. Enabling Streets requests tiles from OpenStreetMap and reveals the approximate viewing area and your IP address. See [offline STEP setup](docs/STUDIO.md#step-interchange).

[MIT](LICENSE) covers original FlightTrace code. Third-party materials retain their own terms. See the [PX4 sample notice](PX4-LICENSE.md), [terrain credits](docs/STUDIO.md#teton-aerial-layer-and-4k-output) and [research data sources](docs/PAPER.md). Simulation and research use only.
