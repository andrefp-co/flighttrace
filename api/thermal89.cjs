'use strict'
// Only on the Mac running Studio. Read a system pressure category through the
// Foundation API. No temperature, hardware identifier or external request.
const { execFile } = require('node:child_process')
const levels = ['nominal', 'fair', 'serious', 'critical']
const script = [
  "ObjC.import('Foundation')",
  'var info = $.NSProcessInfo.processInfo',
  'var low = false',
  'try { low = Boolean(info.isLowPowerModeEnabled) } catch (e) {}',
  'try { low = low || Boolean(info.lowPowerModeEnabled) } catch (e) {}',
  'JSON.stringify([Number(info.thermalState), low])',
].join('\n')
const unavailable = Object.freeze({ level: 'unknown', lowPower: false })
function decode(text) {
  try {
    const row = JSON.parse(text)
    if (
      Array.isArray(row) &&
      row.length === 2 &&
      Number.isInteger(row[0]) &&
      levels[row[0]] &&
      typeof row[1] === 'boolean'
    ) {
      return Object.freeze({ level: levels[row[0]], lowPower: row[1] })
    }
  } catch {}
  return unavailable
}
function create({
  platform = process.platform,
  disabled = process.env.FLIGHTTRACE_NO_THERMAL === '1',
  run = execFile,
  clock = () => performance.now(),
} = {}) {
  let pending,
    latest = unavailable,
    stamp = -Infinity
  function read() {
    if (platform !== 'darwin' || disabled) return Promise.resolve(unavailable)
    if (pending) return pending
    if (clock() - stamp < 4000) return Promise.resolve(latest)
    pending = new Promise((resolve) => {
      run(
        '/usr/bin/osascript',
        ['-l', 'JavaScript', '-e', script],
        {
          timeout: 1200,
          maxBuffer: 1024,
          killSignal: 'SIGKILL',
          shell: false,
          env: { PATH: '/usr/bin:/bin' },
          encoding: 'utf8',
        },
        (err, stdout) => resolve(err ? unavailable : decode(stdout))
      )
    })
      .catch(() => unavailable)
      .then((value) => {
        pending = undefined
        stamp = clock()
        latest = value
        return value
      })
    return pending
  }
  return Object.freeze({ read })
}
module.exports = { create, decode }
