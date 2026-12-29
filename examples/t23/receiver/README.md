# SWORT T23 · passive telemetry receiver exercise

Replay a made-up sensor stream through two independent implementations of the same nine-byte packet format. The browser version and the C99 receiver decode bytes in memory. No device or network connection is required.

The T23 breakout has **no processor**. A synthetic 3.3 V UART source presents TX and ground at J1.1 and J1.2. The separate receiver sees RX_TAP at J2.1 with ground at J2.2. J2.3 is the receiver's 3.3 V indicator supply. Values in this example come entirely from the payload. The board measures neither temperature nor rail voltage. There is no transmit path from the receiver. This exercise contains no device deployment or control code.

## Run the example

From this directory, with a C99 compiler and Node.js 18 or newer, run the following.

```sh
cc -std=c99 -Wall -Wextra -pedantic telemetry.c demo.c -o replay
./replay < bench.txt
node test.js
```

The host demo reads a decimal millisecond timestamp and zero or more space-separated hexadecimal bytes per line. Its output uses centidegrees Celsius and millivolts. The matching trace.csv displays °C and volts. The tests use a temporary executable, compare C with JavaScript at 4,221 checkpoints, verify the browser global and check the saved trace. They cover split frames, all 72 single-bit flips, duplicates, resynchronization, time rollover, and a seeded 4,000-step stream with noise, delays and truncation.

In C, initialize one xr_receiver with xr_init, pass received chunks to xr_feed and call xr_health periodically even while the line is idle. Each chunk shares a uint32_t millisecond timestamp. Poll regularly so changes near a 32-bit wrap can be detected. The valid field is 0 before a sample, 1 while fresh and 2 while stale. Counter arithmetic is modulo 2³².

In a browser load telemetry.js and call XRTelemetry.demo() for all 30 rows. In Node use require('./telemetry.js'). The following calls operate on one independent parser.

```js
const rx = XRTelemetry.create();
const bytes = XRTelemetry.encode(254, 26.90, 3.298);
console.log(rx.feed(bytes.slice(0, 3), 0));
console.log(rx.feed(bytes.slice(3), 20));
console.log(rx.snapshot(1020));
```

Times are monotonic integer milliseconds. Both methods return health, tempC, busV, sequence, ageMs, good, errors, dropped and timeouts. Measurements, sequence and age are null at startup. Stale readings show the last accepted values. The fixture generator creates in-memory bytes only.

## Packet definition

| Offset | Bytes | Meaning |
|---|---:|---|
| 0–1 | 2 | Sync A5 5A |
| 2 | 1 | Version 01 |
| 3 | 1 | Sequence modulo 256 |
| 4–5 | 2 | Signed little-endian centidegrees Celsius, −4000 to 12500 |
| 6–7 | 2 | Unsigned little-endian millivolts, 0 to 3600 |
| 8 | 1 | CRC-8 over bytes 2–7, polynomial 0x07, start 0, no reflection or final XOR |

The CRC detects accidental corruption. It provides no authentication. Bad format, range, CRC, duplicate or backward sequence increments errors. Unframed noise is ignored. A valid sequence delta from 1 to 127 advances the stream and implies delta minus one dropped frames. A partial packet expires after 120 ms without a byte. A complete packet expires after 1,000 ms without an accepted update. On reacquisition the receiver starts a new sequence baseline because the length of the outage is unknown.

Display precedence is STARTUP, STALE, HOT at 70 °C or above, LOW BUS below 3.10 V, WARM at 55 °C or above, then OK. These thresholds are illustrative. They have no device protection function.

## Expected replay

The 5.8-second trace includes noise, a CRC failure at 1.0 s, a rejected duplicate at 1.4 s and a partial-frame timeout at 1.8 s. The artificial thermal ramp and low rail clear at 3.6 s. Silence triggers STALE at 4.6 s and reception resumes at 5.0 s. The final line has 19 accepted samples, 2 errors, 2 inferred missing frames and 1 partial timeout.
