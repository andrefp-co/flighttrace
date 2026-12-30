# FlightTrace 92 · Check a revised flight on another workstation

A teammate can send the controls for a revised simulated flight together with a digest covering every output frame. The recipient rebuilds the selected aircraft from its own source and starts a fresh integration from trim. No internet service, relay or paid API is needed for this workflow.

**Simulation only. Flight release remains on hold.** A match establishes that the two calculations reproduced the same result. Shared physics assumptions, environmental inputs and solver defects still need separate evidence. The two machines must trust the installed code and approve the design independently.

## Prepare the same aircraft

Use native Node.js 24 and the same 92 engineering build on both workstations. Both need the original XR archive. In the local Studio, choose **Review → Save receipt** and keep the agreed file as `design.json`. The supported geometry is a complete, repaired 96-part XR with a positive installed battery mass. Resolve the design before changing controls.

To reproduce the example from the command line, run the following on each workstation in the extracted engineering folder. This example moves P26 by 1 mm in Z. Use a new filename for an existing project.

~~~sh
node tools/peer89.cjs send --p26 > design.json
~~~

The design receipt is exact bytes. Use a byte-preserving transfer or a shell such as bash or zsh which writes the command's stdout unchanged. Adding a newline, reformatting JSON or changing the source or build invalidates a flight packet. Compare SHA-256 digests of the approved design over a separately authenticated channel before continuing. For this example, each workstation reconstructs the same 301-byte design receipt.

## Create two histories

Run on the sender with an unused directory name.

~~~sh
node tools/peer92.cjs batch --file design.json --plan docs/flight-plans92.json --out outgoing
~~~

The [two plans](flight-plans92.json) use a 12-second gust case, 100 Hz integration, seed 75, assistance enabled and coupled battery dynamics. The first flight runs from trim. The second changes pitch and roll for 20 steps starting at step 1,029. The sender restores step 1,000, compares 29 steps to the saved history and integrates the remaining 171 changed steps. It reuses digests covering the first 1,000 unchanged frames.

- `outgoing/flight-01.json` contains the baseline instructions and proof.
- `outgoing/flight-02.json` contains the revised flight instructions and proof. This single 271-byte file suffices once both parties have the approved design and matching code. The receiver can omit the baseline packet entirely.
- If sending only a single plan, save one JSON object from the array as `plan.json` and run `node tools/peer92.cjs prepare --file design.json --plan plan.json --out pending.json`. This starts from trim. The batch command is the option that shares work across revisions.

Supported scenarios are `calm`, `gust`, `crosswind` and `power`. Each plan contains 1–3,000 steps and 0–32 sorted, nonoverlapping changes. Each change starts at a zero-based step `at` and lasts `length` steps. Supply at least one of pitch or roll in [−1, 1] or throttle in [0, 1]. Omitted axes follow normal trim commands. Input fields are restricted. The command rejects external functions, external paths in a plan, terrain substitution and unbounded inputs. If the flight stops before the chosen horizon the packet is held.

## Verify offline

Move the revised packet over a trusted channel. Run the next commands on the recipient. Check the printed `receiptSha256` against the sender's value. An optional local export provides readable frame data.

~~~sh
node tools/peer92.cjs import --design design.json --file flight-02.json --out checked.json
node tools/peer92.cjs expand --design design.json --file checked.json --out flight.json
~~~

A match for the example has 11,320 design numbers, 63,734 flight numbers, 1,201 frames, 1,200 integrated steps and zero reused frames on the recipient. The second command performs its own full verification before writing the trajectory. The ordinary JSON export may omit undefined fields and normalize signed zero. The proof covers the typed values before export.

To review several plans together, transfer those files and run this read-only comparison. It validates one shared aircraft once for the entire batch, re-integrates all flights from trim, then reports only if every packet matches. It accepts up to 16 files. It never imports partial results.

~~~sh
node tools/peer92.cjs check --design design.json flight-01.json flight-02.json
~~~

## Transfer directly over a trusted private LAN

1. On the recipient, start a one-use listener. Without `--bind` this listens only on loopback. To use a second computer, supply the receiving workstation's own private IPv4 address on a network you control.

   ~~~sh
   node tools/peer92.cjs receive --design design.json --out checked.json --invite one.fti --bind "$RECEIVER_IP"
   ~~~

2. Transfer the invitation privately. Compare the printed target and full certificate fingerprint using an independent authenticated channel. On the sender, set `TARGET` and `PIN` to those confirmed values. The pin includes every uppercase colon-separated byte. Never publish the invitation or include it in a repository.

   ~~~sh
   node tools/peer92.cjs send --design design.json --file outgoing/flight-02.json --invite one.fti --to "$TARGET" --pin "$PIN"
   ~~~

3. Compare the reported packet and proof digests on both ends. Each invitation lasts at most two minutes and authorizes one request. Discard both copies after use. A missing acknowledgement can happen after a successful save. With a new invitation, resending identical bytes to the same output produces a duplicate acknowledgement. A different packet cannot overwrite that file.

The sender performs a fresh local replay again during TLS preflight. The recipient separately checks the agreed design, packet and all outputs. Only local paths selected by the operator are used. Delivery uses the local OpenSSL program and Node TLS 1.3 with a pinned, one-time certificate and an invitation secret. It does not establish a durable human identity, attest to the receiving machine or provide global revision ordering. Offline packets contain control inputs in plaintext and should be handled as private engineering data.

## What the evidence covers

The sender accepts bounded control changes and rebuilds a session whenever setup changes. It can reuse only blocks of the very same frozen frames within a private session. The final digest binds the agreed design receipt digest, the exact control plan, trim, solver metadata, time step, frame count and ordered SHA-256 block digests. The block encoding preserves binary64 values, signed zero, field names, array order and event state. Each block includes its absolute starting position.

The recipient loads the aircraft with precomputation disabled, verifies all eleven design groups against the design receipt, reconstructs the model with fresh properties and runs the direct force implementation with checkpoint reuse disabled. A successful comparison still depends on matching arithmetic across platforms. A legitimate rounding difference can cause a hold. No tolerances are silently widened. Neither a short packet nor a matching digest alone proves execution on a remote machine.

## Reproduce the test

~~~sh
node tools/flight-study92.cjs
node --test tests/flight92.test.cjs
~~~

The study uses four scenarios and six histories per scenario. Both sender sessions use the same aircraft, control plans and proof algorithm. One sender discards prior flight state between histories. Each session pays for its own initial aircraft verification. The recipient times standalone verification and six-flight batches separately. Control packet construction and independent replay have separate costs. Network, receipt creation, JSON export and gzip comparison are outside the timed paths.

The optional isolated Linux transfer test runs with `FT92_TEST_NETNS=1 node --test tests/flight92.test.cjs` where unprivileged Linux user and network namespaces are supported. No network configuration is modified. The development test used two separate installations on one Linux host, TLS over loopback, and a disconnected file handoff between two namespaces with no non-loopback interfaces. Physical LAN, different CPU architectures and M2 power were not tested by this fixture.
