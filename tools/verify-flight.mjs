import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { configure } from '../deck/flight.mjs'
const dist = pathToFileURL(process.argv[2] + '/')
const { JSBSimSdk } = await import(new URL('index.js', dist))
for (const model of ['c172p', '787-8']) {
  const f = await JSBSimSdk.create({
    moduleUrl: new URL('wasm/jsbsim_wasm.mjs', dist),
    log: { console: false },
  })
  const alt = model === '787-8' ? 1500 : 730
  const sim = configure(f, model, JSON.parse(readFileSync('deck/models.json')), {
    lat: 40.679,
    lon: -74.016,
    heading: 10,
    alt,
    elevation: 0,
  })
  const inputs = {
    pitch: 0,
    yaw: 0,
    roll: 0,
    power: sim.base.power,
    gear: model === '787-8' ? 0 : 1,
    flaps: 0,
  }
  let s
  for (let i = 0; i < 1200; i++) s = sim.step(inputs)
  const drift = s.alt - alt
  assert.ok(Math.abs(drift) < 1)
  const before = s.pitch
  for (let i = 0; i < 120; i++) s = sim.step({ ...inputs, pitch: 0.4 })
  console.log(model, { drift, deltaPitch: s.pitch - before })
  assert.ok(s.pitch > before + 0.1)
  f.destroy()
}
