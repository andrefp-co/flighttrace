# Local engines in FlightTrace

Use FlightTrace's CAD and PCB editors to operate FreeCAD, KiCad and ngspice without exporting a file between edits. The desktop window systems run separately. External project files are not watched. The browser project is the source of truth.

## Start on your computer

[Download FlightTrace](https://github.com/andrefp-co/flighttrace/archive/refs/heads/main.zip), extract it and open a terminal in the directory containing package.json. Use Node.js 22 or newer. For the native functions, install the engines below. No npm dependencies are needed for these commands.

| Engine | Needed for | How FlightTrace finds it |
| --- | --- | --- |
| [FreeCAD](https://github.com/FreeCAD/FreeCAD) | Native solid construction, cuts, fillets, chamfers and measurements | A Python interpreter that can import FreeCAD and Part. Set PYTHON to the matching executable and PYTHONPATH to the module directory if needed. |
| [KiCad](https://github.com/KiCad/kicad-source-mirror) | Schematic and board plots, ERC, DRC and parity | kicad-cli 10 on PATH or set KICAD_CLI to its executable |
| [ngspice](https://ngspice.sourceforge.io/) | Independent pulse simulation | ngspice on PATH or set NGSPICE to its executable |

Run the optional check for all three engines, then start the studio.

```sh
npm run verify:studio
npm run studio
```

Keep the terminal open. Choose one way to work.

- **Existing project on GitHub Pages.** Open [PCB](https://andrefp-co.github.io/flighttrace/#pcb) → **KiCad + SPICE → Engines**, or [CAD](https://andrefp-co.github.io/flighttrace/#cad) → **Engines**. Paste the key printed by the terminal into the pairing field. Allow loopback access if your browser asks. The key stays in memory for this tab. Reloading disconnects it. Only pair the published FlightTrace app. Keep the key private.
- **Local project.** Open [the local studio](http://127.0.0.1:8790/#cad). The local page automatically selects native mode. If only some solvers are installed, choose **Engines → Use browser solver** to return to browser geometry. The local address and GitHub Pages have separate browser storage. To switch origins, use Export and Open project once.

The server binds to 127.0.0.1. Hosted pairing uses port 8790 and requires a browser that permits local network requests. Stop the server with Ctrl+C to invalidate the pairing key. Solves use temporary directories removed after each job. Do not expose this development server through a public proxy.

The integration was tested on Linux with FreeCAD 1.0.0, KiCad 10.0.8 and ngspice. Debian installations with /usr/lib/freecad/lib/FreeCAD.so use system Python by default. On Windows, set the following PowerShell variables as needed, replacing example paths with the installed executables. Windows support has not been verified here.

```powershell
$env:PYTHON = 'C:\path\to\FreeCAD\bin\python.exe'
$env:KICAD_CLI = 'C:\path\to\KiCad\bin\kicad-cli.exe'
$env:NGSPICE = 'C:\path\to\ngspice.exe'
npm run verify:studio
npm run studio
```

## Mechanical workflow

1. In CAD choose **Sketch / Extrude → Rectangle**. Try 100 × 60 mm, depth 20 mm. Under **Solid features** choose **Fillet** and enter 5 mm.
2. The native preview returns volume and surface area. **Extrude** installs the FreeCAD tessellation in the assembly. Select the part and choose **Edit sketch / depth** to rebuild it in place. Signing the depth negative reverses the extrusion.
3. Only outer edges parallel to the extrusion direction are treated. The cuts remain through holes. The standalone macro and empty KiCad outline exports require sharp corners. DXF contains the original construction loops.
4. Browser mode supports convex corner treatments up to 32 vertices with conservative clearance limits. In native mode the 2D drawing may retain construction lines for complex profiles. Check the rebuilt solid. Volume and area describe the original unscaled feature. Assembly mass and downstream studies use the mesh.

## Electrical workflow

1. In PCB choose **KiCad + SPICE**. Select a component on the copper or schematic view, edit its value in Selection and choose **Apply and solve**. Drag a footprint on Copper to change its placement. Use **2×** to zoom. Use the standard PCB editor to wire terminals and rotate components.
2. The active view regenerates the native plots and runs electrical rules, layout checks, schematic parity and a transient simulation after edits. Pick a net and hover over the chart. White is ngspice and gold is the browser solver. RMS uses linear interpolation onto browser sample times. The browser solver remains the source of the accessory power estimate.
3. Use **Mount in CAD** once per board. A new placement that passes FlightTrace's basic checks updates the mounted envelope while keeping its transform and ID. Finish or cancel an open sketch to release deferred updates. The mount check is independent of KiCad results. Inspect violations separately. A draft or failed route preserves the last mounted geometry.
4. CAD relocation also changes the electrical route estimate when you choose **CAD origin** for the feed and reopen Electrical. Applying a CAD revision to Flight is still explicit. A board represents one accessory. Its mass must be assigned separately.

The RLC and diode editor supports one buffered pulse input with up to 11 passive or diode elements. KiCad checks use project-local generic footprints. No native file watcher, arbitrary desktop schematic import, automatic PCB fit to a custom enclosure, or external desktop edit merging is included. Native results are recomputed on demand. Save and back up project JSON to retain the editable data and meshes.

## Checks

On the default RC example, ngspice predicted 4.52688 V at 5 ms with R1 at 1 kΩ and 3.95922 V with R1 at 2 kΩ. The test checks both against the ideal RC response, inspects both KiCad views and rule reports, and checks FreeCAD volumes for three corner treatments on a plate with a 20 mm through hole. These checks cover the fixtures only.
