'use strict'
;(() => {
  const node = typeof module !== 'undefined' && module.exports
  const resolve = (name, id) => (node ? require('./' + name) : globalThis[id])
  function create(engine = {}) {
    return resolve('revision87', 'FTRevision87').create({
      P: resolve('r14-properties', 'R14Properties'),
      D: resolve('r14-dynamics', 'R14Dynamics'),
      L: resolve('linked', 'XRLink'),
      B: resolve('continuum-structure', 'ContinuumStructure'),
      S: resolve('section87', 'FTSection87'),
      F: resolve('continuum-fleet', 'ContinuumFleet'),
      Power: resolve('flight-power', 'FlightPower'),
      ...engine,
    })
  }
  if (node) module.exports = { create }
  else globalThis.FTXR87 = { create }
})()
