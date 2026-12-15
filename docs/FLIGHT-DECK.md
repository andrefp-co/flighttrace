# SWORT FlightTrace | Flight deck

[Fly over Lower Manhattan](https://andrefp-co.github.io/flighttrace/deck.html) · [787-8 at JFK](https://andrefp-co.github.io/flighttrace/deck.html?airport=KJFK&model=787-8)

Use HTTPS or localhost, WebGL 2 and a network connection. Select an aircraft, airport and runway end, then **Load flight**. Every start is airborne in an attempted level trim on the extended centerline. Fly the descent yourself. Use **Fly** or Space to begin. Arrows pull, push and roll. A/D move the rudder and W/S change power. Release to center. The trainer has fixed gear.

**Analyze** opens the recording in Log analysis in this tab. Save CSV or **UE5 replay** before leaving to keep a copy. Recording samples at 10 Hz, up to 36,000 frames. Physics advances at 120 steps per simulated second. Long browser stalls slow simulated time. The display shows calibrated speed as IAS, altitude in feet on the tape and metres in the recorder, and vertical speed in ft/min. The two windshield designs share a simplified panel.

## What drives the flight

The deck runs JSBSim in WebAssembly with the C172P or 787-8 XML model, their propulsion models and explicit control inputs. Neither is validated here against manufacturer test data. Studio CAD edits do not update these XML models. World retains its separate trainer, simplified fleet motion and prescribed CAD path. The fleet path rate follows normal acceleration, bank, gravity and speed with a density-dependent lift cap. The commanded speed is a target. **Set starting point** applies the current entries as initial conditions.

A steep pitch by itself does not trigger failure. The shared illustrative stress rule integrates three times the squared fractional excess above the most exceeded limit per second, with separate positive and negative loads, speed and Mach thresholds in [envelope.js](../envelope.js). World approximates equivalent airspeed from density. The deck uses JSBSim calibrated speed. A full stress bar ends the run. There is no component fracture, flutter or fatigue solver. The deck stops 3 m above the selected field elevation. Runways are visual guides with simplified markings. Terrain, buildings and runway contact are not collision surfaces. These experiments are unsuitable for flight planning, training credit or airworthiness decisions.

## Native Unreal replay

1. Install Unreal Engine 5.5 with a C++ toolchain and a compatible [Cesium for Unreal](https://cesium.com/learn/unreal/unreal-quickstart/) plugin. Generate project files for [FlightTrace.uproject](../unreal/FlightTrace/FlightTrace.uproject) and build the FlightTraceEditor development target.
2. Make a level with a Cesium Georeference near the recording, a CesiumSunSky and your licensed terrain or city tiles. Use the default georeference at unit scale. Place one FlightTracePawn in the level. It possesses Player 0. The project supplies a replay camera. The level, scenery service and cockpit mesh are not bundled.
3. Save **UE5 replay** from the browser and copy FlightTrace.json into unreal/FlightTrace/Saved/. Press Play. The pawn reads swort.ue.1, interpolates geographic positions and spherical-interpolates attitudes with true heading converted to east-south-up yaw. Use Playback Rate zero to pause and Restart Replay to rewind. A geoid correction is required to convert MSL to ellipsoid height. Set Ellipsoid Offset Meters for the scene. Zero is an approximation.
4. Compare the first and final recorded positions and local headings against the rendered level. Check for a level horizon in a zero-bank turn through north. The browser export is the interface. No live Unreal process runs on GitHub Pages. The native target still needs a build and visual check in Unreal.

## Reproduction and data credits

Run npm test. To check the real WASM models from the repository root, run the following with Node 22 or later.

```sh
npm install --prefix /tmp/ft-check --ignore-scripts @0x62/jsbsim-wasm@1.2.4-beta.4
node tools/verify-flight.mjs /tmp/ft-check/node_modules/@0x62/jsbsim-wasm/dist
```

- [JSBSim v1.3.3](https://github.com/JSBSim-Team/jsbsim/tree/v1.3.3) XML files retain original notices. See [LGPL](../deck/JSBSim-LGPL.txt) and [SDK license](../deck/SDK-LICENSE.txt). The deck downloads the [SDK](https://www.npmjs.com/package/@0x62/jsbsim-wasm) and binaries with SHA-256 checks and [CesiumJS](https://github.com/CesiumGS/cesium/tree/1.131) with script integrity from jsDelivr. Cesium workers, Natural Earth overview and styles also use that CDN.
- [NYC Open Data building footprints](https://data.cityofnewyork.us/resource/5zhs-2jue.geojson?%24where=within_box(the_geom,40.72,-74.023,40.699,-73.992)&%24limit=3500) supply simplified exterior prisms using roof height and ground elevation. [OurAirports](https://ourairports.com/data/) supplies airports.csv and runways.csv. Run python tools/deck-data.py nyc.geojson airports.csv runways.csv JSBSIM_DATA_ROOT to refresh. Coordinates, coverage and counts can change.
- [USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) aerial tiles near Manhattan and JFK use a small approximate geographic mosaic. Run python tools/deck-imagery.py to populate missing mosaics. Stream USGS imagery for additional US coverage. Without streaming most airports show only runways over a coarse globe.
- Optional worldwide [Cesium OSM Buildings](https://cesium.com/platform/cesium-ion/content/cesium-osm-buildings/) uses OpenStreetMap contributors' data via your own restricted public Cesium ion token. Never use an administrative or secret token. This replaces local buildings for the session. The app does not persist the token. Access depends on your account and may consume quota. The streamed buildings may sit above the flat globe. The optional service was not verified with a live account.
