# XR twin study at 45 A, revision 114.5

The original 5,832 XR113 short-approach cases were recomputed from the scenario inputs. Every one of the first 35 columns matched the published archive exactly. The release therefore retains the original rows. The comparison worker evaluates the proposed installation locally when requested. No per-case study outputs for the proposal are bundled.

## Model differences

The proposed propulsion system uses two 11 × 7 inch propellers in place of the fan. Motor, mounts, propellers, routing, closeout controller and thermal allowances increase gross mass by 594 g. The last 18 g cover a provisional heater, cutoff and routing. Dihedral is 7°. Effective projected area per fin is 0.0092625 m². The model retains the fin mass and updates its center. An incremental 0.003 m² drag area is included. The wing station sweep adjustment changes from −66 to −155 mm with a 4° twist parameter. The native solver rebuilds the planform lattice. The span stays fixed. The model treats the change in sweep as mass-neutral, without reconstructing the distribution of wing material. The mechanical CAD, propeller clearance and mount strength are unverified. This is a design sensitivity calculation.

The [APC 11 × 7E computational file](https://www.apcprop.com/files/PER3_11x7E.dat) supplied the nondimensional performance curves. The input SHA-256 is f81055914654dd7f04a7fe337fb895f7332a9070813b368afcd8b048c9a17587. The file curve.json describes modeled paired speed, force and shaft power for interpolation, with SI units at 1.225 kg/m³. The worker interpolates versus advance ratio and speed of rotation. It builds a 0.25 m/s by 0.1 N map and rounds each thrust demand upward for power accounting. The map limits rotational speed to 13,000 rpm. The [AT3520 KV550](https://store.tmotor.com/product/at3520-long-shaft-fixed-wing-motor.html) model assumes 1.1 A idle, 31 mΩ winding resistance at 20°C, 85°C winding temperature, 95% ESC efficiency and 97% voltage utilization. The existing fan factor becomes an installed thrust factor. The command uses a 25 N static scale. The taper reference changes from 110 to 140 m/s and only scales the command. The propeller map and the independent electrical constraints still bound delivered force. The independent supply function limits actual thrust.

## Electrical and thermal accounting

Both vehicles use the same 6S, 79.92 Wh source, 20% reserve, 45 A total ceiling, 17.76 V floor, thermal derating and auxiliary loads. The twin limits commands to 43 A and holds an additional 0.22 V above the operating floor. The model has fixed winding temperature. It cannot determine motor thermal safety. A rejected trim has no transient peak current or voltage.

Short missions use dry air and initialize the pack at the lower of ambient and 35°C. Below 23°C the candidate simulates an additional 110 W ground load alongside the auxiliary loads. It uses 78% coupling to a lumped thermal mass, a 0.1 s step and a 240 s deadline. Preparation reduces available energy. The longest preparation was 120 seconds, and the highest total preparation cost was 7.142 Wh. This is idealized. Cold launch without preparation, local temperature gradients, aging, the proposed mass allowance and hardware cutoffs require independent tests.

## Controls and acceptance

The pitch schedule addresses climb and the level portion of the long mission, retaining the same 14° angle-of-attack trip. The approach uses 14.05 m/s with the existing density correction and a 1.40 m flare trigger. Climb feedback includes a continuous path error term near high-angle trim. The control law does not depend on case IDs. The design used the test matrix during development.

A joint short pass requires a completed roll, a positive distance below 120 m measured from the descending 10 m crossing, positive sink no higher than 0.35 m/s, at most 3 g, at least 3° elevon reserve and uninterrupted power within source bounds. The 5,832 short runs at 400 Hz passed, including the original 1,518 current-limited regressions and the 18 holds from the previous twin. Minimum pack voltage was 18.334 V. Longest stop was 118.168 m rounded upward. The 756 standard passive lateral checks had no growing modes. Four of 432 extended and 120 of 864 severe combinations still grew. Directional restoring authority decreased. Flight release remains on HOLD.

## Long mission

For the 486 original keys with 55°C ambient and 86.8 W payload output, the optional second argument is 30 or 60 percent relative humidity. The pack begins at 55°C. The model adjusts cooling and density for humidity. In addition to the short gates the worker requires a full 300 s level segment above 10 m with at least 285 s within 0.5 m of 12 m and 0.5 m/s of commanded speed simultaneously. The middle of the level segment uses 20 ms steps from 10 to 298 seconds. All other phases use 2.5 ms. Eighteen selected repeats at 2.5 ms throughout agreed in their classifications. This check does not bound integration error across the whole matrix.

At 30% RH, 448 of 486 met the joint criteria. At 60% RH, 395 of 486 did. Failures include tracking, recontact, trim and approach. A separate continuous climb power study lasted the full five minutes for 417 and 324 cases respectively. These simulations do not establish indefinite endurance or actual heat rejection.

Run the assembled worker with Node to recompute any scenario using the first nine CSV fields as numbers. The exported function accepts an array with the case ID, speed, ambient temperature, source resistance, load, installed factor, ballast, station and climb angle. The regression test in tests/twin_cases.cjs demonstrates this and checks the public scenario keys.
