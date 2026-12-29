# FlightTrace 91 · Checking a revision on a second installation

Two teammates can review the same XR change without a server or continuous connection. Keep the sender’s pending file until both people know the review arrived. If a connection drops after the recipient saves it, retrying the same file at the same destination returns **duplicate** without replacing the recipient’s copy.

## Before exchanging a revision

Use the same trusted FlightTrace 91 engineering package, with native Node.js 24, on both workstations. A direct receiver also needs the local OpenSSL or compatible LibreSSL utility. Start in the extracted package directory. Use a private, owner-controlled local folder with hard-link support for each transfer. Keep the invitation and edit files out of cloud sync and source control.

Both installations already need the XR source archive. The example changes P26 by 1 mm along Z. To exchange a real revision, use **Review → Save receipt** on the same local build and use that file in place of `p26.json`. FlightTrace 89 on the public website has a different numerical build ID. Cross-build replay is intentionally held.

~~~sh
node tools/peer89.cjs send --p26 > p26.json
node tools/peer91.cjs prepare --file p26.json --out pending.json
~~~

The sender checks the receipt locally. **prepare** stores the same canonical bytes and prints the receipt digest. Use a new pending filename for each distinct revision. The filename of the older generator reflects its protocol history. The receipt embeds the current solver stamp.

## With no connection

Move only the pending file over a trusted channel, for example an encrypted removable drive. Compare the printed receipt digest with the sender’s copy over a separately authenticated channel. The file contains readable edit data and no identity signature.

On the receiving installation run

~~~sh
node tools/peer91.cjs import --file pending.json --out checked.json
~~~

Look for `status` of `match`, `method` of `full-source` and `disposition` of `saved` or `duplicate`. Compare the returned `receiptSha256` with the digest from **prepare**. In Studio, use **Review → Check receipt** to inspect the revision. Importing a receipt never replaces an open project or merges changes.

## Over a private network

1. The receiver starts a single-use listener. This example uses loopback. For two physical machines, append `--bind` and the receiver’s own private IPv4 address on the trusted local network. Do not forward ports to the internet.

   ~~~sh
   node tools/peer91.cjs receive --out checked.json --invite one.fti
   ~~~

2. The receiver privately transfers `one.fti` to the selected sender and confirms the displayed `target` and `fingerprint` by an independent authenticated channel. The invitation includes a secret. Anyone holding it could attempt the one allowed submission. Both machines need roughly synchronized clocks.

3. The sender reads the actual values into local shell variables and transmits the pending file. Use the full uppercase colon-separated fingerprint. Never put the invitation contents into the command line.

   ~~~sh
   node tools/peer91.cjs send --file pending.json --invite one.fti --to "$TARGET" --pin "$FINGERPRINT"
   ~~~

4. Compare both printed results. The endpoint, fingerprint, one-time bearer authorization, TLS 1.3 and protocol version must match. The sender checks the returned numerical proof, checked-number count, receipt size, disposition and SHA-256 of the exact receipt bytes. Remove both copies of the invitation after use. The receipt remains available for inspection.

The listener accepts one request, expires after two minutes and is never started in the background by Studio. Only literal loopback or private IPv4 addresses are supported. The receiver chooses the output locally. The service accepts a single uncompressed JSON receipt up to 65,536 bytes without remote filenames, discovery, redirects, forwarding or remote execution. A rejected or interrupted request may consume the invitation.

## Recovery rules

| Observation | Recovery |
|---|---|
| No matching acknowledgement | Keep the pending file. A new receiver session must use the same output path and a fresh invitation with a new fingerprint. Send the unchanged file again. |
| Identical verified bytes already saved | The receiver reruns verification and acknowledges a duplicate. The existing file stays in place. |
| A different revision already exists | The existing revision stays in place. Review it before choosing a distinct output path. |
| The receipt, source, solver version or numerical results disagree | Stop. Restore the trusted files or generate a new receipt using the correct build. |
| macOS reports serious or critical thermal pressure | Wait for cooling before restarting. Unknown readings provide no assurance of safe temperature. |

Retries are operator initiated. A duplicated receipt under a different path counts as a different local save. The handoff has no global revision order, exactly-once execution guarantee, multiwriter merge, rollback prevention or third-party identity authority. The transfer checks agreement between trusted installations. A dishonest recipient could falsely acknowledge that it ran the solver.

## What the recipient verifies

The receiver opens and validates its own source archive, bypasses the startup index and staged moments, reconstructs the full assembly and normalizes the manifest. A fresh numerical solve bypasses the incremental route. A separate geometry check scans the active section from scratch. The canonical receipt binds the change and the eleven revision result groups. Numerical agreement includes binary64 values, signed zero, types and array order.

Replaying the solver intentionally spends more receiver computation than incremental verification. It tests a different execution path through shared equations. It does not independently validate the physical model or certify flight. This receipt does not cover complete simulation history, independent pressure refinement, the bulk-cut survey or optional solid stress checks. Native, joint and bore models still need complete project exchange.

A successful save flushes a private staged file, creates a hard link without overwriting a destination, compares the local bytes and requests directory synchronization on POSIX. An interrupted save or unsupported filesystem may leave a valid file without an acknowledgement. Use the recovery steps above. Filesystem power-loss behavior and storage corruption require separate testing.

## Reproduce the failure tests

~~~sh
node --test --test-concurrency=1 tests/direct90.test.cjs tests/peer89.test.cjs tests/peer91.test.cjs
~~~

An optional isolated Linux test requires unprivileged user and network namespaces and the installed unshare utility. Run it as an ordinary user. Do not change system policy to enable the test.

~~~sh
FT91_TEST_NETNS=1 node --test --test-name-pattern='91 disconnected audit' tests/peer91.test.cjs
~~~

The engineering test used two separate solver installations on a single Linux x64 host. The receiving copy omitted the startup index. The P26 change was 301 bytes plus a separate 1,305-byte invitation in the observed run. These sizes exclude TLS overhead, replies and the shared source archive.

The receiver exited after saving the revision and before transmitting its first response. A fresh TLS session recovered with a duplicate acknowledgement after recomputing all 11,320 numbers on the 96-part XR and classifying 520,842 triangles. Both file identity and modification time were unchanged. A different valid revision could not replace the existing output. Tampered edits and a damaged source archive were held.

The offline test created two simultaneous Linux network namespaces with no non-loopback interface in either. One receipt crossed via a local file handoff. The live TLS test ran over host loopback. Two physical machines, a real LAN outage, a production trust review and measured Mac energy remain outstanding.
