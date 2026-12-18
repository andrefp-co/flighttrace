# Best move

[Try the electrical study](https://andrefp-co.github.io/flighttrace/?v=59&coach=best#electrical) or open Coach from the bottom bar and choose Best move. The app uses your current project. It evaluates the baseline and a finite list of alternatives locally. Up to three eligible improvements are shown. The results describe performance in these models only.

![Electrical comparison](images/best58.png)

## How to read the studies

- **Electrical supply** compares peak input current over a fixed recording. Conversion efficiency increases by 0, 2, 4 or 6 percentage points, capped at 99% without reducing a higher starting value. Pack resistance stays fixed or drops by 25% or 50%. Load, battery capacity, monitor and thresholds stay fixed. Reject offline frames, disconnected loads and regressions in minimum voltage, source energy or exception counts. These are hypothetical component specifications. A rated converter or pack may be unavailable at the proposed values.
- **Bench controller** uses the Motorized slide example. Six position gains and four damping gains run with the original netlist, mass and review limits. Current, travel, speed and heating must pass at the nominal step, half step and first-order extrapolation. Rank by source energy at the finer step. Controller text changes only in the simulated Bench. Review the resulting motion and any loss of travel before accepting an energy improvement.
- **Level cruise** runs the applied form geometry and draft conditions for 30 seconds per feasible speed. Trials span 25 to 95 m/s in 2 m/s steps. Compare thrust work divided by distance through the air. Exclude unstable trim, more than 0.1 m of altitude drift or candidate speeds below 1.3 times modeled stall speed. This comparison omits terrain, climb, endurance, structural integrity and the power cost of auxiliary systems. Apply sets the Flight speed draft. Launch a new run separately to preserve control over the recorded trajectory.
- **CAD material** requires a selected closed solid with a solid density assigned. Volume stays constant. Compare part and assembly mass and update the linked Bench mass if enabled. A mass ranking does not evaluate structural strength, fatigue, heat, cost, manufacturing or suitability.
- **PCB impedance** requires an open outer-layer plan. Compare analytical impedance at the solved width and neighboring widths up to 0.02 mm away. Apply changes the planner input, leaving copper untouched. Commit a route in the planner to retain the trace study. Check against the field solver and board supplier.

## Reversibility and performance

Apply and Undo compare the current study inputs with the expected state before writing. Unrelated changes are preserved. The undo stack keeps 12 coach actions in memory. Restore the same selection and inputs if an action is blocked. Reload, project restore or Reset review clears that stack. Review history is separate and holds up to 40 observations. Save a project revision for durable recovery.

Electrical, Bench and cruise studies run in a dedicated worker. Close the review to cancel a study. Long studies time out after 25 seconds. No browser model, external service or paid API is needed. The optional AI explanation has no write access.

## Engineering checks and remaining gaps

The flight integrator now samples actuator motion at mid-step above the low-speed branch. A custom density function feeds both trim and applied forces. Tests include force balance, steady turns, wind translation, low-speed reversal, energy per air distance, mesh closure, controller convergence and unchanged electrical thresholds. These are software consistency tests. External flight or laboratory validation is still needed. No general search over arbitrary CAD, source code, PCB topology or linked requirements is performed.

GPU terrain resolution tracks the motion quality setting. The controller waits for sustained frame cost changes before reallocating buffers. Stationary views and high-density CAD canvases have higher pixel budgets. Actual frame rate depends on hardware and scene size.

The desktop server restricts host, origin, browser fetch context and response permissions. The separate local Node API rejects browser fetch metadata, limits request size and applies timeouts. Neither component provides remote authenticated hosting. Keep loopback services local. A separate penetration test, binary signing and native Windows validation remain outstanding.
