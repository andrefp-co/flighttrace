// Optional desktop checks. Run with PYTHONPATH pointing to FreeCAD's library directory.
const { execFileSync: run } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const h = require('../hardware')
const n = require('../native')
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'swort-'))
console.log('Native fixtures:', cwd)
const save = (name, data) => fs.writeFileSync(path.join(cwd, name), data)
const cli = (...args) => run('kicad-cli', args, { cwd, stdio: 'inherit' })
fs.mkdirSync(path.join(cwd, 'SWORT.pretty'))
for (const net of [
  h.initial.net,
  'V1 in 0 5\nR1 in out 1k\nD1 out 0 // part=1N4148',
  'V1 in 0 5\nR1 in a 100\nL1 a out 10m\nC1 out 0 1u',
]) {
  for (const returnLayer of ['F.Cu', 'B.Cu']) {
    const p = { ...h.initial, net, returnLayer, layout: {} }
    console.log(net.replaceAll('\n', ' / '), returnLayer)
    save('design.zip', h.zip(n.project(p)))
    run(process.env.PYTHON || 'python3', ['-m', 'zipfile', '-e', 'design.zip', '.'], { cwd })
    cli('sch', 'erc', '--exit-code-violations', 'board.kicad_sch')
    cli('pcb', 'drc', '--schematic-parity', '--exit-code-violations', 'board.kicad_pcb')
    cli('sch', 'export', 'netlist', '--format', 'kicadxml', '-o', 'nets.xml', 'board.kicad_sch')
    save(
      'expected.json',
      JSON.stringify(
        h
          .compile(p)
          .devices.flatMap((d) => [d.a, d.b].map((net, i) => [d.ref, String(d.pin[i]), net]))
      )
    )
    run(
      process.env.PYTHON || 'python3',
      [
        '-c',
        `import json, xml.etree.ElementTree as ET
actual = [[p.get('ref'),p.get('pin'),net.get('name')] for net in ET.parse('nets.xml').findall('nets/net') for p in net.findall('node')]
assert sorted(actual)==sorted(json.load(open('expected.json'))),actual`,
      ],
      { cwd, stdio: 'inherit' }
    )
  }
}
for (const plane of ['XY', 'XZ', 'YZ']) {
  const q = {
    plane,
    loops: [
      [
        [-50, -30],
        [50, -30],
        [50, 30],
        [-50, 30],
      ],
      Array.from({ length: 64 }, (_, i) => [
        10 * Math.cos((i * Math.PI) / 32),
        10 * Math.sin((i * Math.PI) / 32),
      ]),
    ],
    offset: 3,
    depth: plane === 'XY' ? 20 : -20,
  }
  save(plane + '.FCMacro', n.macro(q))
  save('plate.kicad_pcb', n.outline(q))
}
cli('pcb', 'export', 'step', '--board-only', '-o', 'plate.step', 'plate.kicad_pcb')
run(
  process.env.PYTHON || 'python3',
  [
    '-c',
    `import math, FreeCAD, Part
area=6000-100*math.pi
for plane in ['XY','XZ','YZ']:
    exec(open(plane+'.FCMacro').read())
    assert abs(solid.Shape.Volume-20*area)<1e-5
    assert abs(getattr(solid.Shape.BoundBox,({'XY':'Z','XZ':'Y','YZ':'X'}[plane])+('Min' if plane=='XY' else 'Max'))-3)<1e-6
    doc.saveAs(plane+'.FCStd')
    App.closeDocument(doc.Name)
    model=App.openDocument(plane+'.FCStd')
    model.Extrusion.LengthFwd=40
    model.recompute()
    assert abs(model.Extrusion.Shape.Volume-40*area)<1e-5
plate=Part.read('plate.step')
print('KiCad STEP volume (mm^3)',plate.Volume)
core=plate.BoundBox.ZLength
print("Exported body thickness (mm)",core)
assert plate.isValid() and len(plate.Solids)==1 and 1.5<core<1.61
assert abs(plate.Volume/core-area)<0.001`,
  ],
  { cwd, stdio: 'inherit' }
)
