# Electric cruise and weather sensitivity

This calculator estimates steady, straight, level flight at one true airspeed. Use it to compare design assumptions. A favorable result does not establish real-world range, flight safety, airworthiness or numerical certification. It runs locally in JavaScript without an optimizer package.

## Reproduce a case

Run `node --test tests/flight-power.test.cjs` from the repository root. The following synthetic example uses the same API in Node and the browser, where the global is `window.FlightPower`.

```js
const F = require('./flight-power.js')
const model = {
  massKg: 2, areaM2: 0.45, spanM: 1.8, clMax: 1.3, cd0: 0.04, oswald: 0.8,
  efficiency: 0.7, auxW: 8, availableW: 300, usableWh: 90,
  altitudeM: 0, deltaC: 0, headwindMps: 2, stallMargin: 1.3, maxSpeedMps: 30
}
const weather = { altitudeM: [0,1200], deltaC: [-10,20], headwindMps: [-2,8] }
console.log(F.analyze(model).range)
console.log(F.robust(model, weather).range)
console.log(F.at(model, 15, weather))
```

| Estimate | Nominal | Across these weather ranges |
|---|---:|---:|
| Airspeed for most distance | 10.59 m/s | 14.65 m/s |
| Energy per ground kilometre at that speed | 1.20 Wh/km | 2.78 Wh/km |
| Theoretical cruise distance on 90 Wh | 75.00 km | 32.37 km |
| Maximum cruise time at its own preferred speed | 161.34 min | 144.94 min |

The weather calculation picks a fixed airspeed for each objective using the least favorable performance across all combinations. Its distance estimate uses the strongest headwind. Each result assumes constant conditions for the cruise and entirely usable electrical energy. Reserve, climb and recovery would consume additional energy. Estimated aircraft energy is separate from the energy a computer uses for this calculation.

## Inputs and interpretation

- Supply total mass, reference wing area and span in SI. Use coefficients measured or justified for the applicable lift, configuration and Reynolds number. The polar assumes fixed zero-lift drag, maximum lift and span efficiency.
- Use combined cruise efficiency from electrical input to useful thrust power, constant auxiliary draw and total available continuous electrical watts including auxiliaries. Specify energy available for this cruise segment after deductions. Power and energy are separate limits.
- Enter pressure altitude as standard geopotential metres from 0 through 11,000. The temperature offset is relative to standard temperature at fixed pressure, from −60 to +60 °C. Positive wind opposes progress. All speeds are m/s.
- Stall margin multiplies stall speed. A value of 1.3 means 30% above computed stall speed. The analysis requires at least 0.1 m/s forward progress, applies the supplied maximum true airspeed and caps the calculation at Mach 0.30. These choices define the model domain. They prescribe no operating limits for an actual aircraft.
- Each optional weather pair must contain the nominal value. Omit any fixed weather parameter. A result with `ok: false` gives a reason. Do not reuse a previous result when inputs fail.
- In weather mode, pressure, temperature and single density remain nominal. The density pair covers the weather box. Stall and required lift use minimum density, power and drag use their maximum over the box, and ground speed uses maximum headwind. These component extremes can occur in different conditions. The 65 display points cover the computed feasible speed interval.
- This model omits gusts, crosswinds, trim and stability limits, propeller maps, static thrust, varying motor efficiency, battery sag and thermal derating. Check those effects separately. Aircraft size alone does not justify transferring these coefficients to other designs.

## Equations and optimization

Take the constants from the [U.S. Standard Atmosphere, 1976](https://ntrs.nasa.gov/citations/19770009539). With gravity `g = 9.80665`, specific gas constant `R = 8314.32/28.9644` and lapse magnitude `L = 0.0065`, the dry-air approximation at pressure altitude h is

```text
T₀ = 288.15 − Lh
p  = 101325 (T₀ / 288.15)^(g / (R L))
ρ  = p / (R (T₀ + ΔT))
```

Density decreases with increasing temperature offset. Its logarithmic derivative with respect to h is −g/(R T₀) + L/(T₀ + ΔT), which is negative over the supported domain. The lowest density occurs high and hot, the highest low and cold. The lowest speed of sound occurs high and cold.

Apply the [NASA Glenn drag equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/) and [induced drag coefficient](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/induced-drag-coefficient/). For weight W, area S, span b, span efficiency e, true airspeed v, wind w, overall propulsion efficiency η and auxiliary power P₀,

```text
CL  = 2 W / (ρ S v²)
CD  = CD₀ + CL² / (π e b² / S)
D   = ρ v² S CD / 2
P   = P₀ + D v / η = P₀ + a ρ v³ + c / (ρ v)
a   = S CD₀ / (2 η)
c   = 2 W² / (π e b² η)
E   = P / (3.6 (v − w))   in Wh/km
```

For fixed speed, power is convex in positive density. The maximum over the weather box is therefore the larger of the two endpoint values. The maximum headwind independently maximizes energy per kilometre. No sampling of intermediate weather is needed for this model.

Each power curve is strictly convex in speed. The maximum of the two is convex. Its active branch switches from low to high density at `v× = (c / (a ρlow ρhigh))^(1/4)`. The two individual minima are at `(c / (3 a ρ²))^(1/4)`. The median of those two speeds and v× minimizes the larger power. Clamp that speed to the stall, forward-progress and speed constraints. If even that point requires too much power, the interval is infeasible. Otherwise inward bisections locate any active lower and upper power boundaries.

The derivative of energy per distance has the sign of `(v − w) P′(v) − P(v)`. That expression increases on each branch since its derivative is `(v − w) P″(v) > 0`. It jumps upward at the branch switch. The energy minimum is at a boundary, a stationary point or the switch. Bisection using the right derivative handles all three. This avoids exhaustive speed searches. Floating-point arithmetic and at most 64 steps per bisection make the implementation approximate. The analytical argument holds within the stated equations. Treat marginal results as unresolved in real-world use.
