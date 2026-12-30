# P82 · A continuum interval for one distributed-load output

**Predicted mean downward displacement over a central pad lies between 0.356384 and 0.469424 mm** for the specified static, three-dimensional elastic model. This result is conditional on that model. The physical bar, contact pressure, installed supports, peak stress and flight remain unverified. Keep structural and flight release on hold.

The quantity changes from 91. The earlier three point forces and peak nodal displacement are useful for mesh experiments. A point force is singular in the three-dimensional continuum energy space. This calculation instead assigns a uniform, downward 0.25 MPa pressure over the central 2 × 2 mm square on the upper face. The total load is 1 N. Its work on a displacement field is 1 N times the mean downward displacement on that square. A pressure pad is a modeling choice, not a measured contact footprint. The two outputs should never be subtracted as if they measured the same thing.

## What is known

| Evidence | Result | Interpretation |
| --- | ---: | --- |
| Two admissible fields with exact rational integrals | [0.356384, 0.469424] mm | Outward-rounded enclosure of the chosen continuum output |
| Finest tested patch calculation | 0.381661 mm | Rounded floating-point FEM estimate |
| Consecutive FE estimates | 0.033180% change | Empirical mesh sensitivity on these two meshes |
| Independently integrated force residual | 3.99 × 10⁻¹² N | Equilibrium check of the finest finite system |
| Maximum absolute discrepancy of the displayed FE estimate from the model output | 0.087763 mm | Conservative total numerical error bound from the exact interval, including rounding |

The force residual alone cannot bound a displacement without a stability estimate. A small successive mesh change also cannot establish the true error. Here the interval is computed separately from both finite element solves and their mesh sizes. For an estimate q in millionths of a millimetre, `errorMillionths(q)` rounds the larger distance to the two exact endpoints upward. This covers all numerical discrepancy for that rounded estimate. It does not decompose algebraic and continuum discretization errors or cover model-form error.

## Assumptions and geometry

The original 96-part XR-AHE-1 Article 14 assembly supplies P82, the retaining bar. Its pinned binary32 triangle array has SHA-256 `ca771caafb8a27632517e5969954aa174bcc100c777992da57634bbcd6187616`. The checker rejects changes to that array, omission and unsupported materials. It assumes a standalone 6 × 76 × 1.5 mm extrusion, two through-bores with 72 straight segments each, fixed displacement on both bore walls, zero body forces and otherwise free surfaces except the pad. The constant isotropic Lamé parameters are 1,200 and 800 MPa in the small-strain model. The calculation excludes gravity, fastener compliance, preload, print anisotropy, plasticity, vibration and coupling to the assembly.

All coordinates below are in millimetres centered on the bar. Write h = 0.75 and b = 31.399. The exact vertex tests establish no bore inside |y| ≤ b. At each end the convex bore contains the line |x| ≤ 1 at |y| = 32.1. It also contains the step-shaped excluded regions used in integration. The code sorts vertices by angle, then verifies the orientation and supporting half-space inequalities with integers on the binary32 coordinate grid. The original surface pin fixes connectivity.

## Why the interval works

Let C be the positive definite elasticity tensor, ε the symmetric gradient, ℓ the applied load functional and u the continuum solution. Write a(v,w) = ∫ ε(v) : C ε(w). The weak equation gives a(u,v) = ℓ(v) for any admissible displacement v vanishing at the bore walls. Let σ be any symmetric, equilibrated stress with the prescribed exterior tractions away from the fixed walls. Integration by parts gives ∫ σ : ε(v) = ℓ(v). Two applications of Cauchy–Schwarz then yield

$$
\frac{\ell(v)^2}{a(v,v)} \leq \ell(u) = a(u,u) \leq \int_\Omega \sigma : C^{-1}\sigma.
$$

The work in N·mm divided by 1 N gives the desired mean displacement in mm. No convergence rate, saturation assumption or estimate of the smallest eigenvalue enters these inequalities.

### Kinematic field for the lower endpoint

Use the quarter with x,y ≥ 0 and reflect as a polar vector. Let s(t) = min(1, (b−y)/(b−t)) for 0 ≤ y ≤ b. Put B = b/4 + 1/(12b), A = B−1/4, D = B b²/2 − b(b² + 1)/12. Define w by

