# Solid operations in FlightTrace

Choose **CAD → Solids**. Start with the 60 × 36 × 6 mm plate, leave **Drill through** set to a 6 mm diameter at U = V = 0, then choose **Compute solid**. A centered cylindrical cut removes 54π mm³ from 12,960 mm³. The expected remaining volume is approximately 12,790.354 mm³. Drag the preview to inspect the result. **Save STEP** stores the kernel geometry. **Add mesh to CAD** inserts a separate tessellated part and supports CAD undo.

## Use your own sketch

1. Finish an extrusion, oblique prism or revolution in CAD. Select it and open **Solids**.
2. Choose **Build solid** to check topology, calculate volume and export a STEP file.
3. To drill, enter U and V in the source sketch plane, in mm before the assembly transform. Diameter is in final mm. The cutter passes along the sketch normal. At an edge this can create an open notch. Inspect the result.
4. For **Subtract tool**, **Union** or **Intersection**, select a second completed sketch part. Both bodies use their assembly positions, rotations, bounds pivots and scales. The workpiece preview shows the original local mesh until calculation finishes. Change the relative placement in CAD and recompute if necessary.

The two samples are available without modifying a project. Subtracting the 16 × 40 × 12 mm bar from the plate yields two disconnected solids with 9,504 mm³ combined volume. Save the STEP before closing the dialog. CAD insertion combines the tessellated result into one detail part. Original parts remain present and the new part starts at zero mass. Remove redundant geometry and set material, mass and role before simulation.

## Scope and limits

- Open Cascade constructs planar faces with inner wires, sweeps them into solids and performs Boolean operations. Each source and result passes BRepCheck_Analyzer and a positive closed-volume check. The volume comes from BRepGProp. These checks address geometry and do not certify manufacturability or structural performance.
- Revolutions and the cylindrical drilling tool have analytic curved surfaces. The sketch editor supplies polygonal loops for circles, ellipses and rounded corners. Their original smooth curves cannot be recovered from those samples. Twist, taper, negative scales, nonuniformly scaled revolutions and nonuniformly scaled drilling are unsupported. Imported meshes and inserted results have no editable profile.
- Results are single operations on one or two source profiles. The project stores the inserted display mesh, not a persistent Open Cascade feature tree. STEP preserves the boundary representation. Mesh deflection is 0.05 mm linear and 0.16 radians angular. The viewport accepts up to 40,000 imported triangles per assembly. Volume is reported in mm³, mesh coordinates in metres.
- The optional kernel runs only on **Compute solid**. Each operation uses a disposable worker and stops after 120 seconds or on cancellation. Use HTTPS or localhost. No design data is sent for processing.

## Dependencies and verification

The worker loads [replicad-opencascadejs 1.2.1](https://www.npmjs.com/package/replicad-opencascadejs/v/1.2.1) under its [LGPL 2.1 license](https://cdn.jsdelivr.net/npm/replicad-opencascadejs@1.2.1/LICENSE). This optional dependency is separate from the FlightTrace source. The browser checks its cache and a local installation first. On a miss it requests the JavaScript and WebAssembly files from jsDelivr or unpkg with credentials omitted. Those services receive ordinary network metadata. The first download is about 22 MiB. Both files must match SHA-256 digests pinned in solid-worker.js, including on cache hits. Browser storage eviction can require a fresh download.

The default tests exercise coordinate frames without a network request. To include kernel tests on a development checkout, install the exact optional package locally and run the test file.

```sh
npm install --no-save --package-lock=false --ignore-scripts replicad-opencascadejs@1.2.1
node --test tests/solids.test.cjs
```

The integration test checks Boolean volumes, STEP solid and cylindrical entities, negative-depth oblique sweeps, signed revolutions, holes, empty cuts and mesh acceptance by the assembly validator.
