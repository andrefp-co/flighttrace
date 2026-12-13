'use strict'
// Uncompressed ZIP records with UTF-8 file names. All paths are fixed by the application.
function archive(files) {
  const encode = (s) => new TextEncoder().encode(s)
  function fields(...pairs) {
    const a = new Uint8Array(pairs.reduce((n, [width]) => n + width, 0))
    const view = new DataView(a.buffer)
    let offset = 0
    for (const [width, n] of pairs) {
      view['setUint' + width * 8](offset, n, true)
      offset += width
    }
    return a
  }
  const table = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
    return n
  })
  let offset = 0,
    size = 0
  const blocks = [],
    directory = []
  for (const [path, text] of Object.entries(files)) {
    const data = encode(text),
      name = encode(path)
    let crc = -1
    for (const b of data) crc = (crc >>> 8) ^ table[(crc ^ b) & 255]
    const common = [
      [2, 20],
      [2, 2048],
      [2, 0],
      [2, 0],
      [2, 33],
      [4, ~crc],
      [4, data.length],
      [4, data.length],
      [2, name.length],
      [2, 0],
    ]
    const header = fields([4, 0x04034b50], ...common)
    const index = fields(
      [4, 0x02014b50],
      [2, 20],
      ...common,
      [2, 0],
      [2, 0],
      [2, 0],
      [4, 0],
      [4, offset]
    )
    directory.push(index, name)
    size += index.length + name.length
    blocks.push(header, name, data)
    offset += header.length + name.length + data.length
  }
  const n = directory.length / 2
  return new Blob(
    [
      ...blocks,
      ...directory,
      fields([4, 0x06054b50], [2, 0], [2, 0], [2, n], [2, n], [4, size], [4, offset], [2, 0]),
    ],
    { type: 'application/zip' }
  )
}
function bundle() {
  try {
    const b = busValues(),
      ws = projectState(),
      { monitor, data } = Compute.circuit(b, rows, ws.monitor)
    const table = data.map((r) => ({
      t: r.t,
      bus_v: r.bus_v,
      current: r.current,
      remaining_ah: r.remaining_ah,
      threshold: b.threshold,
      limit: b.limit,
      ...Object.fromEntries(Object.entries(r.values).map(([k, v]) => ['expected_' + k, v])),
    }))
    const files = {
      'bench/circuit.txt': ws.lab.net,
      'bench/controller.ft': ws.lab.code,
      'bench/setup.json': JSON.stringify(ws.lab, null, 2),
      'analysis/bench.ft': ws.scripts[3] || 'work_j = energy_j',
      'project.json': saveProject(),
      'aircraft/parameters.json': JSON.stringify(p, null, 2),
      'aircraft/assembly.obj': Airframe.obj(faces),
      'electrical/bus.json': JSON.stringify(b, null, 2),
      'electrical/monitor.ft': ws.monitor,
      'electrical/monitor.hpp': monitor.header(),
      'electrical/cases.csv': csvText(table),
      'electrical/check.cpp': checkCpp,
      'analysis/flight.ft': ws.scripts[0],
      'analysis/px4.ft': ws.scripts[1] || exampleLog,
      'analysis/import.ft': ws.scripts[2] || exampleLog,
      'flight.csv': telemetryText(),
      'README.md': [
        '# FlightTrace project',
        '',
        'Open project.json at https://andrefp-co.github.io/flighttrace/ to restore the flight, aircraft editor, monitor and scripts.',
        'Use the applied geometry and SI settings in aircraft/. The OBJ is a visual surface model.',
        'The separate source files are editable snapshots. Edits outside FlightTrace do not change project.json.',
        'No external logs are bundled. Analysis scripts use FlightTrace syntax.',
        '',
        '## Check the accessory monitor with a C++17 compiler',
        '',
        '    cd electrical',
        '    c++ -std=c++17 check.cpp -o check',
        '    ./check',
        '',
        'The check compares the generated pure function against recorded browser results in cases.csv. No hardware access.',
      ].join('\n'),
    }
    if (Lab.result()) {
      files['bench/controller.hpp'] = Lab.result()
        .controller.header()
        .replace('namespace swort {', 'namespace swort_bench {')
      files['bench/results.csv'] = csvText(Lab.data())
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(archive(files))
    link.download = 'swort-project.zip'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  } catch (error) {
    alert('Cannot build the project bundle. ' + error.message + ' You can still save project JSON.')
  }
}
const exampleLog = 'squared = x1 * x1'
const checkCpp = `#include "monitor.hpp"
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
int main() {
  std::ifstream input("cases.csv");
  std::string line;
  std::getline(input, line);
  int count = 0;
  while (std::getline(input, line)) {
    std::replace(line.begin(), line.end(), ',', ' ');
    std::istringstream stream(line);
    double t, voltage, current, remaining, threshold, limit;
    if (!(stream >> t >> voltage >> current >> remaining >> threshold >> limit)) return 2;
    for (double value : swort::evaluate(t, voltage, current, remaining, threshold, limit)) {
      double expected;
      if (!(stream >> expected) || !std::isfinite(value) ||
          std::abs(value - expected) > 1e-9 * std::max(1.0, std::abs(expected))) {
        std::cerr << "Mismatch at frame " << count << std::endl;
        return 1;
      }
    }
    ++count;
  }
  std::cout << count << " frames matched" << std::endl;
  return count ? 0 : 2;
}
`
add(
  $('formats'),
  'button',
  'Source project   /   ZIP with C++ tests, geometry, logs and scripts'
).onclick = bundle
