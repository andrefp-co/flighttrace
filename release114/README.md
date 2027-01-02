# FlightTrace Studio 114

This release targets the hosted Studio 113 Pages package. The existing open edition and the 113 aircraft geometry keep their original identities. The release adds the Mason AIAA Design/Build/Fly workshop at `/mason`, a self-contained workshop download, and links in Home, search, Projects and Electrical.

## Build

Use Python 3.11+ and Node 24 from the repository root. Supply the unchanged private Pages release 113 ZIP. The output directory and output ZIP must be new paths. The builder verifies the source ZIP, applies byte edits to the packaged resources, copies review modules and generates the aircraft profile, offline workshop and annotated paired table. It verifies the 54 release assets and two additional twin inputs against the checked-in hashes. A patch entry [offset, length] copies bytes from its named original. A string inserts UTF-8.

```sh
python3 -B release114/assemble.py ../SWORT-FlightTrace-113.zip ../studio114 --zip ../FlightTrace-114-Pages.zip
```

Use the resulting root ZIP for the existing swort.org Cloudflare Pages project. Preserve the deployed Worker bindings and account configuration. The repository root packaging command builds the separate open edition. The www host needs a DNS record, active certificate and Pages custom domain or an equivalent edge redirect. Validate a redirect that preserves the path and query. Retain the previous deployment for rollback.

## Verify

Use Python Playwright with Chromium installed. To select a browser, set CHROMIUM_PATH and pass --browser to ui114.py and ui_flow.py. Browser scripts use an ephemeral loopback site. They simulate a guest session and do not submit account data. Run with one browser suite at a time on a small machine.

```sh
node --test tests/release114.test.cjs
node release114/tests/routes.mjs ../studio114
node release114/tests/xr114.cjs ../studio114
FLIGHTTRACE_SITE=../studio114 node --test release114/tests/survey_engine.cjs
python3 -B release114/tests/workshop.py ../studio114
python3 -B release114/tests/xr_browser.py ../studio114
python3 -B release114/tests/ui114.py ../studio114 --offline
python3 -B release114/tests/ui_flow.py ../studio114
python3 -B release114/tests/survey_browser.py ../studio114
python3 -B release114/tests/data_browser.py ../studio114
```

The public test is read-only. A failed hash means the returned bytes differ. Inspect the response and deployment version before attributing a cause.

```sh
for group in workshop engineering data survey
do
  python3 release114/test-production.py ../studio114 --group "$group"
done
```

## Scope

* Mason uses fictional examples. Enter measured data and confirm current competition rules. The A/B cases export to Cruise. Mission energy, mass and CG are separate calculations from level cruise.
* The XR fault sweep carries the active pack and revision. Deck retains the 62.16 Wh reference with confirmation. Geometry changes can be screened with one box or closed STL in Survey. A camera target and radar returns are simulated. The systems may share undetectable errors.
* The SST tool exports one selected solid to OpenFOAM for an external solve. Imported force tables require matched conditions, convergence and mesh review. The bay and radome tools are screening models.
* Retain flight HOLD. 1,642 archived XR112 short-approach passes were lost on XR113. The 45 A ceiling is unchanged. A conditioned battery and a pack assumed at ambient are separate initial states. Neither establishes actual soak behavior.
* All 58 missing descriptions with positive allocations now have budget provenance. P181 and the fastener gauges require current drawing, supplier and weigh-in evidence. Archive-only solver findings cannot be independently reproduced from this package.

## Offline recovery update

Offline saves now use up to six concurrent fetches and resume interrupted copies. Each failed resource receives up to three individual attempts. Offline reads remain blocked until every required asset is present. Exercise transient and permanent failures with `node release114/tests/offline-retry.cjs ../studio114`. Cache recovery does not back up a project.


## Workshop and battery profiles, revision 114.2

The Airframe tab includes a rotatable trainer with the entered span and rectangular wing area. Swap the combined pack marker and inspect CG, takeoff mass, station and mean power. The body has illustrative proportions. This view is separate from the full-size simulator. Cruise drafts now survive reload within a tab, keyed to the project when provided and to the Lift inputs. Use Save case to transfer a calculation.