$$
w(y)=\begin{cases}
 D+1/48-Ay^2/2+y^4/48, &0\le y\le1,\\
 D-By^2/2+(y^3+y)/12,&1\le y\le b.
\end{cases}
$$

With α = 0.27 s(27.8) and β = (3/7)(s(31.2)−α), take

$$
v = \left(-\alpha x z w'',\ z w',\ -w + \tfrac12[\alpha(x^2-3)-\beta(z^2-3/16)]w''\right).
$$

Set v to zero beyond b. Values match across each interface and vanish at b. The scale is immaterial in the lower quotient. The checker integrates λ tr(ε)² + 2μ ε:ε by exact polynomial antiderivatives. All admissibility checks concern the trial field, independent of the finite elements.

### Equilibrated stress for the upper endpoint

Reflect the symmetric tensor into the other three quarters. Let n = 1/2 on 0 ≤ x ≤ 1 and zero on 1 < x ≤ 3. Choose p(x) = x/3 in the inner interval and (3−x)/6 outside. Thus p is continuous and p′ = n−1/6. The bending function M = 8.3−y²/4 through y = 1 continues as 8.55−y/2. Let d = 28.8, r = (b−y)/(b−d). Use H = M to d, H = 0 at and beyond b, and between them set

$$
H = r^2\left[M(d)(3-2r) -(b-d)(1-r)/2 -22.5(1-r)^2\right].
$$

This gives continuous H and H′. For t = (z+h)/(2h), set G(z) = t²(3−2t). Define in-plane matrix T and stress components by

$$
T=\begin{pmatrix}0 & p H'/2 \\ p H'/2 & n M-p' H\end{pmatrix},\qquad
\sigma_{ab}=G''T_{ab},\quad
\sigma_{az}=-G'(\operatorname{div}T)_a,\quad
\sigma_{zz}=G\operatorname{div}\operatorname{div}T,
$$

where a,b here index x and y. These formulas give zero divergence. Since div div T = n M″, the top pressure is exactly −1/4 over the pad and zero elsewhere. Side and bottom tractions vanish. The program checks the divergence, exterior tractions, reflection conditions and matching traction vectors across all internal polynomial interfaces. Beyond |y| = b, stress is confined to |x| ≤ 1, so its cutoff at |y| = 32.1 is inside each fixed bore. The bore wall supplies arbitrary support reactions.

For a nonnegative complementary density (σ:σ − (3/13) tr(σ)²)/1600, integrating over an enclosing domain gives a conservative upper bound. From a rectangular envelope subtract only through-thickness regions proved to lie inside the bore. For consecutive |x| strips ending at 0.25, 0.50, 0.75, 0.90 and 1.00 mm, the excluded |y| intervals start at 31.44, 31.54, 31.72, 31.90 and 32.10 mm respectively and end at 32.10 mm. Convexity and the corner inequalities certify these exclusions.

## Reproduce on the local build

The first command needs native Node.js 24. It checks the pinned actual bar, constructs and integrates the fields with BigInt rational arithmetic, and emits exact fractions. The integer millionths or fraction strings define the interval for further arithmetic. The decimal numbers are for display. The second command uses Python 3 with SymPy to independently derive and integrate the same trial fields. The third needs NumPy and SciPy to run a separate, heavier patch-load study.

~~~sh
node tools/contact92.cjs
node tools/contact92.cjs | python3 -B tools/contact-symbolic92.py
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/contact92.py
node --test tests/contact92.test.cjs
~~~

[Diagnostic data](contact92.json) contains five half-domain quadratic wedge computations and a separate full-domain check. The FEM tool takes the profile from the earlier fixture, replaces its concentrated load vector with pressure over the clipped top faces and checks all six quadratic loading moments. A separate polynomial basis and quadrature reconstruct internal force and support reaction without reading the assembled matrix. The symbolic checker re-evaluates mathematical expressions independently of the JavaScript polynomial routines. It shares assumptions with them. This is a reproducible implementation with executable checks, not a machine-checked proof or independent hardware validation.

The complementary-energy principle is established. See [Prager and Synge, 1947](https://doi.org/10.1090/qam/25902) and [Lederer and Stenberg, 2023](https://doi.org/10.1090/mcom/3784) for related admissible-field error analysis in elasticity. The contribution here is an explicit, geometry-checked pair of test fields and a portable exact-integration implementation for a narrow XR question. No mathematical novelty is claimed.
