#!/usr/bin/env node
// Local opt-in only. No web endpoint, host mounts, network or fallback to host execution.
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const { randomUUID } = require('node:crypto')
const jobs = {
  python: ['python:3.12-slim', 'python3 -I -B -'],
  cpp: ['gcc:14', 'g++ -std=c++20 -O1 -x c++ -o /tmp/main - && /tmp/main'],
  spice: [
    'flighttrace-tools:local',
    'cat >/tmp/in.cir && ngspice -n -b -r /tmp/result.raw /tmp/in.cir',
  ],
  surface: [
    'flighttrace-tools:local',
    'cat >/tmp/shape.stl && /usr/bin/surfaceCheck /tmp/shape.stl',
  ],
}
function args(mode, id) {
  if (!Object.hasOwn(jobs, mode))
    throw Error('Use node tools/native.cjs python|cpp|spice|surface FILE')
  const [image, script] = jobs[mode]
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
