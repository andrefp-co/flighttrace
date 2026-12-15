# Board review

[Open the active board](https://andrefp-co.github.io/flighttrace/?v=46&desk=assembly#electrical) or choose **Board review** in Schematic or PCB. Resolve incomplete drafts first. Each FlightTrace board has its own review settings. The review uses the internal layout. External Board Link designs remain separate.

![Board review on the two-rail example](images/board-review.png)

## Inspect a design

1. In Schematic, select a finding under **Design checks** to jump to its component. The editor checks open pins, two pins on one net, single-component nets, shared voltage-source outputs and missing paths to common return. The path check is topological. It does not establish DC bias or check device ratings.
2. In Board review, replace the example limits with your fabricator's requirements in millimetres. Select a row to highlight the features setting its minimum. Markers show feature locations. The measured distance accounts for feature radii. Comparisons use unrounded values.
3. Select a net, footprint or assembly reference to cross-check pad numbering. A white ring identifies pin 1. Coordinates use a top view with origin at the lower left. The fitted checkbox records manual assembly progress. It does not remove components from the netlist, simulation or purchasing list.
4. Enter a manufacturer and orderable part number. The application does not verify stock, ratings, package fit or vendor identity. Changing the electrical specification clears the assignment. Moving or reconnecting an unchanged component preserves its source and clears its fitted status.
5. **Review ZIP** combines the board's existing prototype files with a grouped purchasing list, placement table, rule measurements in JSON and assembly notes. It is blocked on failed geometry limits, missing copper connections and existing build errors. Rating warnings and missing sources remain visible for review. Individual legacy exports keep their existing checks.

Placement coordinates are pad midpoints. Angles increase counterclockwise from positive X along pin 1 to pin 2. A diode starts at its cathode. Confirm the centroid, orientation and origin required by the assembly house.

## Measurement model

The review evaluates the rectangular prototype outline, round 1.8 mm through-hole pads, 1 mm plated drills, 1.94 mm mask openings and 0.32 mm orthogonal traces. It measures minimum copper separation on each shared layer, copper to board edge, drill spacing, track width, annular ring and mask web. It reconstructs connected groups from overlapping same-net copper. Plated pads bridge layers. Opposite-face tracks may cross.

These are nominal, pre-export checks. No reconstruction of plotted Gerbers, copper pours, creepage, drill wander, soldering process, assembly collision or high-speed signal integrity is included. Confirm artwork, fabrication tolerances and footprints independently.

## Design references

The workflow was informed by a review of LibrePCB at revision 886905658c111bbb78fee8e58dfa82ad8e955fc3. FlightTrace implements its own geometry and reporting logic. The reference areas were [electrical checks](https://github.com/LibrePCB/LibrePCB/blob/886905658c111bbb78fee8e58dfa82ad8e955fc3/libs/librepcb/core/project/erc/electricalrulecheck.cpp), [layout checks](https://github.com/LibrePCB/LibrePCB/blob/886905658c111bbb78fee8e58dfa82ad8e955fc3/libs/librepcb/core/project/board/drc/boarddesignrulecheck.cpp), [interactive assembly](https://github.com/LibrePCB/LibrePCB/blob/886905658c111bbb78fee8e58dfa82ad8e955fc3/libs/librepcb/core/project/board/boardinteractivehtmlbomgenerator.cpp) and [placement](https://github.com/LibrePCB/LibrePCB/blob/886905658c111bbb78fee8e58dfa82ad8e955fc3/libs/librepcb/core/project/board/boardpickplacegenerator.cpp).
