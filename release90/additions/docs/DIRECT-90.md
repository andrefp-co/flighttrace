# FlightTrace 90 · Direct XR receipt exchange

Two trusted installations can exchange one edit and its evidence over a private network. The receiving operator chooses a destination. Both operators explicitly run the command. There is no discovery service, unattended sync, remote command execution or automatic edit to an open project.

Use the same trusted engineering build with the same aircraft on both computers. These commands run in the extracted engineering folder. They require Node.js 24 and the system OpenSSL or compatible LibreSSL tool on the receiving computer. No account or paid service is involved.

## Send a revision

1. On the sender, select **Review → Save receipt** in Studio. In this example the saved receipt is named **p26.json**. To reproduce the known example instead, run the command below. It redirects to a new file, so choose an unused name.

   ~~~sh
   node tools/peer89.cjs send --p26 > p26.json
   ~~~

2. The receiver starts a **two-minute**, single-use session. For the first test, open two terminals on one computer. The listener defaults to 127.0.0.1. Existing invitations and output files are never overwritten.

   ~~~sh
   node tools/direct90.cjs receive --out checked.json --invite review.fti
   ~~~

   For two computers, the receiver explicitly supplies the private IPv4 address of its own network interface. For example, a receiver whose address is 192.168.1.20 can run

   ~~~sh
   node tools/direct90.cjs receive --bind 192.168.1.20 --out checked.json --invite review.fti
   ~~~

3. The receiver privately transfers **review.fti** to the intended teammate using a trusted, authenticated channel such as a confirmed AirDrop transfer. Give the printed **target** and **fingerprint** to the sender over an independently confirmed channel. The invitation is a secret. Keep it out of chat history, shared folders, source control and logs. Anyone holding a valid invitation can submit a receipt during that session. Use a private directory.

4. The sender uses the exact target printed by the receiver. The sample port below is only an example. On separate computers, replace the loopback address with the receiver’s printed private address. For independent confirmation, add the optional flag **--pin** followed by the receiver’s complete colon-separated SHA-256 fingerprint.

   ~~~sh
   node tools/direct90.cjs send --file p26.json --invite review.fti --to 127.0.0.1:49152
   ~~~

5. Confirm both consoles report **match** with the same proof. The receiver can open **Review → Check receipt** to inspect the result, or run the local independent verification command. Delete both invitation copies after the exchange. Stop a waiting session early with Control-C.

   ~~~sh
   node tools/peer89.cjs verify checked.json
   ~~~

A held transfer, an expired invitation, an incorrect pin or a disconnected sender requires a fresh invitation. If the connection fails after the receiver saved a file, inspect that file locally before retrying. Keep firewall protections enabled. No public IP, wildcard bind, hostname, relay, inbound port forwarding or internet service is needed. If local network policy prevents direct connections, exchange the receipt over an approved secure channel and verify it locally.

## Trust and evidence

- The receiver creates a temporary TLS identity, removes its private-key scratch directory and listens on one specified interface. The invitation carries the self-signed public certificate, a random 256-bit single-use authorization token, target and expiry. The sender requires TLS 1.3, validates the certificate with the invitation as its trust source, and compares the presented certificate byte-for-byte before sending.
- The invitation authorizes possession for a short session. It cannot prove the identity of a particular person. A compromised invitation channel or an untrusted local installation invalidates the trust assumptions. Check the fingerprint separately with **--pin** when exchanging confidential data. Never share controlled designs outside their authorized environment.
- The receiver stops accepting new connections on its first HTTP request. A failed or interrupted attempt may consume the session. A deliberate connection flood can still interrupt a local exchange. The software does not promise availability.
- The receiver accepts at most 65,536 bytes in a supported XR89/1 receipt. Both sides reconstruct the eleven review groups, independently check the section and compare the exact result digest. This also requires a matching build stamp and source archive. Nonmatching results stay on hold. The recipient controls the filename. The new file is written through a private temporary file and an exclusive link on a local filesystem that supports hard links.
- The transfer does not send the source CAD, executable code, kernel, trajectory, volume or pressure evidence. A receipt can contain private project details, dimensions, measurements and part identifiers. A matching replay establishes numerical agreement for its covered scope. It cannot establish author identity, safety, flight clearance or physical accuracy.
- Both commands check the local macOS pressure category when available before replay. A serious or critical reading holds the transfer. An unavailable reading cannot establish actual hardware temperature.

## Test record

Run the loopback tests with

~~~sh
node --test tests/direct90.test.cjs
~~~

On Linux x86-64, two independent Node.js processes exchanged the real 96-part XR's +1 mm P26 revision on loopback, with 11,320 matching numbers and 520,842 triangles checked. The receipt was 301 bytes. A separate one-use invitation was 1,305 bytes in this trial. TLS and HTTP add overhead, so 301 bytes is the application payload only. Test coverage also includes incorrect endpoint, pin, stale invitation, missing authorization, stale result, size limits and existing output. No physical second workstation, real Mac sensor, network latency or energy measurement is implied.
