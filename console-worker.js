'use strict'
importScripts('dynamics.js?v=59', 'console-core.js?v=59')
let sim,
  active = false,
  clock,
  base,
  begin,
  delay = 0
function pause() {
  active = false
  clearInterval(clock)
}
function update(message = '', fresh = false) {
  const data = sim.status()
  if (data.stop) pause()
  self.postMessage({
    ...data,
    active,
    message: fresh ? message : data.stop || message,
    fresh,
    delay,
    tail: sim.log.slice(-3001).filter((r, i) => i % 5 === 0 || r === data.last),
  })
}
function advance() {
  const need = base + Math.floor((performance.now() - begin) / 20) - sim.status().ticks
  if (need <= 0) return
  if (need > 25) {
    pause()
    update('Paused · browser timer gap exceeded 500 ms')
    return
  }
  delay = Math.max(delay, need - 1)
  sim.advance(need)
  if (sim.status().ticks % 5 < need || sim.status().stop) update()
}
self.onmessage = ({ data: { op, args, model } }) => {
  try {
    switch (op) {
      case 'record':
        pause()
        update('Saved simulation inputs and timeline')
        self.postMessage({ op, file: FlightComputer.pack(sim) })
        return
      case 'load':
        pause()
        sim = FlightComputer.restore(args[0])
        delay = 0
        update('Restored simulation · studio design unchanged', true)
        return
      case 'demo':
      case 'reset': {
        pause()
        const next = FlightComputer.create(model)
        if (op === 'demo') {
          next.set('altitude', model.height + 50)
          next.set('bank', 20)
          next.advance(3000)
        }
        sim = next
        delay = 0
        update(
          op === 'demo' ? 'Example recorded · 60 s' : 'Initialized from Flight parameters',
          true
        )
        return
      }
      case 'set':
        sim.set(args[0], Number(args[1]))
        break
      case 'start':
        if (!active && !sim.status().stop) {
          begin = performance.now()
          base = sim.status().ticks
          active = true
          clock = setInterval(() => {
            try {
              advance()
            } catch (e) {
              pause()
              update(e.message)
            }
          }, 20)
        }
        break
      case 'pause':
        pause()
        break
      case 'step':
      case 'run':
        if (active) throw Error('Pause before advancing by a fixed interval.')
        sim.advance(op === 'step' ? Number(args[0] || 1) : Number(args[0]) * 50)
        break
      case 'export':
      case 'analyze':
      case 'scope':
        pause()
        update('Snapshot at ' + sim.status().ticks + ' ticks')
        self.postMessage(
          op === 'scope' ? { op, log: sim.log } : { op, csv: FlightComputer.csv(sim.log) }
        )
        return
      default:
        throw Error('Unknown operation')
    }
    update(op + ' ' + args.join(' '))
  } catch (e) {
    if (sim) update(e.message)
    else self.postMessage({ error: e.message })
  }
}
