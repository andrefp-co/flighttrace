#!/usr/bin/env node
// Local opt-in only. No web endpoint, host mounts, network or fallback to host execution.
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const { randomUUID } = require('node:crypto')
const jobs = {
  python: [
    'python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016',
    'python3 -I -B -',
  ],
  cpp: [
    'gcc:14@sha256:ae5dd864170e7b0829922d8f25a9bf69443d304ef2b86aef6f86b858a4899779',
    'g++ -std=c++20 -O1 -x c++ -o /tmp/main - && /tmp/main',
  ],
  spice: [null, 'cat >/tmp/in.cir && ngspice -n -b -r /tmp/result.raw /tmp/in.cir'],
  surface: [null, 'cat >/tmp/shape.stl && /usr/bin/surfaceCheck /tmp/shape.stl'],
}
function args(mode, id, localImage = process.env.FT_NATIVE_IMAGE) {
  if (!Object.hasOwn(jobs, mode))
    throw Error('Use node tools/native.cjs python|cpp|spice|surface FILE')
  const [pinned, script] = jobs[mode]
  if (!pinned && !/^sha256:[0-9a-f]{64}$/.test(localImage || ''))
    throw Error('Set FT_NATIVE_IMAGE to the local build image ID. See docs/HARDWARE.md')
  const image = pinned || localImage
  return [
    'run',
    '--rm',
    '--pull=never',
    '--name',
    id,
    '-i',
    '--network=none',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--pids-limit=32',
    '--memory=512m',
    '--memory-swap=512m',
    '--cpus=1',
    '--user=65534:65534',
    '--tmpfs=/tmp:rw,exec,nosuid,nodev,size=64m',
    '-w',
    '/tmp',
    '-e',
    'HOME=/tmp',
    image,
    'sh',
    '-ec',
    script,
  ]
}
if (require.main === module) {
  const [mode, file] = process.argv.slice(2),
    id = 'flighttrace-' + randomUUID()
  try {
    const command = args(mode, id)
    if (!file || !fs.statSync(file).isFile() || fs.statSync(file).size > 8 * 1024 * 1024)
      throw Error('Choose a regular file up to 8 MiB')
    const r = spawnSync('docker', command, {
      input: fs.readFileSync(file),
      timeout: 20000,
      maxBuffer: 1048576,
      killSignal: 'SIGKILL',
    })
    if (r.error) {
      spawnSync('docker', ['rm', '-f', id], { timeout: 5000 })
      throw r.error
    }
    process.stdout.write(r.stdout)
    process.stderr.write(r.stderr)
    process.exitCode = r.status ?? 1
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
module.exports = { args }
