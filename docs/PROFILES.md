# Profiles, sections and OpenFOAM

[Open CAD](https://andrefp-co.github.io/flighttrace/#cad). **New** starts a blank assembly. Skip New to add to an existing one.

## Revolve a custom section

1. Choose **Revolve** in CAD. In **Dimensioned shapes**, insert a 100 × 60 mm **Slot** centered at (0, 0).
2. Keep the vertical axis. Set X to −85 mm and the angle to 230°. Choose **Fit sketch** to include the dashed axis. Review the mesh and its volume in the inspector.
3. Press **Revolve** in the inspector. Select the part and choose **Edit sketch / depth** to change the shape or operation. **Rebuild** preserves the part identity and transform.

![Revolve preview](images/sketch56.png)

Leave the position empty to use the minimum edge of the profile. If only a single point touches there, the default axis sits 10% of the profile span beyond the edge. An explicit axis can follow an entire edge or sit outside the profile. Crossing the profile or touching just a vertex is rejected. Angles support either direction, from 1° through 360°. An inner loop sweeps a cavity. Partial turns include end caps.

## Draw and edit

- Choose **Rectangle**, **Ellipse** or **Slot** under **Draw on canvas**, then click two opposite corners. **Circle** and **Polygon** use a center and a rim point. Two clicks replace the active loop. Escape returns to Polyline.
- Choose **Polyline** to place points or click a handle. Enter exact coordinates and **Apply**, **Delete** the vertex or **Split next edge** at its midpoint. Dragging respects the snap increment. Undo and redo cover loop edits in the current session. A saved draft restores the geometry without the undo history.
- **Taper** scales the far end as a percentage of the original. **Oblique** translates that end along the two sketch axes. **Twist** rotates the section through the signed angle. Scaling and twisting use the center of the profile bounds.
- These tools build editable triangle meshes. The preview reports approximate mesh volume. Angular resolution adapts to the assembly limit of 40,000 imported triangles. Check fine details before fabrication. Curves are sampled and general 3D self-intersections are not tested. The optional FreeCAD extrusion bridge and macro support straight extrusions only.

## Make a plate with a through hole

1. Choose **Sketch**. Use XY, offset 0 mm and depth 20 mm. Width 100 and height 60 give a 100 × 60 mm rectangle when you click **Rectangle**.
2. Choose **+ Inner loop**, enter 20 for diameter and click **Circle**. The two coordinates on the right set the center. Choose **Extrude**. Select the part and use **Edit sketch / depth** to change the original loops, or choose **Show all** to see surrounding parts.
3. To extract a new cross section, select the part, start a new sketch and set XY offset 10. Choose **Slice at plane offset**. The plate should give two loops. **Profile DXF** exports the planar coordinates in millimetres. Slice away from mesh vertices, coincident faces and open edges. Review the loops before using them.

Click to place vertices, drag to adjust them and use Shift drag to pan. Backspace removes the last point, Enter builds and Escape cancels when the canvas has focus. The wheel zooms toward the pointer. The same sketch works in XY, XZ or YZ. Positive depth follows the missing axis, negative depth reverses it. Box and circle dimensions replace the active outline. Enter an offset to move the start plane. Individual outlines allow 512 points, up to 16 internal cuts and 1,500 points total. Separate islands and nested or overlapping cuts need separate operations.

Sketches and editable profile definitions travel with project JSON. Rebuilding edits the part in its original local frame and keeps its assembly transform. An extracted section is an independent world-space slice. Sectioning does not reconstruct native CAD features. Geometry uses planar triangles and circles use 64 edges. [Earcut 2.2.4](https://github.com/mapbox/earcut/tree/v2.2.4) triangulates planar faces under the [ISC license](../vendor/earcut-LICENSE.txt).

## Airfoil data

The offline [coordinate subset](../data/sections.js) includes NACA 0015, 0018, 23012, 2412, 2415, 4412 and 6412 from the [University of Illinois UIUC Airfoil Coordinates Database](https://m-selig.ae.illinois.edu/ads/coord_database.html). For example, [NACA 2412 source points](https://m-selig.ae.illinois.edu/ads/coord/naca2412.dat). Normalized sample values are retained. Width scales the nominal chord, and the two position fields set the coordinate origin. **Use width as chord** inserts a stored section. **Import .dat airfoil** accepts a single normalized outline or a pair of upper and lower surfaces with point counts, up to 100 KB. Check the preview, trailing edge and orientation. A chord line in YZ extrudes along X. These coordinates supply geometry only. They contain no aerodynamic polar or test validation.

## External flow verification

Select one closed solid and choose **FEA / Flow → Selected solid · OpenFOAM**. Pick the inlet speed, kinematic viscosity and base cells per longest dimension. The ZIP contains an ASCII STL in metres, an enclosing block mesh, [snappyHexMesh controls](https://doc.openfoam.com/2606/tools/pre-processing/mesh/generation/snappyhexmesh/castellation/), velocity and kinematic pressure fields and a laminar simpleFoam setup. Flow is in +X. A topology check blocks known open edges. It cannot exclude self intersections, slivers or other invalid geometry.

In an empty unpacked case with OpenFOAM v1912 initialized, run the following.

```sh
blockMesh
snappyHexMesh -overwrite
checkMesh
```

Inspect the part wall and mesh in ParaView. If the approximation is suitable, run `simpleFoam > solver.log`. **Read solver log** charts initial residuals on a log scale and uses the first pressure correction per iteration. It cannot identify which geometry produced the log.

For the plate above, a Chromium-exported case with 0.02 m/s inlet, 0.000015 m²/s viscosity and resolution 8 yielded 272 STL triangles, Re 133.33, 113,159 cells and 1,992 wall faces. OpenFOAM v1912 checkMesh reported Mesh OK. The solver completed 150 iterations. [Recorded residuals](plate-residuals.csv) show the initial residuals per iteration. At iteration 150 the velocity residuals were 1.1e-6, 5.9e-6 and 5.2e-6, above the 1e-6 control in the case, so the run stopped at its end time and not on convergence. The runtime also reported a UCX diagnostic socket permission warning. This was a serial workflow check. It establishes neither mesh independence nor accurate surface forces. Inspect the hole resolution, change domain size and refine before drawing conclusions. Thin features can disappear. No turbulence, compressibility, thermal coupling or moving geometry is modeled.
