# How the FlightTrace interface works

The [launch page](https://swort.org/) puts the current project, its recorded run and the next lesson within reach of a thumb on a phone. On a larger screen the same actions sit beside a model viewport. Try opening the current trace and finding the first overcurrent without opening Studio.

## A real exercise on the first screen

A fresh browser shows Teton. The short trace samples the simulated accessory current every second and retains each warning transition. A dashed line marks the 2.2 A limit. Open the trace to replay all 601 samples, starting at 13.2 s. The reference aircraft beside it is a separate geometry study. Changing the preview has no effect on the electrical result.

Returning users see their own project name, sample count and duration. The example curve disappears. The application waits for server authentication before reading any private working copy. A device profile separates local progress within a browser. Clearing site data removes it. For an account use **Sign in** on swort.org. For a one-off exercise choose **Continue as guest**.

## Inspect a model before choosing a lesson

In [Courses](https://swort.org/learn) select a discipline, move its slider, then start the lab. The preview value carries into the first exercise. The course moves from testing an input to doing a calculation and evaluating a design decision. Hints and worked examples are opt-in. The results link back to missed exercises. A phone replaces the permanent sidebar with a labeled course picker.

The tool switcher accepts the task or file format. Try **extrude**, **Gerber** or **telemetry** in Studio. Use the arrow keys to move through results and Enter to open one. On a phone, **Tools** reaches workspaces outside the visible tab row.

## Design references and limits

- [Romero et al., 2026](https://arxiv.org/abs/2605.15124) and [Interrogating Design Homogenization in Web Vibe Coding](https://arxiv.org/abs/2603.13036) are preprints on conventional generated designs. FlightTrace uses original SWORT marks, an interactive mesh and the project's measured or simulated quantities to establish its visual identity. Aesthetics still need testing with FlightTrace users.
- [Usability heuristics for complex applications](https://www.nngroup.com/articles/usability-heuristics-complex-applications/) and [Apple toolbar guidance](https://developer.apple.com/design/human-interface-guidelines/toolbars) informed the workspace switcher, the small set of visible actions and the persistent save status.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) informed keyboard focus, control names, reflow and target sizing. Automated checks alone cannot establish conformance.
- [Passkey Central](https://www.passkeycentral.org/design-user-journeys/required-patterns/sign-in-with-a-passkey) and [Google's passkey journeys](https://developers.google.com/identity/passkeys/ux/user-journeys) informed the distinction between sign-in and registration. A dedicated passkey button suits the username-free cloud flow. The browser handles credential selection.
- [Yang et al., 2021](https://pubmed.ncbi.nlm.nih.gov/33683913/) and the [Institute of Education Sciences practice guide](https://ies.ed.gov/ncee/wwc/PracticeGuide/1) informed active practice, feedback, worked examples and targeted review. Completion records activity. It cannot establish professional competence.
- [Optimizing LCP](https://web.dev/articles/optimize-lcp) and [optimizing INP](https://web.dev/articles/optimize-inp) guided deferring analysis and keeping the orbit loop idle until input. The renderer uses the existing mesh, with illustrative shading and livery. Surface detail does not change the aerodynamic model.

## Reproducing the checks

Run `npm test` and `npm run format:check`. With Playwright and Chromium installed, run `npm run test:browser`. After staging with `node tools/stage-pages.cjs`, repeat the browser suite against a local Pages-compatible server. The server must map Studio and hub routes according to the project deployment configuration.

For a cold visit use a new browser context per page. Record the navigation and same-origin resources at network idle. Sum decoded body sizes separately from transferred bytes. The launch page should request neither the Teton JSON file nor the flight deck image nor the deferred project bundle. Select the Teton trace, check the first warning, go back and reopen it. The example should download only once per document. For interaction timing, measure a fixed number of orbit updates at the same viewport and pixel ratio. Report medians separately from tail latency.
