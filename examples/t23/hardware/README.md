# SWORT T23 • Passive UART monitor

Open **T23.kicad_pro** with KiCad 10 for the editable schematic and 36 × 22 mm two-layer layout. T23-schematic.pdf, the two copper SVGs and T23-preview.png provide separate views. The preview is a bare-board render. Both SVGs look down from above.

This original teaching circuit links a synthetic 3.3 V bench source and a separate external receiver. It contains no processor, programming interface, radio, regulator, aircraft interface or USB path. The receiver runs any parser. **Design study only. No fabrication, live power, aircraft connection or flight release.**

| Point | Net | Intended function |
|---|---|---|
| J1.1 | SOURCE_TX | Synthetic UART source into R1, 1 kΩ |
| J1.2, J2.2, TP2 | GND | Common reference |
| J2.1, TP1 | RX_TAP | Downstream of R1, intended for a high-impedance RX input |
| J2.3 | VIO_3V3 | External receiver supply for C1 (100 nF) and R2 (1 kΩ) |
| R2.1, D1.2 | LED_A | Red LED anode, with D1.1 cathode at ground |

D1 indicates supply presence only. J1 carries no supply. The ports share ground and R1 conducts in either direction. An output mistakenly assigned at J2 could drive J1. A powered transmitter could inject current into an unpowered receiver through input clamps. No level conversion, isolation, reverse protection or surge protection is present. Header orientation, component ratings, current injection, sequencing and actual input thresholds remain unresolved. Use the synthetic software exercise only.

## Evidence

KiCad 10.0.8 returned zero ERC and DRC violations, unconnected pads and schematic parity issues. See erc.txt and drc.txt for default ignored categories. The checks cover the file design. No physical board was tested.

verify.py compares the KiCad-generated XML netlist, saved PCB, a separate expected pin map and the T23.json drawing. All 8 footprints, 15 pads, 5 connected nets and 16 track segments match. The graph joins layers only at drilled pads. 342 different-net copper box pairs on common layers gave at least 0.575 mm separation. Copper to edge was at least 2.65 mm. These bounds use unrotated pads and axis-aligned boxes around full-width straight segments. The study thresholds were 0.2 and 0.5 mm respectively. See checks.json and pins.csv. The drawing origin is the top left at KiCad (100, 80) mm, with positive y down. Local schematic net names omit their leading slash in JSON.

## Limits from the component model

At 115200 baud with a 1010 Ω R1, 100 Ω source and 100 pF effective receiver load, an ideal edge reaches 70% after 134 ns. At 2 nF this stretches to 2.67 µs, exceeding the selected quarter-bit budget of 2.17 µs. In timing.csv, 32 of 80 scenarios exceed this budget. The model uses −ln(0.3) × (R1 + source resistance) × input capacitance, excluding cable reflections, input bias and clock error. C1 is on the supply. For ±5% supply, ±1% R2 and assumed LED forward drop 1.7–2.2 V, indicator.csv predicts 0.93–1.78 mA across 18 cases.

## Reproduction

In a working copy, run `sh check.sh` to regenerate the exports, reports and numerical screens. This uses KiCad 10 CLI, Debian /usr/bin/python3 with pcbnew and the KiCad symbol and footprint libraries under /usr/share/kicad. The netlist export strips the local source directory. Optional `sh render.sh` regenerates the preview. Installed 3D libraries may add components.

To rebuild the native files in a disposable copy, run `/usr/bin/python3 board.py` then `/usr/bin/python3 schema.py`, followed by `sh check.sh`. Generators overwrite edits. Native symbol and footprint geometry comes from the standard KiCad libraries.
