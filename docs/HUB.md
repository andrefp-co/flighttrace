# FlightTrace workspace

[Open the workspace](https://andrefp-co.github.io/flighttrace/hub.html). In Studio, use **Project > Workspace and account** or select the SWORT emblem. A new browser shows the bundled Teton voltage study until it has a saved project.

## Start and sign in

On the start screen choose **Open studio**, **Take a course** or **Project overview**. Use **Sign in** to create a local profile. Use a unique passphrase. There is no email or recovery service for local profiles. Signing out ends the profile session in this tab. Guest work remains available in guest mode. Project snapshots, the active working copy, course progress, saved scenario and telemetry handoffs use separate keys. Preferences such as units and dock widths are shared.

A local profile is an organizer on a trusted device. Browser storage is readable to anyone with access to the browser profile. The passphrase verifier does not encrypt the projects. Clearing browser data can erase the profile. Export backups and avoid confidential files on shared devices. GitHub login on a configured server is independent. Signing in to a device profile cannot authorize cloud access.

## Follow an engineering decision

1. Ask **What is my bus margin?** The bundled example has 199 samples beyond a limit. The preview and assistant use the recorded bank history, the built-in monitor and the base accessories. Board loads, custom monitors and propulsion are outside this estimate. Confirm linked circuit results in Electrical.
2. Choose **Optimize a motorized slide**. The joint study ranks changes to the spring, resistor and controller while holding the payload fixed. Inspect passive return force and solver sensitivity before applying. See [the experiment](JOINT.md).
3. In Flight, use **Compare measurements**. Choose a measured signal, confirm units, align the clocks and inspect residuals and uncertainty. Try the [PX4 consistency check](https://andrefp-co.github.io/flighttrace/validate.html#px4) before importing your own data. It uses two related channels from one recording.
4. Save a named revision. Export JSON for a separate backup. The latest working copy and snapshots are local to this browser and origin. Browser data can be cleared or evicted.
5. Review the model in **CAD > Solids**. [Open Cascade](SOLIDS.md) exports analytic STEP. A part inserted into the assembly is a mesh. Retain the STEP for precise follow-up work.

The assistant recommends a built-in tool and reports calculations for supported prompts. It does not execute generated code. An optional on-device language model can classify ambiguous requests when already available. No project data is passed to the classifier. All changes require explicit actions in their respective editors.

Ask **What should I fix?** for the highest-priority finding from [Engineering checks](PROJECT-REVIEW.md). Ask **Safe to share?** to identify data categories to review before releasing a project. This local inventory does not scan for secrets. [Explore](EXPLORER.md) compares an incoming snapshot to a saved project. [Fabrication](QUOTES.md) prepares an inquiry without sending design files.

## Revision boundaries

The studio saves one active working copy. After a save to an existing project and 15 seconds of inactivity it records a checkpoint, retaining ten across this browser. Named copies and pre-restore backups are separate. Restore uses the normal project validator and preserves the previous copy. SWORT-1 includes flight and reference data, the serialized design, PCB, code, bench and attached process inputs. Open file handles, standalone validation imports, raw kernel sessions, remote editors and course progress are outside the project. Large assemblies may exceed browser storage limits. Keep exported files.

On a configured hosted instance, sign in through **Projects**. Upload a new project or append a revision to a chosen project. Restoring a cloud version makes a local copy. Upload that revision explicitly if you want it to become the new cloud head. The service checks the previous revision before accepting an update. See [Cloud deployment](CLOUD.md). The free open-source version has no local plan limit. Paid tiers are proposed pilots with no automatic billing.

## Process lab

The mixer assumes two compatible nonreacting liquids. Flow is in kg/s, temperature in degrees Celsius, heat capacity in kJ/(kg K), solute in weight percent and external heat in kW. With a common enthalpy reference, outlet temperature is the sum of inlet sensible heat rates and applied power divided by the sum of heat capacity rates. The required change in power is that heat capacity rate multiplied by the difference between target and current outlet temperature. Negative values indicate heat removal. The residual checks the arithmetic, and provides no evidence about material compatibility or model accuracy. **Save as project revision** creates a snapshot without overwriting the working copy.

## Learning and fabrication

[Academy](https://andrefp-co.github.io/flighttrace/learn.html) works without an account. The six tracks contain 18 exercises. Optional account sync merges solved lessons and keeps the higher retry count for each exercise. Project files are separate. [Offline mode](OFFLINE.md) covers the workspace, lessons and validation.

In the multilayer PCB editor, choose **Fabrication** for the handoff checklist. The KiCad archive contains design files. Check and plot the manufacturing outputs in KiCad. The supplier link opens an external quote form. No file, billing information or order goes to a supplier until you provide it yourself.
