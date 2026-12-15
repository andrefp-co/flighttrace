# FlightTrace browser workbenches

Open [FreeCAD](https://andrefp-co.github.io/flighttrace/?desk=freecad#cad) or [KiCad](https://andrefp-co.github.io/flighttrace/?desk=kicad#pcb) in a current desktop Chrome or Edge browser on Windows. No installation or terminal is needed. Allow site storage and service workers. The first launch saves the studio project and reloads the page to enable shared memory. Back up unsaved recordings first. The browser ports depend on their hosts, connectivity and available memory. Desktop add-ons, workbenches, libraries and peripheral support can differ.

Use the top strip to switch editors or return to **Studio**. Switching within the same page keeps both sessions alive. Opening a different page, including Log analysis or Research, ends the session.

## FreeCAD

![FreeCAD with a FlightTrace extrusion](images/browser-freecad.jpg)

1. Select a plain extruded sketch in CAD and choose **FreeCAD** to open a copy in local coordinates. With no eligible sketch, choose **Start FreeCAD** and create or open a document. The initial application download is about 115 MB.
2. Edit the geometry. Leave the desired solid visible. The active document saves every 20 seconds while visible and on switching away. **Sync now** requests a save. Wait for the assembly confirmation in the footer before leaving.
3. Return to CAD. **FreeCAD · linked solid** is a mesh in metres. Subsequent changes update the same part. The original sketch remains separate. Set the linked part's mass and role yourself and check for duplicate geometry before simulating. Assembly transforms stay in FlightTrace.

One active document per link. Changing active documents can replace the saved copy. The editable FCStd is held in IndexedDB on this device and origin. JSON and project snapshots contain the link and synced geometry, not an archive of the editable document. Back up the FCStd separately before clearing storage or switching computers. A saved document can have a pending mesh update, for example above 40,000 triangles or during an unfinished sketch. FlightTrace does not propagate mesh edits back to the feature tree.

## KiCad

![KiCad PCB Editor with the PCBJam demo board inside FlightTrace](images/browser-kicad.jpg)

Choose a PCBJam project, then its schematic or board editor. For a first run, select **Demo Board**, **Open in PCB Editor**, then **Download & open** to load the browser package. **Download the project ZIP from PCBJam before leaving or refreshing.** The isolated session is temporary. The editor is independent of the selected FlightTrace project, even when the studio title changes. There is no automatic transfer of nets, boards or simulation models. The FlightTrace PCB tab remains a separate editor.

## Board Link

[Open Board Link](https://andrefp-co.github.io/flighttrace/?desk=board#cad) and choose **Try RLC board** for an example. Select a pad to inspect its component. Search by reference, value, footprint or net. XY coordinates are in millimetres from the upper left of the board bounds, viewed from above.

- **Open PCB / ZIP** previews one KiCad board, including a downloaded PCBJam project. Choose **Mount in CAD** to persist the preview and geometry with the project. The source file stays unchanged.
- **Link local file** uses the browser's file picker where supported. After mounting, FlightTrace checks the selected file every three seconds while the page is visible. A changed modification time or file size triggers a refresh. Overwrite the same file to update the CAD part. A new download with a different filename needs a new link. File access ends on reload or project switch. The last mounted snapshot stays in CAD.
- Select the part in CAD and choose **Board Link** to review the watch status, stop watching or replace the linked board. One external board slot per assembly. Updates preserve position, rotation and assigned mass. A read or parsing failure pauses the watch. Select the corrected file again to resume.

This is a one-way packaging preview. The board uses a rectangular bounding box around straight Edge.Cuts geometry. Components use axis-aligned pad envelopes with a nominal 1 mm height on the corresponding face. Parts without pads have no envelope. Cutouts, curved outlines, detailed packages, exact custom pads, copper zones, vias and electrical behavior are outside this preview. Do not use it for clearance sign-off, fabrication or mass estimates. Assign measured mass in CAD. Nets in the inspector are labels from the file, independent of the FlightTrace bus simulation.

Limits include 12 MiB per board, 64 MB per archive, 1,500 footprints, 12,000 pads, 20,000 straight tracks and the existing assembly triangle limit. Large projects may exceed browser autosave capacity. Export JSON if saving fails.

## Data and credits

[FreeCAD Web by Virtastic](https://freecad.virtastic.app/) and [PCBJam](https://demo.pcbjam.com/) are external applications running in frames. Their hosts receive normal network requests. The FreeCAD frame receives the selected sketch copy or saved document when opened. Files opened inside the editors are accessible to those applications. Check provider terms and data handling before sharing sensitive designs. FlightTrace does not host the editor binaries.

**Libraries** searches local reference indexes, loaded on demand, and saves up to 100 references per project. These previews omit details such as custom pad outlines. Confirm the actual pin mapping, footprint and part ratings before fabrication. References do not place devices or include 3D packages or simulation models.

- KiCad Library Team and contributors, [symbols](https://gitlab.com/kicad/libraries/kicad-symbols) and [footprints](https://gitlab.com/kicad/libraries/kicad-footprints). KiCad 10 library data adapted to compressed JSON by [catalog.py](../tools/catalog.py). The 22,911 symbol references include available pin records, inheritance and footprint links. The 15,468 footprint references include nominal pad data. Both indexes retain [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) with the [KiCad library exception](https://www.kicad.org/libraries/license/).
- 119 names and numeric densities from [FreeCAD standard materials](https://github.com/FreeCAD/FreeCAD/tree/main/src/Mod/Material), in kg/m³. Original cards credit Bernd Hahnebach, DaviKaur, David Carter, Juergen Riegel, M. Münch, Mandeep Singh, Przemo Firszt, Uwe Stöhr, Yorik van Havre, vlk and FreeCAD contributors. See individual cards for terms including [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), GPL and LGPL. Only reference facts are indexed.
