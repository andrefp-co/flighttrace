# FlightTrace 87 · Local engineering build

Open a terminal inside the extracted folder with Node 24 available and run

~~~sh
node api/studio.cjs --offline
~~~

Open [the XR project](http://127.0.0.1:8790/#xr14), or use the address printed by Studio if your port differs. Keep the terminal open while using Studio. No signup, payment or cloud account is required. Close the server with Ctrl+C.

1. Open **Review → Compare full rerun**. A new project uses the repaired 96-part example. Existing saved projects retain their own revisions.
2. Return to **Design → Edit equipment**. Add 20 g to Avionics and ESC, apply, and open **Review**. Inspect which values were rebuilt and which were retained. Compare again. Undo to restore the project.
3. Use **Continuum · Operating range** to check lift assumptions or a cruise estimate. The separate reference cases use fixed fixtures. Only the revision review follows the active geometry.
4. See [what was measured](docs/FLIGHTTRACE-87.md) and [the pressure check](compiler/PROOF87.md).

The editor verifies numerical consistency with its own full model. A matching result can still be physically wrong. Check assembly fit, equipment dimensions, wall thickness, bench data and model limits separately. Manufacturing and flight remain on hold. Keep the full engineering workspace private.

The older notes below are included for historical reference.
