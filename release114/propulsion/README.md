# XR twin mission study, revision 114.6

Flight release stays **HOLD**. The comparison solves the selected scenario locally with the XR113 dynamics kernel and a proposed twin installation. It leaves the archived aircraft and scenario rows intact. These runs use simulated propellers, a prescribed battery thermal link and a proposed reduction in drag. They do not qualify an installation.

## Reproduce a comparison

From the repository root run `node release114/tests/thermal116.cjs PATH_TO_ASSEMBLED_SITE`. The assembled module retains the compatibility path `xr/r23/twin115.js`. It exports a synchronous function in Node and receives the equivalent object in a browser worker.

```js
const simulatePair = require('./xr/r23/twin115.js')
const key = [5816, 21, 55, 80, 86.8, 0.75, 125, 200, 2]
const proposal = simulatePair(key, 60)
const referenceDrag = simulatePair(key, 60, true)
```

Use the first nine numeric fields of the chosen `c113/paired114.csv` row in their published order. They are the case ID, speed in m/s, ambient °C, pack resistance in mΩ, payload output in W, installed thrust factor, ballast in g, station in mm and climb angle in degrees. The browser message object accepts `{key, humidityPct, noDragCredit}`. Humidity defaults to zero for the short study. Values of 30 and 60 select the hot study for 55°C and 86.8 W only. The optional boolean defaults to false. Setting it to true removes only the fairing credit. The numeric `gate` reports the simulated mission outcome. The separate `study.gate` remains HOLD even when the mission passes. The independent five-minute constant-climb check runs in the engineering analysis, outside the browser worker.

## Installation and control assumptions

- Replace the fan with two 11 × 10E tractor propellers. The motors are 218 g each at X 580, Y ±660, Z 40 mm. Each assembly has a 92 g allowance for the propeller, adapter and mount. Changing the former 30 g duct closure to a 10 g closeout and two 10 g drag-brake assemblies keeps the net addition at 594 g, including a second ESC and routing plus an 18 g cold-start heater allowance. The mass and actuator estimates require a weighed build.
- The projected lattice uses a −185 mm sweep parameter, a 4° twist parameter and 7° dihedral. The revised 126 mm fins each have 0.01157625 m² of projected area and retain a 42 g mass allocation. The solver retains the baseline wing mass distribution and a balancing electronics proxy. It updates the fin centroids. The underlying inertia and actual mass distribution need physical reconciliation.
- The gear and installation drag-area allowance is 0.0037 + 0.0030 m². The proposal subtracts 0.0025 m², leaving 0.0042 m². The inlet allowance of 0.0009024 m² is additional in both cases. Credit requires an installed drag measurement. Two symmetric drag plates add a modeled total of 0.004 m² at X 685, Y ±75, Z 30 mm. A 0.9 s smooth ramp begins at approach preparation after the level segment. Both trim and transient pitch include the resulting drag moment. The model assumes synchronous deployment. Hinge load, actuation, interference and asymmetric failures require tests.
- Pitch targets use climb and level feedback, with respective ceilings of 13.54° and 13.69° above flight path angle, each capped at 18° pitch. The 14° angle-of-attack trip remains. Approach uses 14.05 m/s with the existing density correction and a 1.30 m flare trigger. Controller development used this grid. No case ID changes the control law.

## Power and thermal assumptions

The [APC 11 × 10E computational file](https://www.apcprop.com/files/PER3_11x10E.dat) has SHA-256 `0b66b4f8a1bcb92894fa0a6aea22264b03fb9dd73e8d6676bad4d07e6d4fb69b`. The derived paired thrust and shaft power points in `curve.json` use SI units and 1.225 kg/m³ reference density. Interpolation in advance ratio and shaft speed feeds a 0.25 m/s by 0.1 N map. The power lookup rounds thrust demand upward. The study applies the installed factor to delivered thrust and limits speed to 13,000 rpm. The [AT3520 KV550](https://store.tmotor.com/product/at3520-long-shaft-fixed-wing-motor.html) electrical model assumes 1.1 A idle, 31 mΩ winding resistance at 20°C, a fixed 85°C winding temperature, 95% ESC efficiency and 97% voltage utilization. The 25 N and 140 m/s command references do not override map limits. A fixed winding temperature cannot establish motor or ESC thermal safety.

The 6S, 79.92 Wh pack retains a 20% reserve, a total limit of 45 A, a 17.76 V floor and temperature derating. The twin additionally guards at 43 A and 17.98 V. The model assumes a cell-to-wall thermal conductance of 14 W/K, previously 3 W/K, equivalent to about 0.0714 K/W. The wall-to-air conductance reaches 2.13 W/K. The evaporative model permits 18 g water, 0.072 g/s maximum feed and 0.72 transfer effectiveness. Contact resistance, local hot spots, leakage, water depletion over repeated missions and motor heating remain unverified. This is a pack study separate from the LiDAR enclosure.

Short missions start at the lower of ambient and 35°C. Below 23°C a 110 W ground heater operates alongside the payload until the target is met or 240 s elapse. The 0.1 s model assumes 78% coupling, charges the energy against the same pack and carries the thermal state into launch. The hot mission starts at 55°C with no precooling or preheating. Humidity affects air density and evaporation.

## Gates and interpretation

A short pass requires uninterrupted power, a completed roll, positive stopping distance under 120 m from the descending 10 m crossing, positive sink no more than 0.35 m/s, no more than 3 g, at least 3° elevon reserve and pack temperature below 60°C. The hot mission additionally requires a 300 s level segment above 10 m, with at least 285 s simultaneously within 0.5 m of 12 m and 0.5 m/s of the requested speed. The middle of this segment uses 20 ms steps between 10 and 298 seconds. Other phases use 2.5 ms.

The proposal met the joint hot mission criteria in 486 of 486 cases at each humidity, recovering 38 earlier holds at 30% RH and 91 at 60% RH. The smallest observed angle-of-attack margin was only about 0.052°. The separate constant-climb power test completed five minutes in 464 and 465 cases respectively. Forty-three runs exhausted available drive authority sooner. That power test imposes climb demand throughout and omits flight dynamics. A level mission pass does not close that limit or establish indefinite endurance.