Survey permits a documented P137F pack profile. It keeps the 6S configuration, mount, cooling and 438 g thermal core. Valid what-if and user-entered observations flow into the electrical and mass calculations and the export. The data source is a declaration. Installed capacity and current cannot exceed the reference limits.

The service worker caches 197 keys, including both the standard and Survey trial-worker URLs. It reports public resource failures by path. To test the interrupted-download UI run `python3 release114/tests/offline_status.py ../studio114`. The tester deliberately fails a stylesheet request three times then verifies offline recovery and reuse.

## Offline upgrade, revision 114.3

The installer uses a new script URL. Previous resumable builds may have left partial caches. These do not qualify as complete offline installations. Full copies remain in service until the next download succeeds. The offline status test now simulates an interrupted 114.1 save followed by a 503 on the new release.

## Studio 114.5

The UI uses Studio 113 typography and colors. The check compares shared captions, loaded fonts, spacing, theme values and new controls at 1350 and 390 CSS pixels. New text and dynamic results are tested separately. The offline installer enumerates 202 entries and changes the worker URL to invalidate cached styles.

In the XR study open Performance and select **Compare cases**. Case 21 is one of the climbs lost to the current ceiling. The comparison recalculates the proposed installation locally in an isolated worker using the already public reference inputs. The tool keeps each result local and permits an individual JSON download. It uses the fixed scenario inputs, independent of edits in the current project. The original installation, visual aircraft and historical results remain unchanged. Select Short approach or a five-minute mission at 55°C with 30% or 60% relative humidity. Use 5655 for cold-pack margin or 594 for a hot flight. The proposed installation has no assembled mechanical model. All release decisions remain on HOLD.

The materials CSV contains aggregate counts. The native CAD marks the 58 allocations as traced and flags material conflicts for review. Budget provenance does not establish an alloy or actual weight. Unresolved labels and density disagreements require traceable measurements. The ground evidence template starts blank. The reference driver bundle permits fresh offline verification, including reproduction of the AVL discrepancy. See [propulsion methods](propulsion/README.md) and [OpenFOAM results](tests/SST.md).

~~~sh
python3 -B release114/tests/style_parity.py ../studio113 ../studio114 --browser /path/to/chromium
python3 -B release114/tests/twin_browser.py ../studio114
node release114/tests/twin_cases.cjs ../studio114
python3 -B release114/tests/native_step.py ../studio114
python3 -B release114/tests/offline_status.py ../studio114 --browser /path/to/chromium
~~~

For native STEP, the Python verification fixture uses CadQuery. The website reads the uploaded STEP assembly locally with the existing OpenCascade kernel. The flight study still needs explicit mass properties, aerodynamic inputs and component roles.

If a Survey stylesheet request fails, the retry creates a new stylesheet link. The panel stays hidden until a successful stylesheet load. The browser regression interrupts two requests before recovery. For a same-mesh continuation of a stalled block solve, see [SST recovery](tests/SST-recovery.md).

## Studio 114.6

Use the original 113 ZIP and the two display assets from the engineering archive in the directory supplied to `--cad`. Both display asset hashes are pinned in twin116.py. The legacy build command looks for these in a sibling XR116 directory. It intentionally fails if an input is missing or from another revision.

~~~sh
python3 -B release114/assemble.py ../SWORT-FlightTrace-113.zip ../studio116 --cad ../XR116 --zip ../FlightTrace-114.6-Pages.zip
node release114/tests/thermal116.cjs ../studio116
CHROMIUM_PATH=/path/to/chromium python3 -B release114/tests/twin_geometry.py ../studio116
~~~

The XR workspace opens the editable reference. **Twin CAD** opens an independent 337-part inspection assembly and **Back to XR** restores the edit session. The study supports measurement, sections, visibility, explode, individual STL and assembly STL. The study view does not overwrite edits, claim a measured mass, or forward this geometry to the reference flight deck. A direct link is available at /studio?projects=1&xr=23&twin=1.

The twin uses the revised longitudinal comparison under Verify → Performance. Turning off the modeled drag benefit still assumes a 14 W/K pack link. These two quantities require independent measurements. The hot run, the separate sustained demand check and the powered stability screen have different criteria. The 114.5 section above describes the earlier revision. The Mason workshop now draws its dimensional trainer with clearer sections and hardware envelopes. Estimated profiles and hardware shapes are illustrative. All release decisions remain on HOLD.
