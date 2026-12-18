# SWORT FlightTrace | Desktop simulation

[Verify the release](RELEASE.md) before opening a binary. Extract the archive. Windows x64 users can open flighttrace.exe. On Linux x64 run ./flighttrace from the extracted directory. If your archive manager dropped the executable bit, use chmod +x flighttrace. The application has no Windows publisher certificate and needs a browser, no admin access or separate Python or Node install. There is no auto-update service.

The program serves its embedded studio at http://127.0.0.1:17441/hub.html and tries to open that address. If no browser opens, use the address manually. Keep the terminal open. Ctrl+C stops the local server. The launcher serves packaged assets read-only. No command endpoint, hardware connection or arbitrary file access is exposed. Your browser stores the local project under this address. To move a project between GitHub Pages and your computer, export it and open the JSON on the other site.

The simulation terminal and core studio work from local files. Flight deck, remote terrain, STEP kernel downloads, remote editors and cloud resources can require a network connection or additional software. All third-party notices in the package are accessible on the local server under /docs/, /vendor/ and /brand/ by filename.

## Flight computer

Use Simulation > Flight computer, Ctrl + backtick, or the console link. Run the 60 s example, then choose Scope to inspect two channels, CSV to download samples, or Log analysis to open the recorded telemetry. Save run downloads the model snapshot, timestamped target changes and final tick. Open run replays the inputs without replacing the studio design. Project downloads the studio project separately. Save before leaving or reloading the page. Detach moves this console to its own window. Dock returns it to the studio.

The fixed step is 20 ms of simulated time. Live mode can fall behind and pauses on long timer gaps. The recording limit is 600 simulated seconds. Use run or step while paused for repeatable results. Commands refer to SI units except bank in degrees.

```text
help
ls
set altitude 3180
set speed 56
set bank 20
run 60
status
record
export
open cad
```

Start with demo to replace the current simulation with a 50 m climb and 20 degree bank based on the current Flight parameters. Reset reads the applied Flight model again. Apply CAD changes to Flight before resetting. The green trace shows simulated measurements and amber is the requested target. The terminal only understands FlightTrace commands.

This is a desktop simulation using the existing light aircraft point-mass model with a virtual feedback loop, idealized measurements and a zero-elevation surface. There is no terrain avoidance, hardware timing, sensor or actuator interface. It is unsuitable for operating aircraft or validating airworthiness.

## Native commands

Run flighttrace verify for embedded-file integrity checks. Use flighttrace serve to start without opening a browser. The native compare command reads an aligned CSV and returns sample count, bias, mean absolute error, root mean square error and largest absolute difference as JSON. Errors use first column minus second column. Use the same units and independently synchronize external measurements before comparing.

```sh
./flighttrace compare flight-computer.csv altitude_m target_altitude_m
```

In Windows PowerShell use .\flighttrace.exe in place of ./flighttrace. Comparing virtual output to the target measures tracking, not physical accuracy. Independent hardware validation requires a separate measurement dataset.

## Building

With Python 3.9+ and Go 1.23+ available, run `python3 portable/build.py --unsigned-local` from a clean checkout only for local testing. See [release verification](RELEASE.md) before distributing a release. This creates Windows and Linux x64 archives under portable/out. The Go build embeds web.zip. Never put private files in the packaged asset directories.
