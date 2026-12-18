# Move coach

Click **Coach** in the bottom bar, **Assistant → Review my moves**, or **Coach** in the multilayer editor. Pick any recent result. The table compares the result with the previous observation from that workspace. When at least two earlier results are available in CAD, Electrical or PCB, choose a different comparison from the menu. This leaves the project and original history unchanged.

![Electrical comparison](images/coach57.png)

## Try the electrical example

Use the [bus example](https://andrefp-co.github.io/flighttrace/?v=60#bus-study) in a spare project. Loading the example replaces the active trajectory. With the example replay, 2.2 A limit and default monitor, note the original flags. Change the simulated computer demand to 3 W. Compare the peak current and number of flagged samples. Reducing assumed demand only helps if the physical load really draws less power. Raising the current limit instead changes the test and earns **Review**.

## Best move and replay

Open [Best move](BEST-MOVE.md) to compare candidates. **Practice** starts with an exercise related to a recent issue when possible. Use **Replay** or drag the history slider to review observations in order. This does not restore project states. **Export review** writes a local JSON file containing the observations and the current comparison if one is visible. Review the contents before sharing, since it can include controller text or diagnostic messages.

## Reading a result

**Blunder** marks a newly failed check such as the loss of a closed sketch, an execution failure, a missing mass, a new PCB rule violation or crossing a monitored supply limit. **Improved** means a tracked exception cleared or the measured penalty decreased. **Setback** means it increased. **Trade-off** means some checks improved and others regressed. **Review** calls attention to an exception or changed assumptions. **Recorded** gives a baseline or a result without a directional judgment.

| Workspace | What gets checked |
| --- | --- |
| Sketch | Browser preview errors, edge closure and approximate volume. Successful rebuilds after a preview error are recognized. |
| CAD | Positive part masses and kilograms over your optional mass target. Changing the part count or target starts a fresh comparison. |
| Schematic and multilayer PCB | Committed shared board rule violations, unrouted links and unresolved pins. Intentional opens appear separately. Changed net assignments require review. |
| Electrical and firmware | Offline and disconnected frames, peak current excess, voltage shortfall and monitor flags. A new replay starts a fresh comparison. Changed thresholds or monitor code require review. |
| Code and Bench | Reported errors and recovery on subsequent runs. A successful run can still give an incorrect answer. |
| Flight | Sampled terrain clearance, peak lift exceedances and absolute load on a paused simulation or example. No grade for comparing unlike trajectories. |

Nearby edits are grouped for 420 ms. Identical observations are skipped. The last 40 observations and the mass target live in memory. Reset review, reload or restore a project to clear the session. History stores observations, not reversible project snapshots. Use normal undo or project revisions to restore work.

The checks run locally. **Explain with local AI** uses an already available browser language model on request. It receives the selected review text and cannot edit the project or assign grades. Without a compatible model the table and suggestions still work. Verify explanations against the measurements. The coach does not validate hardware or certify a design.
