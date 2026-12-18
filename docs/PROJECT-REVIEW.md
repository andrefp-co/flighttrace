# Engineering checks

Open [Engineering checks](../hub.html#review) to inspect the current saved project or the example identified at the top of the report. The browser runs the existing solvers and rules in a local worker. It loads the required modules from this site. It does not send project data to an AI service.

## Read the report

Choose **Blocker** to isolate failed limits, invalid inputs and calculation errors. Open a row for its evidence and a link to the relevant editor. **Review** marks assumptions and unresolved differences. **Missing** includes optional disciplines with no model attached. **Result** means a calculation completed within the stated scope. No category establishes physical safety, cybersecurity, regulatory conformity or manufacturing readiness.

For example, the bundled Teton replay exceeds its electrical limits at 199 of 601 samples, beginning at 13.2 s. The peak is 2.2871 A against a 2.2 A limit. Adding a 5 W rated board on an ideal branch increases the peak to 2.5173 A and the count to 418. These are sampled simulations. They are not independent measurements or counts of separate failure events.

## Try a change

**Save copy** stores one proposed revision in this browser. Each proposal starts from the same snapshot. Open **Projects** to restore the revision and repeat the checks. The original working copy is backed up on restore. Use **Download findings** for a JSON summary with the project name, evidence, diagnostics and suggested parameter changes. Inspect it before sharing. Keep the project JSON separately for reproduction.

Supply comparisons explore conversion efficiency and pack resistance at fixed limits, load, monitor and replay. Up to three improving options appear for eligible runs of at most 5,000 samples. They describe hypothetical components. Validate ratings and availability independently. An attached mixer can also offer a recalculated heating or cooling duty. This assumes compatible single-phase streams with constant heat capacity and no reactions or phase change.

## How much extra load can the replay tolerate?

Each eligible design gets a separate trial with a constant 2 W accessory behind the converter. The search ranks candidates on the original replay. This second trial probes a different load on the same replay, so it cannot validate the design under independent operating conditions. Limits and original branch losses stay fixed. The calculation omits changes in temperature, starting current, interference and propulsion demand.

| Teton replay at 2.2 A and 22 V | Nominal exceptions | With 2 W added | First exception with 2 W added |
| --- | ---: | ---: | ---: |
| Original | 199 / 601 | 294 / 601 | 10.6 s |
| 98% efficiency and 40 mΩ | 0 / 601 | 106 / 601 | 15.6 s |
| 98% efficiency and 60 mΩ | 0 / 601 | 114 / 601 | 15.4 s |
| 98% efficiency and 80 mΩ | 0 / 601 | 123 / 601 | 15.2 s |

Every candidate cleared the nominal limits, yet all three failed the extra-load trial. For an eligible passing design with a single supply, the search doubles the added load until it finds a failure or reaches 64 W extra or 8,000 W total board load. It bisects the interval between the last passing and first failing trials to within 0.004 W. The screen rounds the interval outward. Numerical resolution says nothing about physical accuracy.

In the JSON, `bounded: true` means `headroomW` passed and `upperW` failed. With no observed failure, `headroomW` is only a tested lower bound. A failing nominal design or automatic pack transfer leaves the margin unknown. The trial skips runs over 5,000 samples, tripped branches and designs without room for 2 W under the board-load cap.

## Link a measured run

1. Choose **Compare measurements** under **Next measurement**. Use HTTPS or localhost in the same tab. The validation page receives the simulated converter input trace. Elapsed time starts at the first replay frame.
2. Load a recording with columns such as `time_s,current_a,bus_v`. Select two distinct channels measured at the same electrical node. Verify the units, alignment and maximum gap. At least two synchronized observation times must match the simulation without crossing a gap.
3. Choose the recording source. **Independent instrument** is your declaration. If available, enter the standard uncertainties for each signal and model. Confirm the channel mapping and select **Link to this revision**.
4. Return to Engineering checks. The linked result remains under **Review** even when the residuals are small. Replace the summary by linking another comparison, or choose **Unlink summary** to remove it.

For each timestamp common to both observations, the comparison subtracts simulated voltage times simulated current from measured voltage times measured current. Only the simulation is interpolated. The report gives bias, root mean square error, the largest absolute residual in watts and when it occurred. Check how close the nearest pair came to the first simulated limit violation. Agreement elsewhere cannot rule out a missed transient.

For independent measurements with both uncertainties supplied, each channel uses a band of twice the root sum of squared model and measurement standard uncertainties. This assumes uncorrelated errors. Shared and unconfirmed sources receive no such band. The product has no uncertainty interval. The two channels can share a bias, and the power residual cannot identify a failed component on its own.

The next measurement list uses simple effort tiers. It prioritizes inspecting the existing record for gaps, source dependence and uncertainty, then comparing a separate reference, then repeating the experiment. These are practical suggestions. No monetary cost, probability or expected information gain is estimated.

### Provenance and storage

The browser uses SHA-256 over the serialized project, simulated trace and original measurement file. The summary records these digests, the model identifier, source declaration, zero-based channel positions, alignment, uncertainties and residual statistics. A changed project, model or trace cannot reuse a mismatched summary. Restoring identical content may restore the association. These identifiers detect mismatches without authenticating an instrument or protecting against local tampering.

The simulated handoff stays in tab storage. The linked summary uses the active browser profile's storage and excludes filenames and raw observations. Keep the source recording separately. Review other exported files before sharing, as the standalone comparison export can include filenames.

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

Large reports stop after 25 seconds in the browser. Use the individual editors for detailed investigation. Run the regression checks with `node --test tests/review-board.test.cjs tests/review-evidence.test.cjs`.
