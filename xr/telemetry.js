/* SWORT T23 bench receiver companion. Synthetic data only. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XRTelemetry = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const START = 0xA5, SYNC = 0x5A, SIZE = 9;
  function check(bytes) {
    let sum = 0;
    for (const byte of bytes) {
      sum ^= byte;
      for (let i = 0; i < 8; i++) sum = ((sum << 1) ^ ((sum & 128) ? 7 : 0)) & 255;
    }
    return sum;
  }
  function within(n, lo, hi) {
    if (!Number.isSafeInteger(n) || n < lo || n > hi) throw new RangeError('Integer outside permitted range');
    return n;
  }
  // Local fixtures only. No UART, Web Serial or network writes.
  function encode(sequence, tempC, busV) {
    const seq = within(sequence, 0, 255);
    if (!Number.isFinite(tempC) || !Number.isFinite(busV)) throw new RangeError('Invalid reading');
    const t = within(Math.round(tempC * 100), -4000, 12500);
    const v = within(Math.round(busV * 1000), 0, 3600);
    const data = Uint8Array.of(1, seq, t, t >> 8, v, v >> 8);
    return Uint8Array.of(START, SYNC, ...data, check(data));
  }
  function create() {
    let buf = [], now = 0, lastByte = 0, accepted = null;
    let tempC = null, busV = null, sequence = null;
    let good = 0, errors = 0, dropped = 0, timeouts = 0;
    function advance(ms) {
      now = within(ms, now, Number.MAX_SAFE_INTEGER);
      if (buf.length && now - lastByte >= 120) { buf = []; timeouts++; }
    }
    function snapshot(ms) {
      advance(ms);
      const ageMs = accepted === null ? null : now - accepted;
      const health = ageMs === null ? 'STARTUP' : ageMs >= 1000 ? 'STALE' :
        tempC >= 70 ? 'HOT' : busV < 3.10 ? 'LOW BUS' : tempC >= 55 ? 'WARM' : 'OK';
      return {health, tempC, busV, sequence, ageMs, good, errors, dropped, timeouts};
    }
    function feed(bytes, ms) {
      advance(ms);
      for (const byte of bytes) {
        lastByte = now;
        buf.push(within(byte, 0, 255));
        while (buf.length && (buf[0] !== START || (buf.length > 1 && buf[1] !== SYNC))) buf.shift();
        if (buf.length < SIZE) continue;
        const t = (buf[4] | (buf[5] << 8)) << 16 >> 16;
        const v = buf[6] | (buf[7] << 8);
        const gap = sequence === null ? 1 : (buf[3] - sequence + 256) % 256;
        if (buf[2] !== 1 || check(buf.slice(2, 8)) !== buf[8] ||
            t < -4000 || t > 12500 || v > 3600) {
          errors++;
          buf.shift();
          while (buf.length && (buf[0] !== START || (buf.length > 1 && buf[1] !== SYNC))) buf.shift();
          continue;
        }
        if (accepted !== null && now - accepted < 1000 && (gap === 0 || gap > 127)) errors++;
        else {
          if (accepted !== null && now - accepted < 1000) dropped += gap - 1;
          good++;
          accepted = now;
          tempC = t / 100;
          busV = v / 1000;
          sequence = buf[3];
        }
        buf = [];
      }
      return snapshot(ms);
    }
    return Object.freeze({feed, snapshot});
  }
  function demo() {
    const rx = create(), rows = [];
    function tick(scenario, bytes = []) {
      const ms = rows.length * 200;
      const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(' ').toUpperCase();
      rows.push({ms, scenario, hex, ...rx.feed(bytes, ms)});
    }
    tick('Waiting for data');
    tick('First sample', encode(252, 26.50, 3.301));
    tick('Noise before frame', [0, 255, 165, ...encode(253, 26.75, 3.299)]);
    tick('Nominal', encode(254, 26.90, 3.298));
    tick('Nominal', encode(255, 27.12, 3.300));
    const corrupt = encode(0, 27.20, 3.301);
    corrupt[4] ^= 0x10;
    tick('CRC mismatch', corrupt);
    tick('Sequence gap', encode(1, 27.30, 3.298));
    tick('Duplicate rejected', encode(1, 27.30, 3.298));
    tick('Truncated frame', encode(2, 28.00, 3.297).slice(0, 5));
    tick('Partial frame expires');
    tick('Stream resumes', encode(3, 30.00, 3.295));
    tick('Temperature ramp', encode(4, 46.00, 3.292));
    tick('Warm threshold', encode(5, 55.00, 3.280));
    tick('Temperature ramp', encode(6, 63.50, 3.278));
    tick('Hot threshold', encode(7, 70.00, 3.265));
    tick('Cooling', encode(8, 58.90, 3.220));
    tick('Low rail', encode(9, 44.00, 3.081));
    tick('Low rail', encode(10, 32.00, 2.983));
    tick('Rail restored', encode(11, 29.50, 3.300));
    for (let i = 0; i < 6; i++) tick('Link silent');
    tick('Reacquired', encode(18, 28.54, 3.293));
    tick('Nominal', encode(19, 28.31, 3.299));
    tick('Nominal', encode(20, 28.07, 3.301));
    tick('Nominal', encode(21, 28.12, 3.298));
    tick('Nominal', encode(22, 28.11, 3.300));
    return rows;
  }
  return Object.freeze({create, encode, demo});
});
