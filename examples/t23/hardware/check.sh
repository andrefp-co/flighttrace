#!/bin/sh
set -eu
cd "$(dirname "$0")"
export KICAD10_FOOTPRINT_DIR=/usr/share/kicad/footprints KICAD10_SYMBOL_DIR=/usr/share/kicad/symbols
kicad-cli version
kicad-cli sch erc --exit-code-violations --severity-all -o erc.txt T23.kicad_sch
kicad-cli pcb drc --exit-code-violations --all-track-errors --schematic-parity -o drc.txt T23.kicad_pcb
kicad-cli sch export netlist --format kicadxml -o T23.xml T23.kicad_sch
kicad-cli sch export pdf -o T23-schematic.pdf T23.kicad_sch
kicad-cli pcb export svg --mode-single --layers F.Cu,F.Silkscreen,Edge.Cuts --page-size-mode 2 --exclude-drawing-sheet -o T23-front.svg T23.kicad_pcb
/usr/bin/python3 verify.py
kicad-cli pcb export svg --mode-single --layers B.Cu,Edge.Cuts --page-size-mode 2 --exclude-drawing-sheet -o T23-back.svg T23.kicad_pcb
/usr/bin/python3 margins.py
