# Offline lift-demand checks

Open **Workspace → Verify → Continuum** to check an example or enter SI values. Save the evidence, change one input and check the file again. It should be held. Reset the inputs to match the original and repeat. Files are unsigned. Only share approved data.

This dependency-free module computes a required lift coefficient for a fixed reference area. It does not predict achievable lift, stall, trim or structural margins. Values below the specified threshold can still be physically infeasible. The example uses synthetic inputs.

~~~js
const F = require('./continuum-fleet.js')
const aircraft = F.fromDesign({massKg: 1, areaM2: 1, spanM: 2, speedMps: 10})
const spec = {addedPct: 10, density: 1, limit: 0.25, loadFactor: 1.1}
const packet = F.run(aircraft, spec)
console.log(packet.result)
console.log(F.verify(aircraft, spec, packet))
~~~

Browser scripts expose ContinuumFleet and ContinuumLiftPath. For a flight-model object, fromDesign also recognizes mass in kg, area in m², span in m and speed in m/s as input names. Only the selected scalars enter this calculation. Use the local expected design and criteria when checking an externally supplied record. The reviewer does not authenticate the source model.

Run the public tests with Node.

~~~sh
node --test tests/continuum-fleet.test.cjs tests/lift-path.test.cjs
~~~

## Independent input ranges

Demand is 2mgn / (ρSV²), with g = 9.80665 m/s². Mass m varies between nominal and nominal multiplied by (1 + addedPct / 100). Load factor n ranges from one to loadFactor, density ρ from density to 1.225 kg/m³, and true airspeed V is at least speedMps. S is constant reference area. Mass and load increase demand. Density and speed decrease demand. The maximum over the box occurs at one corner. The returned speed bracket contains the speed needed at the worst load and density for the supplied limit. This is an algebraic screening condition, unsuitable for operational flight decisions.

Treat inputs as the exact decimal strings serialized by JavaScript. Integer arithmetic produces bounds, with spare decimal ticks for presentation. The verifier cross-multiplies in force units at both bracket endpoints and checks a maximum width of 4 × 10⁻⁸. It independently checks the threshold direction without using a square root. A pass means the numerical claim checks out. Inspect result.decision for the requirement itself. No bound on the accuracy of the input scalars is implied.

## Correlated changes

The optional second script classifies a simultaneous linear transition over t from zero to one. Each pair contains endpoint values. The synthetic stress case deliberately couples decreasing mass with increasing load. The two endpoints meet the chosen requirement while an interval in between exceeds it.

~~~js
const T = require('./lift-path.js')
const s = {
  limit: 0.20201699,
  density: [1, 1],
  speedMps: [10, 10],
  massRatio: [1, 0.64],
  loadFactor: [1, 1.6]
}
const claim = T.classify(aircraft, s)
console.log(claim.regions)
console.log(T.verify(aircraft, s, claim))
~~~

With affine factors and positive density, speed and area, the threshold inequality has the sign of the cubic 2gmn − limit × SρV². Its Bernstein coefficients are sums over the endpoint products containing exactly k second endpoints, divided by the binomial coefficient for k. A common positive integer scale removes all denominators. Nonpositive coefficients prove the entire segment is within the limit. Positive coefficients prove strict exceedance. De Casteljau bisection handles mixed signs, retaining unresolved transition brackets. The verifier reconstructs controls on each reported interval from endpoint values and derivatives. It checks complete domain coverage, subdividing if a merged interval requires it. The producer and reviewer share the initial coefficient assembly. A hold requires further investigation. An unresolved segment conveys no sign guarantee.

This is an implementation of established polynomial bounds and engineering mechanics. It does not claim mathematical priority.
