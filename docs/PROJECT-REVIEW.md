# Engineering checks

Open [Engineering checks](../hub.html#review) to inspect the current saved project or the example identified at the top of the report. The browser runs the existing solvers and rules in a local worker. It loads the required modules from this site. It does not send project data to an AI service.

## Read the report

Choose **Blocker** to isolate failed limits, invalid inputs and calculation errors. Open a row for its evidence and a link to the relevant editor. **Review** marks assumptions and unresolved differences. **Missing** includes optional disciplines with no model attached. **Result** means a calculation completed within the stated scope. No category establishes physical safety, cybersecurity, regulatory conformity or manufacturing readiness.

For example, the bundled Teton replay exceeds its electrical limits at 199 of 601 samples, beginning at 13.2 s. The peak is 2.2871 A against a 2.2 A limit. Adding a 5 W rated board on an ideal branch increases the peak to 2.5173 A and the count to 418. These are sampled simulations. They are not independent measurements or counts of separate failure events.

## Try a change

**Save copy** stores one proposed revision in this browser. Each proposal starts from the same snapshot. Open **Projects** to restore the revision and repeat the checks. The original working copy is backed up on restore. Use **Download findings** for a JSON summary with the project name, evidence, diagnostics and suggested parameter changes. Inspect it before sharing. Keep the project JSON separately for reproduction.

Supply comparisons explore conversion efficiency and pack resistance at fixed limits, load, monitor and replay. Up to three improving options appear for eligible runs of at most 5,000 samples. They describe hypothetical components. Validate ratings and availability independently. An attached mixer can also offer a recalculated heating or cooling duty. This assumes compatible single-phase streams with constant heat capacity and no reactions or phase change.

## Scope

| Check | Evidence and limits |
| --- | --- |
| PCB | Multilayer layout rules, unrouted connections and undecided pads. Documented open pins remain excluded. No fabrication sign-off. |
| Board power | Rated or interval-average load, feed losses, trips and placement changes. Clean pulse builds can estimate resistor and diode temperatures with the entered lumped thermal resistance. A layout by itself adds no demand. |
| CAD | Sum of part masses compared with recorded flight mass and a linked bench load. No structural or aerodynamic validation. |
| Supply and firmware | Replay of 2 to 20,000 ordered frames. Counts current, voltage and offline samples independently of the monitor and reports missed or additional flags. Branch trips are separate. |
| Software | Compiles the flight worksheet against replay channel names. No native builds, external data alignment or runtime arithmetic checks. |
| Bench | Transient solution. With a motor and saved limits, tests peak current, travel, speed and estimated resistor heating. Up to 5,000 steps, repeats at half the time step and checks a first-order zero-step estimate. |
| Process | Steady energy balance and target duty only. No chemical hazard assessment or equipment sizing. |

Large reports stop after 25 seconds in the browser. Use the individual editors for detailed investigation. Run the regression checks with `node --test tests/review-board.test.cjs`.
