# Inspection and signal workflows

The desktop menus group project, design, electronics, software, simulation, analysis and report commands. The document rail and existing shortcuts remain available. Drag a side divider on wide CAD or PCB layouts, double-click to reset it or use its arrow to collapse the pane. Widths are local to this browser. On small screens the existing editor panels switch individually.

## Inspect a design

In CAD finish any sketch, then use **Inspect 3D**. The model follows current part visibility. **Open GLB reference** reads a local self-contained static glTF 2.0 binary up to 48 MiB. It shows a reference without changing the editable assembly. Use uncompressed triangle meshes. External dependencies, animation, skinned meshes and instancing are unsupported.

In PCB use **3D Board** for the current board, including preview boards. **BOM** filters individual placements. Click a row to focus the component or download the complete placement list. Prices and stock are outside this report.

![Board inspection](images/board54.png)

Drag to orbit, use the wheel or pinch to zoom and select a component by name or by touch. **Edit selection** returns to its owning document. The dimensions are world-axis bounds in millimetres. Sections clip the view without adding a cap or modifying solids. Engineering shows triangle edges. Realistic uses physically based shading and synthetic HDR studio lights. Analysis assigns colors by component identity. Cinematic rotates the view. The PNG export renders the current view at 3840 × 2160 with a 16:9 camera, so check framing.

The viewer uses a snapshot. Close and reopen it after edits. Package detail follows the existing triangle budget. Solder mask, copper and finish colors are illustrative. This view is unsuitable for verifying etch, buried copper, clearances or production tolerances.

## Inspect a sequence

Open World, play a sequence and choose **Scope**. Each channel has its own scale and both share a cursor. Click a plot or scrub to select a sample, then choose **Show in World** to view the pose. Export produces the two selected channels in the current domain.

Statistics cover the full recording. Spectra require at least 16 samples with intervals within 1% of the mean. The worker takes the last power-of-two window, subtracts its mean, applies a periodic Hann window and computes one-sided peak amplitudes with coherent gain correction. A 5 Hz recording can represent frequencies only through 2.5 Hz. Use higher-rate sensor data for vibration studies. Windowing, drift and aliasing can change apparent peaks.

## Execution and validation

The browser compute kernel accepts snapshot jobs for CAD and PCB mesh grouping and signal analysis. Geometry arrays transfer back from a dedicated worker. Closing the inspector terminates pending work. Existing simulation and PCB solvers remain separate. This is application code with no OS privileges.

The Three.js r180 modules load on demand with a WebGPU renderer and WebGL 2 fallback. World keeps its own WebGL and software paths. During movement the inspection renderer can lower pixel density to half the normal ratio. Static views and exports regain full resolution. The app manifest provides launch metadata and shortcuts. A first load and uncached resources need network access.

In a local Chromium software-rendered check at 1440 × 900 the viewer used 6,594 aircraft triangles and 22,014 demo board triangles. The second run measured 55.55 ms per animation frame over 18 intervals after adaptation. CAD and drawing switches took 99 to 192 ms across five samples measured through two animation callbacks. These are indicative headless timings, not performance guarantees. No physical GPU or phone was benchmarked.

Run npm test and npm run test:browser. The latter expects Playwright Chromium. For graphics checks open both inspectors, test WebGPU and fallback separately, select a part, cut a section, export PNG and verify both dimensions and pixel content.

Three.js and its GLTFLoader and BufferGeometryUtils add-ons are distributed under [MIT](../vendor/three-LICENSE.txt). Local import paths use the bundled modules. IBM Plex Sans and Mono use the [SIL Open Font License](../brand/plex-OFL.txt).
