# Density references

Use the measured component mass whenever it is available. The two original prepreg entries estimate skin mass from area and plies. All other density choices use closed solid volume. Do not multiply an external envelope by bulk density when it represents empty space.

The 118 entries prefixed Ref come from the FreeCAD reference table shipped in data/materials.gz, excluding the default placeholder. The original eight material identifiers are unchanged. Four further solid entries align with the separate Studio candidate. Duplicate grades retain their original reference names and can have different density assumptions. These values carry no qualified strength, temperature or fatigue data.

The 15 study choices below include effective printed or assembly densities. They are editable design assumptions through material selection. No hardware, firmware or aircraft is connected.

| Study | kg/m³ | Basis |
|---|---:|---|
| LW-PLA · expanded 400 | 400 | Lower end of the colorFabb LW-PLA density range. Weigh a coupon with your wall count and process. |
| LW-PLA · XR 500 | 500 | Assumed effective density of the lightweight wing and nose shell. Check actual shell mass. |
| LW-PLA · expanded 650 | 650 | Intermediate foaming scenario. Weigh a coupon from the actual job. |
| PETG · XR 1150 | 1150 | Effective printed socket density. Solid PETG is a separate choice. |
| TPU · XR 1180 | 1180 | Assumed bumper density. Durometer, aging and impact energy absorption are unknown. |
| EPP · XR 60 | 60 | Expanded polypropylene insert. Model the foam core alone. Crush response needs separate evidence. |
| PA6-CF · 1170 | 1170 | PolyMide PA6-CF nominal density at 23 °C. Moisture, layer direction and porosity affect printed parts. |
| CFRP key · XR 1550 | 1550 | Solid equivalent for the wing joiner. Use the skin entries for a ply calculation. Layup and joint strength are unknown. |
| Composite gear · XR 1560 | 1560 | Equivalent material for the landing gear study. No laminate stiffness model. |
| Cellular seat · XR 700 | 700 | Assembly allowance for sandwich and bond. Do not also count the same adhesive mass. |
| Gear polymer · XR 1280 | 1280 | Reinforced polymer envelope. Verify the polymer and fiber content. |
| Foam tire · XR 180 | 180 | Equivalent tire density. Wheel compression needs a measured load curve. |
| Avionics shell · XR 1160 | 1160 | Equipment enclosure only. Use measured masses for electronic modules and wires. |
| Isolation pad · XR 720 | 720 | Indicative vibration pad density. No damping or isolation model. |
| Thermal pad · XR 1500 | 1500 | Interface mass allowance only. Thermal conductivity and compression are unknown. |

Review the [colorFabb LW-PLA data](https://colorfabb.com/media/datasheets/tds/colorfabb/TDS_E_ColorFabb_LW-PLA.pdf) for the range of foaming densities and [PolyMide PA6-CF data](https://polymaker.com/wp-content/uploads/lana-downloads/PolyMide_PA6_CF_TDS_V5.4.pdf) for the nominal density. Confirm each purchased grade and process separately.
