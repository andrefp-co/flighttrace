# Coupled slide optimization

[Open the study](https://andrefp-co.github.io/flighttrace/?coach=best&study=joint#bench) or select **Bench → Motorized slide**, then **Move coach → Best move → Coupled slide → Simulate options**. A saved custom Bench circuit stays untouched when you follow the link. The study rejects incompatible circuits. Save your work before loading a preset.

The study searches one electromechanical design family. It simulates how a spring, series resistance and proportional-derivative controller interact under the same payload, source, damping, evaluation time, run length and Design Review requirements. It runs locally in a worker. Only **Apply** changes the Bench. A single **Undo** restores all three fields while this session remains open. Both operations check the current inputs and limits against the studied state first.

## Reading a result

On the stock 1.2 kg slide, the default search covers 96 settings including the baseline. Of 95 alternatives, 32 qualify. The highest-ranked design uses a 6 N/m spring, 2.15 Ω resistor and gains 28 and 3.5.

| Measure | Baseline | Highest ranked |
| --- | ---: | ---: |
| Positive source energy over 1.5 s, 3,000 steps | 1.9894 J | 1.9329 J |
| Upper peak current estimate | 5.4124 A | 5.0840 A |
| Lower displacement estimate at 100 ms | 74.224 mm | 74.292 mm |
| Lower velocity estimate at 100 ms | 0.71372 m/s | 0.73353 m/s |
| Upper adiabatic resistor temperature rise | 0.06847 K | 0.06690 K |
| Calculated static position error | 1.549 mm | 0.860 mm |
| Passive spring force at 180 mm | 1.80 N | 1.08 N |

**Check the tradeoff.** Part of the energy reduction comes from storing less energy in a softer spring. If the mechanism needs a minimum passive return force, reject options below that requirement. The study does not model powered-off return, collision, fatigue, stiction, actuator thermal limits or available part tolerances.

Expand **Energy vs current** to inspect eligible designs and rejection counts. The lower left of the plot favors both objectives. Select **Export review** before applying to retain the input, limits, settings, metrics or reason for rejection of every alternative, and the three leading proposals. A changed setting invalidates an earlier comparison. Re-run the study after any edits.

## Method

The circuit uses the existing modified nodal solver with a 12 V controlled drive, 3 mH inductor and 8 N/A motor constant. Command equals Kp times position error minus Kd times velocity, clamped to the interval from −1 to 1. The target remains 0.18 m. The electrical drive and controller are idealized. Energy integrates only positive source power, without crediting regeneration. Temperature rise divides integrated resistor loss by the selected heat capacity.

The grid combines 6, 8 and 10 N/m springs with 2, 2.05, 2.1 and 2.15 Ω resistors. The gain pairs are (20, 2.4), (22, 2.7), (24, 3), (24, 2.96), (24, 2.94), (26, 3.25), (28, 3.5) and (32, 4). The search skips settings identical to the current design. A baseline outside this grid can yield 96 alternatives.

1. Require 10 to 5,000 nominal steps and a time step of at most 1 ms. Simulate each setting at nominal and twice the nominal step count. Estimate a zero-step limit using twice the refined value minus the nominal value. A first-order estimate can miss fast switching and inter-sample peaks.
2. Require all three evaluations to satisfy the same peak current, travel, speed and temperature constraints. At each matching resolution, reject a reduction in checkpoint travel or velocity and any increase in peak current or resistor heating. Require less positive source energy in all three evaluations.
3. Solve the static force balance at zero velocity including drive saturation. Reject increased steady-state error. This calculation does not establish settling time, stability or absence of overshoot.
4. Eliminate candidates dominated by another eligible point with equal or lower current and energy and a strict advantage on at least one. Rank the rest by the arithmetic mean of two ratios to baseline, refined source energy and the largest of the three peak current estimates. Return up to three choices. A failed baseline can produce no winner.

Upper and lower estimates are extrema over the two step counts and the extrapolation. They are numerical comparisons, without a statistical confidence level or hardware validation. A separate regression checks all three stock results at 9,000 steps with the same solver. Run `node --test tests/joint.test.cjs`.
