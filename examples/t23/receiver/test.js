/* Run with Node.js and a C99 compiler available as cc or $CC. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const os = require('node:os');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {create, encode, demo} = require('./telemetry.js');
process.chdir(__dirname);
const d = demo();
const browser = {};
vm.runInNewContext(fs.readFileSync('telemetry.js', 'utf8'), browser);
assert.equal(JSON.stringify(browser.XRTelemetry.demo()), JSON.stringify(d));
assert.equal(fs.readFileSync('trace.csv', 'utf8'),
  [Object.keys(d[0]), ...d.map(r => Object.values(r))].join('\n') + '\n');
assert.equal(fs.readFileSync('bench.txt', 'utf8'),
  d.map(r => (r.ms + ' ' + r.hex).trim()).join('\n') + '\n');
assert.deepEqual(d.filter(r => r.health === 'STALE').map(r => r.ms), [4600,4800]);
assert.deepEqual(d.map(r=>r.health).filter((x,i,a)=>!i||x!==a[i-1]),
  ['STARTUP','OK','WARM','HOT','WARM','LOW BUS','OK','STALE','OK']);
assert.equal(d[5].sequence, 255);
assert.equal(d[5].ageMs, 200);
assert.equal(d[6].dropped, 1);
assert.equal(d[7].errors, 2);
assert.equal(d[9].timeouts, 1);
assert.equal(d[10].dropped, 2);
assert.equal(d[29].good, 19);
assert.equal(d[29].dropped, 2);
assert.throws(() => encode(256, 20, 3.3), RangeError);
assert.throws(() => encode(0, -41, 3.3), RangeError);
assert.throws(() => encode(0, 20, NaN), RangeError);
const r = create();
r.snapshot(200);
assert.throws(() => r.snapshot(199), RangeError);
assert.throws(() => r.feed([256], 201), RangeError);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't23-'));
const exe = path.join(dir, process.platform === 'win32' ? 'demo.exe' : 'demo');
let tests = 0;
function match(lines) {
  const rx = create();
  const input = lines.map(([ms, bytes]) => [ms >>> 0,
    ...Array.from(bytes, b => b.toString(16).padStart(2,'0'))].join(' ')).join('\n') + '\n';
  const output = cp.execFileSync(exe, [], {input, encoding:'utf8', maxBuffer:8*1024*1024});
  const values = output.trim().split(/\r?\n/).slice(1);
  assert.equal(values.length, lines.length);
  lines.forEach(([ms,bytes], i) => {
    const s = rx.feed(bytes, ms);
    const expected = [ms >>> 0, s.health,
      s.tempC === null ? null : Math.round(s.tempC*100),
      s.busV === null ? null : Math.round(s.busV*1000),
      s.sequence, s.ageMs, s.good, s.errors, s.dropped, s.timeouts].join(',');
    assert.equal(values[i], expected);
    tests++;
  });
  return rx.snapshot(lines.at(-1)[0]);
}
try {
  cp.execFileSync(process.env.CC || 'cc',
    ['-std=c99','-pedantic','-Wall','-Wextra','-Werror','telemetry.c','demo.c','-o',exe]);
  match(d.map(row => [row.ms, row.hex ? row.hex.split(' ').map(h => parseInt(h,16)) : []]));
  const f=encode(255,-40,3.3), g=encode(0,125,3.1);
  for (let i=1; i<f.length; i++) {
    const s=match([[0,f.slice(0,i)],[119,f.slice(i)],[120,g]]);
    assert.equal(s.good,2);
    assert.equal(s.dropped,0);
    const expired=match([[0,f.slice(0,i)],[120,f.slice(i)]]);
    assert.equal(expired.timeouts,1);
    assert.equal(expired.good,0);
  }
  for(let i=0; i<72; i++) {
    const damaged=f.slice();
    damaged[i>>3] ^= 1<<(i%8);
    const s=match([[0,damaged],[10,g]]);
    assert.equal(s.good,1);
    assert.equal(s.sequence,0);
  }
  const combined = match([[0,[...f.slice(0,5),...g]],[100,[...f,...g]]]);
  assert.equal(combined.good,1);
  assert.equal(combined.errors,3);
  const m=2**32;
  const stale=match([[m-50,f],[m+949,[]],[m+950,[]]]);
  assert.equal(stale.health,'STALE');
  assert.equal(match([[0,encode(1,55,3.100)]]).health,'WARM');
  assert.equal(match([[0,encode(1,70,3.000)]]).health,'HOT');
  let seed=1234567, ms=0;
  function random(n) { seed=(Math.imul(1664525,seed)+1013904223)>>>0; return Math.floor(n*seed/2**32); }
  const batch=[];
  for (let i=0;i<4000;i++) {
    const packet=Array.from(encode(i%256, (random(16501)-4000)/100, random(3601)/1000));
    if (random(5)===0) packet[random(9)] ^= 1 << random(8);
    if (random(4)===0) packet.splice(random(9));
    const bytes=[...Array.from({length:random(6)},()=>random(256)), ...packet];
    ms+=random(4)===0?random(1600):random(80);
    batch.push([ms,bytes]);
  }
  match(batch);
  console.log('PASS: '+tests+' matched C and JavaScript states, browser replay, fixtures and API checks.');
} finally {
  fs.rmSync(dir, {recursive:true, force:true});
}
