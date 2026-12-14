'use strict'
// Attach the editor layer once every workspace script has run.
;(() => {
  const busUnits = {
    t: 's',
    bus_v: 'V',
    current: 'A',
    remaining_ah: 'Ah',
    threshold: 'V',
    limit: 'A',
  }
  CodeEditor.attach($('editor'), {
    kind: 'expr',
    words: () => Object.entries(columns || {}).map(([name, label]) => ({ name, detail: label })),
  })
  CodeEditor.attach($('firmware'), {
    kind: 'expr',
    words: () => Compute.ports.map((name) => ({ name, detail: busUnits[name] })),
  })
  CodeEditor.attach($('controller'), {
    kind: 'expr',
    words: () => Circuit.ports.map((name) => ({ name, detail: Lab.unit(name) })),
  })
  CodeEditor.attach($('net'), { kind: 'netlist' })
})()
