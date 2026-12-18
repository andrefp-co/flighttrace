# FlightTrace offline access

Open the [Hub](../hub.html) over HTTPS or localhost with an internet connection and allow the first download to finish. In a browser with service workers and site storage enabled, these pages can then reopen without a connection.

- The [Hub](../hub.html) includes the local project history, bundled project example and process calculations.
- [Academy](../learn.html) includes the lessons and local progress.
- [Validation](../validate.html) includes the example data and local comparison tools.

Links to the main Studio, CAD and electronics workbenches, the Flight Deck, account sign-in, synchronization and supplier websites may still require a connection. Offline access does not queue requests for later upload. Keep backups of important projects. Clearing site data can erase both local projects and offline files. The browser can evict cached files when space runs low.

## How to check it

1. On a fresh browser profile, open the Hub online. In the browser's application tools, wait for the service worker to activate and the cache beginning with `swort-public:` to populate.
2. Disconnect from the network. Reload the Hub, open a lesson and try the validation example.
3. Reconnect to use cloud features. If a download failed or storage permissions were denied, check connectivity and site permissions before reinstalling the service worker. Avoid clearing project data.

The worker requests the live version first. A network failure allows fallback to exact public filenames, including the three corresponding extensionless page routes on hosts that use them. HTTP errors from a reachable server remain visible. Only the fixed list in [desktop-worker.js](../desktop-worker.js) is downloaded for offline use, using same-origin requests without cookies. User projects, API responses, private routes, external hosts and live session data are excluded from that cache. Shared-memory headers apply only to Studio desktop navigation with a `desk` parameter.

When adding an asset, update the worker list and bump the request version on the pages and worker registration together. Run `node --test tests/offline.test.cjs` to check the public dependencies and request boundaries.
