# FlightTrace 89 · Exact volumes and a tetrahedral envelope

The volume check deliberately reports two separate quantities. The signed boundary integral describes the material volume of a valid oriented solid. The tetrahedra describe an outer envelope produced by a grid approximation. The envelope is useful for conservative spatial exclusion tests. It can greatly overestimate material, especially for hollow wings and ducts.

## Reproduce a local check

```js
const V = require('./volume89')
const state = V.create({gridMm: 8})
const result = state.check(parts)
const evidence = JSON.parse(JSON.stringify(result.claim))
const independent = V.create({gridMm: 8}).check(parts, evidence)
const mesh = V.indexed(independent, 'P26')
const tetCheck = V.createTetra()
const elements = tetCheck.check(mesh)
```

In the browser use `FTVolume89` and `await state.checkAsync(parts, {signal, onProgress})`. The progress callback receives completed and active part counts. A cancellation, changed input or failed comparison cannot replace the last valid snapshot. Reset the state when switching projects. A new recipient needs the authoritative CAD geometry, grid pitch and the verifier. The witness describes the declared results. It is neither a unique identity for arbitrary geometry nor a signed assertion about its author.

The public synthetic tests run with `node --test tests/volume89.test.cjs`. The private engineering build adds `node --test tests/xr-volume89.test.cjs`.

## Exact arithmetic

Every finite binary32 coordinate in mm equals an integer multiple of 2⁻¹⁴⁹ mm. The implementation decodes the sign, significand and exponent directly. It factors out common powers of two for speed. Signed zeros identify the same point in the edge map but remain distinct for bytewise change detection.

For oriented triangles with integer vertex vectors a, b and c, let N = (b − a) × (c − a). With coordinates measured in units of 2⁻¹⁴⁹ mm, the exact signed volume in mm³ is

$$V = \frac{\sum a \cdot N}{6\cdot 2^{447}}.$$

An independent x-flux sum uses (aₓ + bₓ + cₓ) Nₓ as its numerator per triangle. Equality follows by integrating the vector field (x, 0, 0), whose divergence is one. The two integer totals must agree exactly. Every directed edge needs exactly one opposite mate. The checker rejects nonfinite vertices, collapsed or collinear faces, missing mates, incompatible winding, inconsistent flux and a nonpositive total. The receipt stores the exact positive numerator as hexadecimal in `sixVolume447`. The displayed mm³ value is rounded to floating point.

## Construction of the grid

1. Take the global axis-aligned, power-of-two grid in mm. Each occurrence has its own local box of cells. Assign the maximum outer boundary to the last cell on that axis.
2. For each axis, project every triangle bounding box onto the other two axes. Mark the outermost occupied depths for every affected grid column. Fill the depths between them.
3. Retain the intersection of the three fills. For a valid solid every interior point has boundary points on both sides along each coordinate axis. Projected bounding boxes retain those depths, so all three fills contain the interior. This guarantee concerns the supplied coordinates and the closed union of the resulting voxels.
4. Partition each retained cube into six tetrahedra with a common diagonal. Each tetrahedron follows a different permutation of the three coordinate increments. Vertex order is chosen for positive orientation. The six reference determinants equal one, corresponding to physical volumes of h³/6 at pitch h. Adjacent cells share identical face diagonals.
5. Serialize the occupancy as low-bit-first, x-fastest hexadecimal bytes. Connectivity and nodal positions are uniquely defined by this mask, the grid anchor, dimensions and pitch. A fresh receiver regenerates the mask and compares all fields. The checker also requires that the signed material volume fit inside this outer bound.

The normal review verifies the compact construction using the reference template. The optional indexed export expands one occurrence. `createTetra().check({pos,cells})` accepts finite binary32 xyz nodes and unsigned 32-bit four-node integer connectivity. It checks exact positive determinants, internal face pairing, opposite orientation and equality to the oriented exterior face volume. A connectivity change rebuilds incidence. With unchanged connectivity only elements and exterior faces incident to changed nodes require fresh determinants. An optional second argument compares every result against a previous claim.

## Incremental behavior and limits

The surface check privately snapshots positions. Byte-identical parts reuse their entire prior results. Changed parts undergo complete surface and occupancy checks, including small displacements that leave coverage unchanged. Every active vertex byte is still read. Suppressed parts leave the active sum. A part reintroduced later needs a new check. Reuse counts refer to the new mesh. Removed cells are absent from that count. The indexed evaluator separately handles individual node changes within a mesh.

The caller resolves CAD joints, units and edits before checking. The method sums occurrences separately, including any inter-part overlaps. It requires meaningful solid orientation and nesting. Directed edge checks alone cannot exclude all self-intersections, coincident shells, disconnected vertex links or element collisions. The canonical per-part grid has conforming faces wherever cubes meet, but edges or corners may touch without a common face. This is an outer discretization. It does not conform to the airframe surface. It provides no displacement, stress, flow, manufacturing or flight approval. The assembly and grid budgets reject unsupported inputs instead of silently coarsening them.

## XR-AHE-1 result

The repaired 96-part model contains 520,842 triangles. At 8 mm, its 76,476 occupied cubes expand to 458,856 tetrahedra. Its summed closed-boundary volume is approximately 2,479,258.02 mm³. The coarse exterior envelopes sum to 39,155,712 mm³. This large difference illustrates why the second value cannot replace a material-volume calculation.

Raising P26 by 1 mm rechecks 19,038 triangles and the 12,102 tetrahedra of that occurrence, retaining the other 446,328. The new binary32 signed volume differs slightly from the original after translation because positions were re-rounded to binary32. The checker keeps that difference. A mass-only change reuses all geometric results.

The real XR test independently expands all 96 envelopes and checks their indexed tetrahedra. It also applies 96 one-part translation edits, checks each altered occurrence from scratch, restores every part, and compares one edited assembly against a separate complete reconstruction. The 96 edits required 456,096 tetrahedra across changed occurrences and reused 43,591,320 tetrahedra in untouched occurrences. These are deterministic counts. The logged durations are illustrative single runs.
