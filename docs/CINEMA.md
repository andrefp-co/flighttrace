# Flight deck scenarios and replay

Open the [harbor approach](../deck.html?world=harbor&camera=follow). The first flight is trimmed and paused. Press **Fly**, use the arrow keys to roll or pitch, then pause after ten seconds. Drag the time cursor, select **Orbit** and press **Replay**. Repeat with **Profile** to inspect pitch at the same instant.

## Change the experiment

Open **Setup → Scenario** and choose a preset or customize the location, runway, airframe and atmosphere. Press **Load flight** to initialize a new run. **Restart** repeats the loaded physics settings. **Save preset** replaces the single local scenario slot on this browser. **Copy link** includes the current form settings, aircraft, sun and camera. Flight controls, telemetry, private layer credentials and image quality settings stay out of the URL.

| Preset                                  | Initial conditions                     |
| --------------------------------------- | -------------------------------------- |
| [Harbor](../deck.html?world=harbor)     | Manhattan, calm, standard atmosphere   |
| [Crosswind](../deck.html?world=east)    | JFK, 6 m/s from 132°, ISA −3 °C        |
| [High field](../deck.html?world=alpine) | Bogotá, 3 m/s from 050°, ISA +12 °C    |
| [Sunset](../deck.html?world=sunset)     | Manhattan, 4 m/s from 230°, ISA +5 °C  |
| [Cold air](../deck.html?world=cold)     | Anchorage, 5 m/s from 260°, ISA −25 °C |

JSBSim starts from a calm trim and ramps the horizontal wind over five simulated seconds with a smooth cubic transition. Wind direction is the bearing **from** true north, increasing clockwise. The temperature offset changes the JSBSim atmosphere. At initial altitudes of 2,150 m MSL or higher the bundled C172P model starts with a simulated mixture command of 0.75 to help trim converge. These values are simulation assumptions. Clouds, time of day, ground imagery and camera position affect only the view.

## Inspect and export

The integrator runs at 120 Hz of simulation time. The recorder samples at approximately 10 Hz for up to 36,000 frames. Playback interpolates positions and angles between samples and leaves the live state untouched. **End** returns to the live position. **Fly** continues from there. Orbit makes one revolution in 16 simulated seconds. Select a replay speed between ¼× and 2×.

**Snapshot** captures a PNG at the current render resolution. **Save video** records playback from the selected position or the beginning if the cursor is at the end. Stop early with **Stop video**. Recording uses the browser's available WebM or MP4 encoder and real rendering performance determines the frame rate. Focus loss pauses playback. Capture is disabled when an external ion layer is connected.

Use **Setup → Data** to export CSV with measured model wind and outside temperature, export replay JSON or send the run to log analysis. Export before leaving the page to retain the data. Only the scenario preset is persisted.

## Scope

The exterior cameras use original illustrative airframe meshes. Geometry is independent of the JSBSim model and of the CAD editor. World presets configure existing geographic locations. Airport geometry and collision limits are simplified. Do not use this simulation for navigation, pilot training, hardware qualification or flight safety decisions. See [model and imagery sources](FLIGHT-DECK.md).
