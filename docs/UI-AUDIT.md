# FlightTrace 60 interface review

## What changed

| Where a user could lose the thread | Change | How to check it |
| --- | --- | --- |
| Entry exposed a dashboard before the first decision. | Two primary paths share a working orthographic aircraft view. Use ISO, top, side, drag, arrow keys or wireframe. The annotations use data from the Fleet example. | Enter through the GitHub Pages directory, choose a course and return. Test with reduced motion. |
| The user menu could disappear without a cloud host. | Sign in stays visible. The dialog explains local storage, preserves guest projects and shows GitHub sign-in only on a configured host. | Create a device profile, make a change, sign out, try an incorrect passphrase, then sign in again in the same browser. |
| The overview and Studio could start with different examples. | Hub links identify the Teton study. Project restore takes precedence. A separate revision retains its own contents. | Open the example in Studio from the hub. Check the name and 601 samples. Change a parameter, save and return. |
| Several tools resembled different applications. | Shared brand, project context and section navigation for courses, validation, logs and research. Studio uses grouped commands, a narrow desktop rail and a phone workflow drawer. | Open a schematic, link the PCB to CAD and check that a failed save offers export before leaving. |
| A component name alone made pin order hard to verify. | The parts inspector renders the actual pads used by placement and links a signal filter to the selected pad on the footprint. | Open PCB layout and Parts. Select STM32F405RGTx. Inspect the footprint, filter VDD, select 64 and place the part. Confirm orientation and signal names in the datasheet. |
| A single score could hide missing inputs. | A local worker separates failed limits from missing evidence and unverified disciplines. Proposed changes are separate revisions. | Ask “What should I fix?” in Overview. Inspect the first failed check, open all findings and compare a proposed revision with the original. |
| An export button could look like a manufacturing order. | A quote brief has an exact preview and separate consent. Static hosting offers a draft or download. | Inspect dimensions, placement count and finish. Verify the brief excludes the board, project, firmware and payment data. |
| Moving between live motion and replay could lose the operating point. | A recorded timeline supports paused inspection, independent camera changes, replay speed and capture. | Fly, pause, scrub backwards, change camera and return to the live state. |

## Design evidence

- [Romero et al., 2026](https://arxiv.org/abs/2605.15124) compared human and generated prototypes in a blinded survey with 92 participants. Their preprint describes recurring design patterns and perceived originality. Here, the visual focus is an interactive engineering object with working controls. No cosmetic treatment proves authorship.
- [Tuch et al., 2012](https://www.sciencedirect.com/science/article/pii/S1071581912001127) studied visual complexity and familiarity in initial judgments. The start screen reduces competing actions and keeps familiar placement for the account and product identity.
- [Nielsen Norman Group on progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) informed the workflow drawer, expandable findings and detailed component inspector.
- [USWDS design principles](https://designsystem.digital.gov/design-principles/) and [NASA crew interfaces](https://www.nasa.gov/reference/10-0-crew-interfaces-vol-2/) informed consistent controls, visible system state and explicit handoffs. These are design references. There is no agency affiliation or compliance claim.
- [W3C interaction animation](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions) and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum) informed the motion preference, keyboard alternatives and enlarged primary actions. The suite has no accessibility certification.

## Limits of the audit

The review covered the public entry and connected routes, with automated Chromium checks and visual inspection of selected phone and desktop sizes. It did not include a representative user study, all browser and screen-reader combinations, production credentials, lab measurements or supplier acceptance.

Next, watch first-time users complete three tasks without prompting. Measure time to first editable schematic, success in finding a failed load limit, and whether they can predict the data sent by the quote form. Record accidental navigation, repeated commands and lost edits. A baseline and follow-up cohort are needed before claiming usability gains.
