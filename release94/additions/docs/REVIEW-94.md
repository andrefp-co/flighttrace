# FlightTrace 94 | Review the same XR revision on two workstations

Use the extracted engineering package and Node.js 24. The two workstations must already have matching installations and the same approved XR-AHE-1 Article 14 design. The commands below run locally. They do not start Studio, edit an open project or upload a model.

## Try the complete workflow

Run from the main folder. OpenSSL is required by the receiving workstation.

```sh
node tools/pair94.cjs
node tools/pair94.cjs portable
```

The second command uses the optional packaged WebAssembly modules under `validation94/portable`. Each rehearsal creates two private stores, generates the 96-part XR project independently and moves P26 by 1 mm in Z. A second process rejects an incorrect recipient fingerprint. With the correct fingerprint, the sender transfers just the revision packet over loopback TLS 1.3. The reviewer reconstructs the design, verifies the results and exports a separate project. The rehearsal compares that project with the original and removes its temporary files.

The six-item JSON packet holds the format, a SHA-256 fingerprint of the agreed context, changed part rows, equipment changes, settings and an exact output fingerprint. Both fingerprints keep all 32 bytes using Base64url. The context covers the protocol, arithmetic profile, solver build and approved base. A mismatch stops the transfer before the calculation.

This exercises two processes on one computer. It does not measure network latency between two physical devices. The packet byte count excludes the separate invitation, TLS and HTTP overhead, preinstalled software and shared XR data.

### Read the measurements

- Each `admitMs` trial starts a new Node process with an empty store. It reads the source, calculates both a full review and a 94 incremental review, checks every field and stores the result.
- Each `reopenMs` trial starts a new Node process with a previously admitted result. It rereads and fingerprints the source files, checks the stored result and reloads all eleven review groups without unpacking the mesh or running the numerical solvers.
- The comparison alternates order. It includes process launch, file reads, checks and exit. It excludes GUI rendering and store creation. This comparison measures an initial verified admission against a verified reopen. It cannot establish the speed of a new design edit, CPU temperature or joules.
- `sendThroughAckMs` includes sender preflight, transport, receiver computation and acknowledgement. The independent fingerprint in `proof` covers the build, normalized project and all result groups.

## Review a design and retain the evidence

Choose an unused private folder outside version control, shared folders and web roots. Use restrictive per-user permissions on Windows. Keep all project and receipt files private. Run the initialization once on **each** workstation. Each creates its own secret. Do not copy a store or its key to the other machine.

```sh
node tools/peer94.cjs init --store ../my-private-reviews
node tools/peer94.cjs example --out ../base.json
node tools/peer94.cjs review --store ../my-private-reviews --profile portable --file ../base.json
node tools/peer94.cjs review --store ../my-private-reviews --profile portable --file ../base.json
```

Check that the two `proof` strings agree. The first review reports `full-and-incremental` and the next reports `authenticated-local`. A CLI review returns a short evidence summary. For all restored calculation fields within a local Node process, use the library.

```js
const { context, readProject } = require('./tools/reopen94.cjs')
const local = context({ store: '../my-private-reviews', profile: 'portable' })
local.review(readProject('../base.json')).then(({ data, report }) => {
  console.log(report.method, data.model.massKg, data.beamCheck.status)
})
```

The native profile is the default. It requires matching code, runtime and host characteristics on both ends. For different processor architectures use the same **portable** profile everywhere. If it is unavailable or a fingerprint disagrees, the review stops. Never replace an exact comparison with a looser tolerance.

## Exchange a design change

Keep both copies of the approved base unchanged. On the sender, save the revised normalized R14 edit file as `../project.json`. For the example, copy the base and add `"P26": {"move": [0, 0, 1]}` in its `edits` object, preserving all existing repairs. This is a software exercise only.

**Sender** — create a pending revision for the approved base.

```sh
node tools/peer94.cjs prepare --profile portable --store ../my-private-reviews --base ../base.json --file ../project.json --out ../delta.json
```

**Reviewer** — start the receiver on your private LAN address. Substitute your own address for the example below. Omitting `--bind` restricts the listener to this computer.

```sh
node tools/peer94.cjs receive --profile portable --store ../my-private-reviews --base ../base.json --out ../received.json --invite ../one.fti --bind 192.168.1.25
```

Give the sender the short-lived, one-use invitation privately. Confirm the printed address, port and SHA-256 fingerprint through a separate authenticated channel. Do not post the invitation in a public issue or add it to Git. The receiver accepts one request and closes. Its invitation expires after two minutes.

**Sender** — substitute the confirmed target and fingerprint. Keep the invitation private.

```sh
node tools/peer94.cjs send --profile portable --store ../my-private-reviews --base ../base.json --file ../delta.json --invite ../one.fti --to IP:PORT --pin FINGERPRINT
```

**Reviewer** — export to a new project file after verifying the acknowledgement.

```sh
node tools/peer94.cjs expand --profile portable --store ../my-private-reviews --base ../base.json --file ../received.json --out ../reviewed.json
```

Delete both invitation copies after use. If delivery is uncertain, use a new invitation with the same delta bytes and destination. The reviewer accepts an identical destination as a duplicate and refuses to overwrite a different revision.

For an offline handoff, the recipient can use `import` instead of starting a listener. Obtain the file through a trusted channel and confirm its origin and fingerprint separately.

```sh
node tools/peer94.cjs import --profile portable --store ../my-private-reviews --base ../base.json --file ../delta.json --out ../received.json
```

## Trust and limits

- A new revision requires a full source calculation without the precomputed index, a separate incremental review, passing section, lift and beam checks, exact agreement for every supported field, and a lossless serialization round trip. Signed zeros and undefined fields are preserved.
- The sender supplies a bounded change and expected fingerprint. The recipient uses its own base, solver and either a fresh comparison or an earlier locally verified result. The packet accepts up to 8 KiB with at most 16 part rows and 16 equipment rows. It supports part moves, scale, rotation, mass, existing audited repair flags, equipment mass and center, plus project name, density, airfoil and power settings. Use complete project review for changes to native bodies, joints, bores, equipment identity or measurements.
- The authenticated local record binds the project, code, source, optional index, selected math implementation, runtime and host. Altered entries are held. A changed project gets a different key. Keep the application directory stable while running. Restart after updating any build. A store containing 128 entries refuses new admissions. Choose a new private store rather than deleting prior evidence.
- HMAC detects accidental corruption and replacement by a party without the local secret. It does not encrypt files, stop another process with the same user privileges, prove who created a change, or show that a selected revision is the latest. A compromised machine, altered code or lost key requires a new trusted installation and fresh review. Use the same trusted, byte-identical package at each end.
- Receipt checks establish agreement for this numerical model. They cannot establish the aircraft's physical accuracy or safety. **Flight release remains on hold.**
