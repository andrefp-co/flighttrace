# Restricted local mode

Use a trusted build of the desktop launcher containing this feature. In a terminal, start `flighttrace restricted` (Linux, `./flighttrace restricted` from the executable directory) or `.\flighttrace.exe restricted` (Windows PowerShell). Leave the terminal open. Check the terminal for a successful start before opening <http://127.0.0.1:17442/hub.html> directly in a fresh, dedicated browser profile. If the port is occupied, stop and verify which program owns it. Close all project tabs before stopping the server with Ctrl+C.

This option changes the portable launcher's HTTP responses. It has no effect on swort.org, existing installed web apps, default desktop mode, or the native engine server.

## What the launcher restricts

- The server binds to IPv4 loopback on port 17442. Standard desktop mode uses 17441. The server checks Host and any supplied Origin, rejects foreign Fetch Metadata site values, and serves only embedded assets through GET or HEAD.
- The browser receives a restrictive Content Security Policy on documents **and worker scripts**. It limits scripts, worker sources and connections to the local origin. It denies frames, embedding, plugins and form submissions. Local styles, inline styling and locally generated image or media data remain available.
- Responses use `Cache-Control: no-store`. The launcher rejects service worker registration requests and refuses the standard offline worker script. The separate origin keeps the standard installation's service worker out of scope. The interface may still offer installation or online commands. Expect blocked requests in the browser console.
- Remote maps, weather, cloud accounts, quote submission, third-party engines, network-loaded STEP dependencies and the separate local native bridge are unavailable. Use the embedded tools and local files. Test each required workflow with non-sensitive sample data before adoption.

## Operating limits

These controls reduce browser network access. They do not establish an air gap, endpoint security policy, access-control boundary, encryption at rest or approval for regulated or classified information. Browser navigation, external links, email handlers, peer-to-peer transports, extensions, browser synchronization, other software and users of the same machine remain outside this guarantee. A process on the computer can impersonate a local server after the launcher exits. Cookies can be shared across ports. A preexisting malicious service worker on the restricted origin could intercept requests before they reach the server.

Use a managed, isolated device and a clean browser profile with no synchronization or extensions. Enforce outbound traffic restrictions at the device and network, including peer connections and DNS. Do not use collaboration or external links in a restricted session. Independently verify outbound traffic and the approved software supply chain. Follow your organization's data handling and approval process.

The app can retain working copies, local profiles, history and other data in browser storage. The no-store directive addresses HTTP caching only. It does not erase browser storage, imports, screenshots, clipboard data, exports, backups or OS artifacts. Protect the profile and exports, then dispose of them under the applicable retention policy. Always test restoration from an approved backup before deleting a working copy.

## Developer checks

Run `python3 portable/build.py --web-only` at the repository root. From the portable directory run `go test main.go main_test.go`. A separate browser check should open the hub, Studio, Academy and Fault isolation on the restricted port, verify that no service worker controls the pages and inspect network activity. Validate actual egress with independent endpoint monitoring.

References include the [Content Security Policy documentation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy) and [HTTP cache controls](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control).
