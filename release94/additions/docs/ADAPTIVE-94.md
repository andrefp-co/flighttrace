# Adaptive resolution for one XR structural output

From the engineering folder, run `node tools/adaptive94.cjs 37000` with Node.js 24.
The optional number is a positive integer in millionths of a millimetre. The default
37,000 (0.037 mm) is a software demonstration target. No dimensional tolerance
for flight hardware follows from it.

The command loads the 96-part XR-AHE-1 Article 14 assembly after the standard
repairs (520,842 active triangles). It asks for the **mean downward movement of
the central loaded square on the original P82 retaining bar**. The pressure is
0.25 MPa over 2 × 2 mm, giving a total load of 1 N. Both bore walls are fixed.
The model uses linear isotropic 3D elasticity with Lamé parameters 1,200 and
800 MPa. These are prescribed assumptions. Material anisotropy, measured contact,
stress concentrations, clearance, structural qualification and flight safety
remain open. Flight and stress release remain on hold.

| Resolution | Span cells to the support | Lower (mm) | Upper (mm) | Midpoint (mm) | Guaranteed model radius (mm) |
|---|---:|---:|---:|---:|---:|
| Existing trial pair | — | 0.356384 | 0.469424 | 0.412904 | 0.056520 |
| 1 | 4 | 0.367720 | 0.466938 | 0.417329 | 0.049609 |
| 2 | 6 | 0.370101 | 0.451231 | 0.410666 | 0.040565 |
| 3 | 12 | 0.371515 | 0.444347 | 0.407931 | 0.036416 |

The interval width falls from 0.113040 to 0.072832 mm, a 35.57% reduction.
The midpoint minimizes worst-case absolute error over the rounded enclosure.
It is separate from the finest existing FEM estimate of 0.381661 mm, which
remains unchanged. The intervals bound an output of the mathematical model.
The physical part could behave differently.

## Operating rules

Start at the existing [P82 bound](CONTACT-92.md) and stop at the first
sufficient radius. For example, targets 57,000, 50,000, 41,000 and 37,000
select levels 0, 1, 2 and 3. A request below 36,416 gives a hold and a CLI
exit code of 2. The last interval is diagnostic in that case. Consumers must
require a pass before accepting an answer. Changed material, omitted or edited
P82 geometry, cancellation and a changed assembly during the review also put
the calculation on hold.

The solver adapts the resolution of admissible stress and displacement fields.
Its preselected cells concentrate at the support and contact boundaries.
It leaves the usual design and FEM outputs unchanged. It requires no new
mesh, external service or runtime package. The high-resolution check costs
extra work only if requested.

~~~js
const A = require('./adaptive94')
const options = { targetMillionths: 37000 }
const result = await A.review(parts, options)
if (result.status === 'pass') await A.certify(parts, result, options)
~~~

In a browser, load mesh-bound92.js first, then adaptive94.js. Use
`FTAdaptive94` in place of `A`. Both checks accept an abort signal and an
optional asynchronous `beforeLevel(level)` hook. A scheduler can wait or
throw to pause or stop before the next calculation. The verifier repeats
the interval checks with the receiving computer's own tolerance.

## Why the two endpoints bound the answer

Denote the weak elastic form by a, the pressure work by ℓ, the solution by
u and the stiffness tensor by C. On this unit-load example the work ℓ(u)
numerically equals the mean downward displacement in mm. For a continuous
piecewise polynomial trial displacement v vanishing at the fixed walls and a
symmetric equilibrated stress σ carrying the prescribed free-surface tractions,
Cauchy–Schwarz and virtual work give

$$
  ℓ(v)^2/a(v,v) \;\leq\; ℓ(u) \;\leq\; \int_Ω σ:C^{-1}σ.
$$

The existing geometry check pins the exact P82 surface, thickness and bore
envelope. Local coordinates are x measured from 115 mm, y measured from the
plate centre, and z measured from mid-thickness. Work on x,y ≥ 0 and reflect.
The common core extends to b = 31.399 mm. Its half-width is 3 mm and its
half-thickness is 0.75 mm.

### Displacement family

On the core use

$$
  v=(xzA,\ z[B+(x^2-3)C_1],\ E+(x^2-3)F+(z^2-3/16)G).
$$

The six functions are continuous cubics in y, zero at b, with B and C₁
zero at y = 0. Extend the core contribution by zero. Add four independent
continuous corrections on the two side strips from |x| = 1.101 to 3 mm and
|y| = 25 to 38 mm. Their vector is (zU, zV, W + (z²−3/16)T), linear by
cell in x and cubic by cell in y. They vanish on the inner strip edges.
The geometry guard checks that the strips miss both bores. Allowing the
material beside the bores to deform improves the earlier lower bound.

### Stress family

Let n equal 1/2 on [0,1] and zero elsewhere. Use M = p − y²/4 through
y = 1, then M = p + 1/4 − y/2. For each transverse knot e, choose P with
P″ = 1/(2e) on x < e minus 1/6 everywhere, P(3) = P′(3) = 0.
These choices give P′(0) = 0. Use a continuously differentiable cubic
H and continuous quadratic K in y per mode. Construct the planar moment

$$
  B_{xx}=\sum P(H''-2K'),\quad B_{xy}=\sum P'K,\quad
  B_{yy}=nM-\sum P''H.
$$

The two components of div B are Σ P′(H″−K′) and nM′ + Σ P″(K−H′).
Consequently div div B = nM″, which fixes the pressure independently of all
fitted coefficients. With t = (z + 0.75)/1.5 and g = t²(3−2t), take

$$
 σ_{ij}=g'' B_{ij},\quad σ_{iz}=-g'(\operatorname{div}B)_i,
 \quad σ_{zz}=g\,nM'' \qquad(i,j\in\{x,y\}).
$$

Each row has zero divergence. Normal tractions agree across x cuts by
continuity of P and P′, and across y cuts by continuity of H, H′ and K.
At y = 0, H′ and K vanish. At b, terminal values of H, H′ and K for
modes with e below 1 are paired with opposite values in the e = 1 mode.
Wider modes terminate at zero. Beyond b, H continues linearly and K remains
constant. This cancels stress outside x ≤ 1. Each retained segment
terminates inside the fixed bore using the same checked step envelope as
level 0. Integration includes some void in those rectangles. The energy
density is nonnegative so this still gives an upper bound.

### Numerical safeguards

The trial arrays store displacements in units of 10⁻¹¹ and stress
parameters in units of 10⁻⁶. Every endpoint uses integer arithmetic
and rational divisions, exact thickness moments and a seven-node closed
Newton–Cotes rule in each planar coordinate. The runtime checks all
moments up to degree six, the maximum separate polynomial degree on
each cell. Decimal endpoints round outward to integer millionths.
An improved pair must tighten both exact endpoints.

The optional developer tool `python3 tools/fit-adaptive94.py` uses NumPy
and SciPy to cross-check the stored fields through a separate floating
Gauss integration. Its discrepancies are diagnostic. The exact integer
enclosures do not depend on this check. Passing `--refit` replaces the
development coefficients in adaptive94.js and requires new regression
evidence. Run `node --test tests/adaptive94.test.cjs` to check the real
assembly, all stopping levels, earlier FEM diagnostics, forged output
rejection, changes during calculation and cancellation.
