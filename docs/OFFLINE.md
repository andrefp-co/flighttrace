# FlightTrace offline access

Open [Get the app](../hub.html#app) in a supported browser over HTTPS or localhost. Select **Save for offline use** while connected. Keep the page open until **Ready offline** appears. Use **Check offline files** before leaving a reliable connection. You can do this without an account or a browser installation.

An installation from the Hub also starts a download when the browser reports installation. Launch an installed app once online, especially on iOS where a Home Screen app may use separate storage. Check **Get the app** inside that app. Ordinary visits do not download every editor and map in the background.

## What works without a network

- Open the Hub, local project history, Teton example, process calculations and engineering checks.
- Launch Studio. Edit a local assembly, schematic or PCB, use the bundled electronics catalogs, run a circuit transient and review a simulation. World includes local terrain and imagery.
- Open Academy lessons and local progress, compare measurements in Validation, inspect logs in Analysis and read the bundled research results.

Use a local device profile or a guest workspace. A cloud working copy requires a verified session. While online, save any unsynced work and export a project JSON if you need it locally. Sign out, then import it into your local workspace before disconnecting. Saving offline files copies the program and examples only. Browser storage can be cleared or evicted. Keep separate backups.

Sign-in, sync, quote and pilot submissions, online map and weather sources, Flight Deck downloads, external editors, and remote project or library imports need a connection. A STEP or solid operation that needs a missing external kernel also requires a connection. Nothing is queued for upload.

## Check an installation

1. Save the offline files and close all FlightTrace tabs.
2. Disconnect. Open the installed app, or revisit the Hub in the same browser profile. Open Studio and select Circuit bench. Run the example transient. Check that it returns 1,500 samples.
3. Open Engineering checks for the bundled Teton example. Confirm the nominal result of 199 out of 601 samples outside limits.
4. Reconnect to use cloud features. If the download failed, check available storage and browser permissions. Retry from **Get the app** without clearing project data.

## Release checks

The worker fetches public assets without credentials, with redirects disabled, and commits the release as a single cache transaction. It prefers the live HTML and falls back to saved pages on a network failure. It serves known assets from the installed release. A failed upgrade leaves the previous offline installation available. API responses, arbitrary links, cookies, credentials, project data and external resources stay out of this cache.

[The Pages build](../tools/offline-assets.cjs) collects static references from the deployed HTML and CSS, plus the lazy bundles passed by the build. Add new worker imports and dynamically loaded dependencies to [the offline worker](../desktop-worker.js). Keep the plain source list current for unbundled hosts. Bump the worker and asset versions together. Run `node --test tests/offline.test.cjs` and repeat the offline browser check on the staged release.
