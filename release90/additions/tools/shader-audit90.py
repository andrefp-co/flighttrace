"""Replay the Metal shader's integer expressions as desktop C++.
This test exercises the arithmetic with a regular host compiler. It cannot
exercise the Objective-C framework, GPU driver, MSL compiler or actual Metal.
Run only from a trusted checkout with c++ and Node available.
"""
import json
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
body = (ROOT / 'native/xr90.m').read_text().split('static NSString *kernel(void) {', 1)[1]
body = body.split('static int serve', 1)[0]
msl = ''.join(json.loads(x) for x in re.findall(r'@("(?:[^"\\]|\\.)*")', body))
code = msl.split('using namespace metal;', 1)[1]
code = code.replace('constant ', 'const ').replace('device ', '').replace('kernel ', '')
code = re.sub(r'\s*\[\[.*?\]\]', '', code)
source = """#include <stdint.h>
#include <stdio.h>
typedef uint32_t uint;
typedef uint16_t ushort;
#define min(a,b) ((a)<(b)?(a):(b))
#define max(a,b) ((a)>(b)?(a):(b))
""" + code + """
int main(void) {
  uint a[3], s[32];
  ushort out[1];
  if (fread(s,4,32,stdin)!=32) return 1;
  while (fread(a,4,3,stdin)==3) {
    xr90(a,s,out,0);
    if (fwrite(out,2,1,stdout)!=1) return 2;
  }
  return 0;
}
"""
driver = """
const S = require('./api/sections90.cjs'), M = require('./r14-mesh')
const assert = require('node:assert/strict')
function compare(y,s){
  const binary = a => Buffer.from(a.buffer,a.byteOffset,a.byteLength)
  const cmd = require('node:child_process').spawnSync(process.argv[1], [], {
    input:Buffer.concat([binary(s),binary(y)]), maxBuffer:3*1024*1024
  })
  assert.equal(cmd.status,0)
  assert.ok(binary(S.cpu(y,s)).equals(cmd.stdout))
  console.log('Host C++ interval parity in '+y.length/3+' triangles')
}
;(async()=>{
  const src = await M.load(), p = M.build(src,M.repairedEdits(src)), data = S.capture(p)
  assert.equal(data.triangles,520842)
  compare(data.y,S.standard())
  const v = new Uint32Array(3*750000)
  let state = 0x7618
  for (let i=0;i<v.length;i++) {
    state = (Math.imul(1664525,state)+1013904223)>>>0
    v[i] = (state & 0x7f800000)===0x7f800000 ? state & 0xff7fffff : state
  }
  v.set([0,-2147483648,1,0,0x80000001,0x80000000,0x3f800000,0x7f7fffff,0xff7fffff])
  const stations = Float32Array.from([
    -3e38,-1e30,-1e24,-1e16,-1e10,-1e4,-1,-1e-4,-1e-9,-1e-14,-1e-19,-1e-24,
    -1e-28,-1e-34,-1e-40,-(2**-149),-0,2**-149,1e-40,1e-34,1e-28,1e-24,1e-19,
    1e-14,1e-9,1e-4,1,1e4,1e14,1e24,1e34,3e38
  ])
  compare(new Float32Array(v.buffer),stations)
})()
"""
if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as workspace:
        helper = str(Path(workspace) / 'audit')
        subprocess.run(['c++', '-std=c++17', '-O2', '-Wall', '-Werror', '-x', 'c++',
                        '-o', helper, '-'], input=source, text=True, check=True)
        subprocess.run(['node', '-e', driver, helper], cwd=ROOT, check=True)
