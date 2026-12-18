# Verifying a FlightTrace release

Check the source commit against a reviewed release in [andrefp-co/flighttrace](https://github.com/andrefp-co/flighttrace). Obtain the full 40-character commit ID independently of the downloaded files. A matching checksum alone cannot identify who built the software.

## Before running the application

For a single archive, use a recent authenticated [GitHub CLI](https://cli.github.com/manual/gh_attestation_verify). Substitute the reviewed commit and downloaded archive name. The command also works for the Linux ZIP, Pages ZIP or a raw executable.

```sh
gh attestation verify FlightTrace-windows-x64.zip --repo andrefp-co/flighttrace --signer-workflow andrefp-co/flighttrace/.github/workflows/release.yml --source-digest REVIEWED_COMMIT_ID --deny-self-hosted-runners
```

Stop on a missing attestation, incorrect source, failed verification or unavailable verification service. Earlier builds may have no provenance. GitHub's signed build record does not grant a Windows publisher certificate, guarantee that a design is safe or establish that the code is free of defects.

To verify the complete set, place the two executables, three archives and `SHA256SUMS` together. From the trusted source checkout run the following.

```sh
python3 tools/package-release.py verify /path/to/candidates --source-digest REVIEWED_COMMIT_ID
```

## Maintainer checklist

1. Protect release tags matching `v*` with a repository ruleset. Limit creation, updates and deletion to trusted release maintainers. Review the source commit, workflow changes, dependencies and the exact asset list before tagging.
2. From a clean checkout use Node 22 or newer, Python 3.10+ and the Go version pinned in the release workflow. Run `npm ci --ignore-scripts` then `npm test`. These commands require the optional native esbuild package for the build machine.
3. Inspect the output from `python3 tools/package-release.py pages /tmp/FlightTrace-pages.zip`. The tool stages the Pages adapter, license notices, Worker and reviewed browser files. Never publish the repository root or expose the Pages ZIP as the static site. Its `_worker.js` entry requires a host that treats it as server code.
4. For local testing only, `python3 portable/build.py --unsigned-local` builds Linux and Windows x64 candidates. The embedded asset archive uses the same reviewed paths as Pages. Keep these unsigned developer builds private.
5. On protected tag pushes, the release workflow tests and scans the candidates, then a separate job attests all six files. The attestation job has no checkout and runs no packaged code. Only distribute the verified files after checking the exact commit, inspecting the archive contents and testing on supported platforms. The workflow does not deploy or publish a release.

## What goes into a build

The public file list lives in `tools/public-assets.json`. Every path is explicit. To add an asset, verify its contents, source and license, include its exact relative path and run the packaging checks. Keep customer exports, configuration files and signing material out of public paths. Direct copies into an existing listed file still require human review.

The candidate scanner checks archive membership, common credential patterns and nested ZIP, gzip and embedded base64 source-map data. It caps sizes and nesting, rejects symbolic links and never prints matching credential values. It cannot identify every secret or inspect arbitrary binary formats. Repository history, runtime secrets, private production settings and generated screenshots require separate review.

Dependency updates require a reviewed lockfile and dependency notices. CI actions are pinned to commit IDs. Local simulation containers use immutable image IDs or digests. See [native jobs](HARDWARE.md). The optional deck fetches Cesium and JSBSim in a sandboxed frame. Its loader, script, stylesheet and WASM have integrity checks. Cesium's nested workers and streamed map data still rely on permitted remote hosts. See [Flight deck](FLIGHT-DECK.md).
