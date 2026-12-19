'use strict'

// Use the same aircraft, geometry, power and heat calculations as the workspaces.
const Academy = (() => {
  const browser = typeof module === 'undefined'
  const aero = browser ? Aero : require('./dynamics')
  const profiles = browser ? Profiles : require('./profiles')
  const parts = browser ? Components : require('./components')
  const compute = browser ? Compute : require('./compute')
  const isolation = browser ? Isolation : require('./isolation')
  const thermal = browser ? ProcessLab : require('./process-lab')

  function plateMass(depth) {
    const mesh = profiles.extrude({
      plane: 'XY',
      offset: 0,
      depth,
      loops: [
        [
          [0, 0],
          [60, 0],
          [60, 40],
          [0, 40],
        ],
        [
          [20, 15],
          [20, 25],
          [40, 25],
          [40, 15],
        ],
      ],
    })
    return parts.volume(mesh) * parts.densities.Aluminum * 1000
  }

  function inputCurrent(computer) {
    const bus = {
      ...compute.defaults,
      volts: 24,
      resistance: 0,
      efficiency: 90,
      sensors: 10,
      radio: 8,
      servos: 0,
      computer,
    }
    return compute.circuit(bus, [{ t: 0, bank: 0 }], compute.firmware).data[0].current
  }

  // Replay a single sample from teton-project.json, index 418. A fixed source
  // lets us reproduce its peak without downloading the whole flight history.
  const peak = { t: 41.8, bank: -21.554297475613396 }
  const powerSample = (resistance, harness) =>
    compute.circuit(
      { ...compute.defaults, resistance, harness, limit: 2.2 },
      [peak],
      compute.firmware
    ).data[0]
  let sources
  function caseReading(channel, bound, observed, aligned) {
    if (!['pack', 'bus'].includes(channel) || !Number.isFinite(bound) || bound < 0)
      throw Error('Select a channel and a non-negative bound in mV.')
    sources ||= [powerSample(60, 20), powerSample(20, 60)]
    const [a, b] = sources.map((row) => row[channel + '_v'])
    const current = sources[0].current
    const test = isolation
      .plan({ current, error: bound, total: 80, a: 20, b: 60 })
      .tests.find((row) => row.id === channel)
    const matches = [a, b].map((v) => Math.abs(observed - v) * 1000 <= bound + 1e-9)
    return {
      a,
      b,
      current,
      gap: Math.abs(a - b) * 1000,
      separate: test.clear,
      decision:
        !Number.isFinite(observed) || aligned !== true
          ? 'hold'
          : matches[0] && matches[1]
            ? 'hold'
            : matches[0]
              ? 'a'
              : matches[1]
                ? 'b'
                : 'neither',
    }
  }

  function driftCase() {
    // Synthetic matched measurements at a constant discharge current of 2 A.
    const drops = [40, 40, 40, 40, 40, 60, 60, 60]
    const csv = [
      't,current_a,bus_v,pack_v',
      ...drops.map((mv, i) => [i, 2, 24 - mv / 1000, 24].join(',')),
    ].join('\n')
    return { drops, ...isolation.track(csv, 20, 5) }
  }

  const courses = [
    {
      id: 'foundations',
      name: 'Getting started',
      desk: 'index.html#flight',
      deskName: 'Flight',
      lessons: [
        {
          title: 'Find the time to a waypoint',
          context:
            'The trainer flies at 36 m/s over the ground. Drag the aircraft or tap the graph to set the time.',
          prompt: 'How many seconds will it take to travel 360 m?',
          x: 'Time',
          unit: 's',
          start: 4,
          min: 0,
          max: 15,
          step: 0.1,
          y: 'Distance',
          dimension: 'm',
          goal: 360,
          model: (t) => 36 * t,
          hint: 'Each second adds 36 m. Divide the target distance by the speed.',
          why: 'At 36 m/s, the trainer travels 360 m in 10 s. The slope of this line is the ground speed.',
        },
        {
          title: 'Read two speed displays',
          context:
            'The next run has a different speed. Your telemetry uses metres per second, but the test sheet asks for kilometres per hour.',
          givens: [
            ['Speed', '15 m/s'],
            ['1 hour', '3,600 s'],
            ['1 kilometre', '1,000 m'],
          ],
          prompt: 'What speed belongs on the test sheet?',
          unit: 'km/h',
          solution: 54,
          hint: 'First find the distance in metres travelled in one hour. Convert that distance to kilometres.',
          why: '15 × 3,600 ÷ 1,000 = 54 km/h. Converting units keeps the physical speed unchanged.',
        },
        {
          title: 'Investigate a warning',
          context:
            'A test log shows one second above a project current limit. A teammate raises the warning threshold to 6 A and replays the same log.',
          givens: [
            ['Original limit', '5 A'],
            ['Recorded peak', '5.4 A'],
            ['New alert', '6 A'],
          ],
          prompt: 'What changed in the replay?',
          options: [
            'The current fell by 0.6 A.',
            'The warning disappeared. The peak stayed at 5.4 A.',
            'The circuit now meets the original limit.',
          ],
          solution: 1,
          hint: 'Which setting changes the physical load in a recorded run?',
          why: 'Changing the threshold only changes the alert. The original 5 A requirement still fails by 0.4 A.',
        },
      ],
    },
    {
      id: 'aerospace',
      name: 'Aerospace',
      desk: 'index.html#cad',
      deskName: 'CAD',
      lessons: [
        {
          title: 'Size a tapered wing',
          context:
            'FlightTrace recomputes wing area and aspect ratio as you change span. The wing tapers from a 2 m chord at the root to a 1 m chord at each tip. Chord is the distance from leading to trailing edge.',
          prompt: 'Find the full wingspan that gives an aspect ratio of 8.',
          x: 'Span',
          unit: 'm',
          start: 9,
          min: 7,
          max: 15,
          step: 0.1,
          y: 'Aspect ratio',
          dimension: '',
          goal: 8,
          model: (span) => aero.design({ ...aero.defaults, span, root: 2, taper: 0.5 }).ar,
          hint: 'For this trapezoid, area is span × 1.5 m. Aspect ratio equals span squared divided by area.',
          why: 'A 12 m span gives 18 m² of area. The aspect ratio is 144 m² ÷ 18 m² = 8. The units cancel.',
        },
        {
          title: 'Calculate dynamic pressure',
          context:
            'For this low-speed example, dynamic pressure is half the air density times the square of true airspeed. Use airspeed even when a tailwind increases the ground speed.',
          givens: [
            ['Air density', '1.2 kg/m³'],
            ['True airspeed', '20 m/s'],
            ['Ground speed', '26 m/s'],
          ],
          prompt: 'What is the dynamic pressure?',
          unit: 'Pa',
          solution: 240,
          hint: 'Use q = ½ × density × airspeed². Square the airspeed first.',
          why: 'Half of 1.2 multiplied by 20² gives 240 Pa. The wing responds to movement relative to the air.',
        },
        {
          title: 'Predict the change in lift',
          context:
            'For a simplified wind tunnel run, lift equals dynamic pressure times wing area times lift coefficient. Density, area and lift coefficient stay fixed.',
          givens: [
            ['Initial airspeed', '10 m/s'],
            ['Final airspeed', '20 m/s'],
            ['Initial lift', '30 N'],
          ],
          prompt: 'What lift does the model predict at 20 m/s?',
          options: ['30 N', '60 N', '120 N'],
          solution: 2,
          hint: 'Dynamic pressure scales with the square of the airspeed ratio.',
          why: 'Doubling airspeed multiplies dynamic pressure by four, so lift rises to 120 N. A change in angle of attack could also change the coefficient.',
        },
      ],
    },
    {
      id: 'cad',
      name: 'Mechanical CAD',
      desk: 'index.html#drawing',
      deskName: 'Drawing',
      lessons: [
        {
          title: 'Extrude a slotted plate',
          context:
            'The CAD engine extrudes a 60 × 40 mm sketch with a 20 × 10 mm through cut. It computes mass from the closed mesh and a uniform aluminum density of 2.7 g/cm³.',
          prompt: 'Choose the thickness that gives a mass of 29.7 g.',
          x: 'Thickness',
          unit: 'mm',
          start: 2,
          min: 1,
          max: 10,
          step: 0.1,
          y: 'Mass',
          dimension: 'g',
          goal: 29.7,
          model: plateMass,
          hint: 'Subtract the cutout from the outer area. Each millimetre of thickness adds 2.2 cm³ of aluminum.',
          why: 'The net area is 2,200 mm². At 5 mm thick, the plate contains 11 cm³ of metal, giving 29.7 g.',
        },
        {
          title: 'Account for removed material',
          context:
            'A new revision adds a second rectangular through cut in solid material. Calculate how much aluminum the new cut removes.',
          givens: [
            ['Cut size', '10 × 10 mm'],
            ['Thickness', '5 mm'],
            ['Density', '2.7 g/cm³'],
          ],
          prompt: 'How much mass does the plate lose?',
          unit: 'g',
          solution: 1.35,
          hint: 'Calculate the cut volume in mm³. Divide by 1,000 to get cm³ before multiplying by density.',
          why: 'The cut removes 500 mm³ or 0.5 cm³. At 2.7 g/cm³, that saves 1.35 g.',
        },
        {
          title: 'Find a missing feature',
          context:
            'The exported plate should match the original one-slot design. An independent mass check returns a heavier part. The thickness, density and outer dimensions all match.',
          givens: [
            ['Expected', '29.7 g'],
            ['Exported', '32.4 g'],
            ['Slot', '20 × 10 mm'],
          ],
          prompt: 'Which change would explain the difference on a 5 mm plate?',
          options: [
            'The export filled the slot.',
            'The slot grew twice as wide.',
            'The part rotated 90° before export.',
          ],
          solution: 0,
          hint: 'The missing or extra material has a volume of 1 cm³.',
          why: 'Filling a 20 × 10 × 5 mm opening adds 1 cm³ of aluminum, exactly 2.7 g. This suggests checking the inner sketch loop.',
        },
      ],
    },
    {
      id: 'electrical',
      name: 'Electrical systems',
      desk: 'index.html#electrical',
      deskName: 'Electrical',
      lessons: [
        {
          title: 'Budget converter power',
          context:
            'A 24 V ideal source feeds a 90% efficient converter. The sensors and radio draw 18 W together at the output. Use the FlightTrace bus model to allocate the remaining power to a computer.',
          prompt: 'What computer load draws exactly 2 A from the source with those other loads?',
          x: 'Computer',
          unit: 'W',
          start: 12,
          min: 0,
          max: 36,
          step: 0.2,
          y: 'Input current',
          dimension: 'A',
          goal: 2,
          model: inputCurrent,
          hint: 'Find source power with P = V × I. Multiply by 0.90, then subtract the 18 W already allocated.',
          why: 'The source delivers 48 W. After conversion, 43.2 W reaches the loads, leaving 25.2 W for the computer. This ideal budget has no reserve.',
        },
        {
          title: 'Quantify cable heating',
          context:
            'Add a resistive cable to the model. The measured current is constant during this sample. Include both conductors in the path resistance.',
          givens: [
            ['Current', '2 A'],
            ['Supply wire', '0.08 ohm'],
            ['Return wire', '0.07 ohm'],
          ],
          prompt: 'How much power turns into heat in the cable?',
          unit: 'W',
          solution: 0.6,
          hint: 'Add the resistances. Multiply the total by the square of the current.',
          why: 'At 2 A, the two conductors dissipate 2² × (0.08 + 0.07) = 0.60 W in total.',
        },
        {
          title: 'Trace a voltage drop',
          context:
            'A constant-current load draws 2 A through the cable. One connector now adds 0.1 ohm to the loop. The supply stays at 24 V.',
          givens: [
            ['Original loop', '0.15 ohm'],
            ['Added resistance', '0.1 ohm'],
            ['Current', '2 A'],
          ],
          prompt: 'What voltage reaches the load now?',
          options: ['23.7 V', '23.5 V', '24.5 V'],
          solution: 1,
          hint: 'The voltage drop equals current times total resistance. Subtract it from the supply.',
          why: 'The new path drops 2 A × 0.25 ohm = 0.5 V. The load sees 23.5 V, a further 0.2 V below the original reading.',
        },
      ],
    },
    {
      id: 'chemistry',
      name: 'Physical chemistry',
      desk: 'hub.html#process',
      deskName: 'Mixer',
      lessons: [
        {
          title: 'Balance heat in a water bath',
          context:
            'Start with 250 g of water at 20 °C. Mix in water at 60 °C. Assume constant specific heat, perfect mixing and no energy exchange with the container or room.',
          prompt: 'How much warm water gives a final temperature of 40 °C?',
          x: 'Warm water',
          unit: 'g',
          start: 100,
          min: 0,
          max: 500,
          step: 5,
          y: 'Mixture',
          dimension: '°C',
          goal: 40,
          // Equivalent steady streams over one second. The ratios alone set outlet temperature.
          model: (m) =>
            thermal.solve([0.25, 20, 4.18, 0, m / 1000, 60, 4.18, 0, 0, 40]).temperature,
          hint: 'The target lies halfway between the two temperatures. How much water needs to cool by 20 degrees to warm the first portion by 20 degrees?',
          why: 'Equal masses exchange equal amounts of heat for the same temperature change. Adding 250 g brings the mixture to 40 °C.',
        },
        {
          title: 'Estimate heating energy',
          context:
            'The mixed water now warms by another 10 K. A temperature change of 10 K is the same interval as 10 °C. Keep the ideal assumptions from the previous exercise.',
          givens: [
            ['Water mass', '0.5 kg'],
            ['Temperature rise', '10 K'],
            ['Specific heat', '4.18 kJ/(kg·K)'],
          ],
          prompt: 'How much energy does the water absorb?',
          unit: 'kJ',
          solution: 20.9,
          hint: 'Use Q = mass × specific heat × temperature rise. The specific heat here is already in kilojoules per kilogram per kelvin.',
          why: '0.5 × 4.18 × 10 gives 20.9 kJ. An actual heater may need to supply extra energy to warm the container.',
        },
        {
          title: 'Explain a colder reading',
          context:
            'Revisit the mixing experiment. Equal masses of water start at 20 °C and 60 °C. This time the container absorbs heat and the system stays isolated from the room.',
          givens: [
            ['Ideal mixture', '40 °C'],
            ['Container start', '20 °C'],
            ['Measured', '38 °C'],
          ],
          prompt: 'Which explanation fits the energy balance?',
          options: [
            'The water gained energy from the cold container.',
            'The temperature scale changed the energy.',
            'Some energy from the warm water heated the container.',
          ],
          solution: 2,
          hint: 'Compare the container temperature before mixing and at equilibrium.',
          why: 'The container warms from 20 °C to 38 °C. Its heat capacity increases the energy needed to reach 40 °C.',
        },
      ],
    },
    {
      id: 'validation',
      name: 'Model validation',
      desk: 'validate.html',
      deskName: 'Validation lab',
      lessons: [
        {
          title: 'Calibrate an altitude estimate',
          context:
            'Measured altitudes minus the simulated values give errors of +3, +2 and +1 m. Add the same offset to each prediction. Root mean square error (RMSE) measures the size of the remaining errors.',
          prompt:
            'Choose the offset that minimizes RMSE. Aim for 0.816 m rounded to three decimals.',
          x: 'Offset',
          unit: 'm',
          start: -1,
          min: -2,
          max: 6,
          step: 0.5,
          y: 'RMSE',
          dimension: 'm',
          goal: Math.sqrt(2 / 3),
          model: (x) => Math.hypot(x - 3, x - 2, x - 1) / Math.sqrt(3),
          hint: 'The predictions are low on average. Raise them by the mean difference.',
          why: 'Adding 2 m leaves errors of +1, 0 and −1 m. Taking the square root of 2/3 gives an RMSE of 0.816 m. Cancelling bias still leaves scatter.',
        },
        {
          title: 'Combine uncertainties',
          context:
            'A reference sensor and a test sensor have independent errors. The variance of their difference is the sum of their variances. Each standard uncertainty is the square root of its variance.',
          givens: [
            ['Reference', '3 m'],
            ['Test sensor', '4 m'],
          ],
          prompt: 'What is the combined standard uncertainty of their difference?',
          unit: 'm',
          solution: 5,
          hint: 'Square both values, add them, then take the square root.',
          why: 'The square root of 3² + 4² gives 5 m. Shared errors would require a covariance term.',
        },
        {
          title: 'Choose an independent check',
          context:
            'You fitted the altitude correction using one flight. You have a second flight from the same operating conditions that you have never used to tune the model.',
          givens: [
            ['Flight A', 'Calibration'],
            ['Flight B', 'Unused'],
          ],
          prompt: 'How should you test whether the correction generalizes?',
          options: [
            'Freeze the offset and compare errors before and after correction on B.',
            'Fit a new offset on B and report its training error.',
            'Report the best sample from A.',
          ],
          solution: 0,
          hint: 'A fair evaluation keeps the test data separate from parameter fitting.',
          why: 'Freezing the correction before testing leaves flight B independent of tuning. More flights across relevant conditions would be needed for a broader claim.',
        },
      ],
    },
  ]

  const paths = new Map()
  for (const course of courses) {
    course.lessons.forEach((lesson, i) => {
      const path = course.id + '/' + (i + 1)
      paths.set(path, { path, course, lesson, i })
    })
  }
  const fmt = (n) => String(+n.toFixed(3))
  const onStep = (n, lab) => {
    const steps = (n - lab.min) / lab.step
    return n >= lab.min && n <= lab.max && Math.abs(steps - Math.round(steps)) < 1e-8
  }
  function grade(lesson, answer) {
    if (!Number.isFinite(answer))
      return { message: lesson.options ? 'Choose an answer first.' : 'Enter a number first.' }
    if (lesson.model && !onStep(answer, lesson)) {
      return {
        message:
          'Choose a value from ' +
          lesson.min +
          ' to ' +
          lesson.max +
          ' in steps of ' +
          lesson.step +
          ' ' +
          lesson.unit +
          '.',
      }
    }
    const diff = lesson.model ? lesson.model(answer) - lesson.goal : answer - lesson.solution
    if (Math.abs(diff) < 1e-8) return { passed: true, message: 'Correct. ' + lesson.why }
    let message = lesson.hint
    if (lesson.model) {
      const amount = fmt(Math.abs(diff)) + (lesson.dimension ? ' ' + lesson.dimension : '')
      message = 'The result is ' + amount + (diff < 0 ? ' below' : ' above') + ' target. ' + message
    }
    return { passed: false, message }
  }

  // Only known lesson keys, booleans and bounded integer counts are restored.
  function restore(raw) {
    const state = { last: 'foundations/1', solved: {}, misses: {} }
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      return state
    }
    if (paths.has(data?.last)) state.last = data.last
    for (const key of paths.keys()) {
      if (data?.solved?.[key] === true) state.solved[key] = true
      const misses = data?.misses?.[key]
      if (Number.isSafeInteger(misses) && misses > 0) state.misses[key] = Math.min(misses, 999)
    }
    return state
  }
  function record(state, path, verdict) {
    if (!paths.has(path) || state.solved[path]) return
    if (verdict.passed) state.solved[path] = true
    if (verdict.passed === false) state.misses[path] = Math.min((state.misses[path] || 0) + 1, 999)
  }
  function merge(state, other) {
    Object.assign(state.solved, other.solved)
    for (const [path, count] of Object.entries(other.misses))
      state.misses[path] = Math.max(count, state.misses[path] || 0)
  }
  function next(state, path) {
    const list = Array.from(paths.keys())
    const i = list.indexOf(path)
    return (
      list
        .slice(i + 1)
        .concat(list.slice(0, i + 1))
        .find((key) => !state.solved[key]) || 'complete'
    )
  }
  return {
    courses,
    paths,
    grade,
    restore,
    record,
    merge,
    next,
    fmt,
    onStep,
    caseReading,
    driftCase,
  }
})()

if (typeof module !== 'undefined') module.exports = Academy
else
  DeviceProfile.ready.then(() => {
    if (!DeviceProfile.locked) startAcademy()
  })

function startAcademy() {
  const {
    courses,
    paths,
    grade,
    restore,
    record,
    merge,
    next,
    fmt,
    onStep,
    caseReading,
    driftCase,
  } = Academy
  const el = (id) => document.getElementById(id)
  function make(tag, text, classes) {
    const node = document.createElement(tag)
    if (text !== undefined) node.textContent = text
    if (classes) node.className = classes
    return node
  }
  const storageKey = globalThis.DeviceProfile?.scope('swort.academy.v1') || 'swort.academy.v1'
  if (DeviceProfile.cloud) {
    const info = el('storage')
    info.querySelector('span').textContent = 'Saved in this tab until sign-out.'
    info.replaceChildren(info.querySelector('span'), ' ', info.querySelector('a'))
  }
  function unavailable() {
    el('storage').querySelector('span').textContent =
      'Storage unavailable. Progress lasts until you leave this page.'
  }
  let state = restore(null)
  try {
    state = restore(DeviceProfile.storage().getItem(storageKey))
  } catch {
    unavailable()
  }
  function save() {
    try {
      merge(state, restore(DeviceProfile.storage().getItem(storageKey)))
      DeviceProfile.storage().setItem(storageKey, JSON.stringify(state))
    } catch {
      unavailable()
    }
  }

  // Keep independent practice separate from the six synchronized core courses.
  const caseKey = DeviceProfile.scope('swort.academy.case.v1')
  let caseStep = 0
  let selectedChannel = 'bus'
  let caseBound = 50
  let advancing = false
  const evidence = [
    {
      title: 'Find a measurement that separates the models.',
      detail:
        'Choose where to measure. Find the largest whole number of millivolts of error that still keeps the shaded ranges apart.',
    },
    {
      title: 'Can you use this capture?',
      detail:
        'A pack reading of 23.863 V with a ±20 mV bound was taken 2 s before peak current. The load was changing and there is no matching current sample. Which conclusion is justified?',
      voltage: 23.863,
      aligned: false,
      explanation:
        'The timestamps describe different load conditions. CSIA should flag the mismatch and withhold a verdict until the channels line up.',
    },
    {
      title: 'Now use a synchronized sample.',
      detail:
        'At peak current a calibrated pack channel reads 23.863 V. Its combined error bound is ±20 mV. Which model agrees with that capture?',
      voltage: 23.863,
      aligned: true,
      explanation:
        'The reading fits A only. That supports A among these two models. A real diagnosis would still need independent confirmation.',
    },
    {
      title: 'Check a second capture.',
      detail:
        'Another synchronized run at the same current gives 23.915 V at the pack, again with a ±20 mV bound. Which models fit this reading?',
      voltage: 23.915,
      aligned: true,
      explanation:
        'Both predictions miss the reading by more than 20 mV. Check the sensor, the source voltage and omitted loads before proposing a cause.',
    },
    {
      title: 'Prevent a drifting reference.',
      detail:
        'A second recording shows harness voltage drop at a constant 2 A. The approved resistance is 20 mΩ, with a 5 mΩ tolerance. How many of these samples should be excluded from updates to the running reference?',
      drift: true,
      explanation:
        'The last three imply 60 mV ÷ 2 A = 30 mΩ. Each is 10 mΩ above the approved reference. Keeping these samples out of the update prevents the change from becoming the new normal.',
    },
  ]
  const decisions = [
    ['a', 'Model A only'],
    ['b', 'Model B only'],
    ['hold', 'Keep both possibilities open'],
    ['neither', 'Reject both predictions'],
  ]
  function saveCase() {
    try {
      DeviceProfile.storage().setItem(caseKey, String(caseStep))
    } catch {
      el('caseNotice').textContent = 'Storage unavailable. Practice lasts until you leave the page.'
    }
  }
  try {
    const saved = Number(DeviceProfile.storage().getItem(caseKey))
    if (Number.isInteger(saved) && saved >= 0 && saved <= evidence.length) caseStep = saved
  } catch {
    el('caseNotice').textContent = 'Storage unavailable. Practice lasts until you leave the page.'
  }
  if (DeviceProfile.cloud)
    el('caseNotice').textContent =
      'Optional practice. Case progress stays in this tab until sign-out.'
  function refreshCase() {
    const c = evidence[caseStep] || {}
    el('caseLab').querySelector('.caseModel').hidden = !!c.drift
    el('driftPanel').hidden = !c.drift
    if (c.drift) {
      const { drops, frozen } = driftCase()
      el('driftReadings').replaceChildren(
        ...drops.map((drop, i) => {
          const item = make('span')
          item.append(make('small', 't' + i), make('strong', drop))
          return item
        })
      )
      return { decision: frozen }
    }
    const reading = caseReading(selectedChannel, caseBound, c.voltage, c.aligned)
    const { a, b, gap, current, separate } = reading
    el('caseCurrent').textContent = current.toFixed(4) + ' A'
    el('caseBound').value = caseBound
    el('caseBound').setAttribute('aria-valuetext', '±' + caseBound + ' mV')
    el('caseError').textContent = '±' + caseBound + ' mV'
    el('caseBus').setAttribute('aria-pressed', String(selectedChannel === 'bus'))
    el('casePack').setAttribute('aria-pressed', String(selectedChannel === 'pack'))
    const x = (v) => 7 + (90 * (v - 23.72)) / 0.32
    const radius = (90 * caseBound) / 320

    // The SVG uses only fixed curriculum constants and bounded numeric results.
    const rows = [a, b].map((v, i) => {
      const y = 22 + 24 * i
      return `<rect x="${x(v) - radius}%" y="${y - 7}" width="${2 * radius}%" height="14" fill="currentColor" opacity=".25"/>
        <line x1="${x(v)}%" y1="${y - 9}" x2="${x(v)}%" y2="${y + 9}" stroke="currentColor" stroke-width="3"/>`
    })
    const tick = (v) => `<line x1="${x(v)}%" x2="${x(v)}%" y1="9" y2="62" class="guide"/>
      <text x="${x(v)}%" y="80" text-anchor="middle">${v.toFixed(2)}</text>`
    const marker = c.aligned
      ? `<line x1="${x(c.voltage)}%" x2="${x(c.voltage)}%" y1="4" y2="66" stroke="currentColor" stroke-dasharray="4 2"/>`
      : ''
    el('caseChart').innerHTML = `<svg width="100%" height="90" focusable="false">
      ${[23.76, 23.84, 23.92, 24].map(tick).join('')}
      <g class="seriesA"><text x="4" y="27">A</text>${rows[0]}</g>
      <g class="seriesB"><text x="4" y="51">B</text>${rows[1]}</g>
      ${marker}
    </svg>`
    el('caseA').textContent = 'A  ' + a.toFixed(4) + ' V'
    el('caseB').textContent = 'B  ' + b.toFixed(4) + ' V'
    el('caseGap').textContent = 'Gap  ' + gap.toFixed(1) + ' mV'
    if (!caseStep && !advancing)
      el('caseFeedback').textContent = separate
        ? 'The bands are separate. Is this the widest possible bound?'
        : 'The bands overlap. A reading in the overlap would fit both models.'
    return reading
  }
  function chooseMeasurement(channel, bound) {
    if (advancing || caseStep) return
    selectedChannel = channel
    caseBound = bound
    refreshCase()
  }
  el('caseBus').onclick = () => chooseMeasurement('bus', caseBound)
  el('casePack').onclick = () => chooseMeasurement('pack', caseBound)
  el('caseBound').oninput = (e) => chooseMeasurement(selectedChannel, e.target.valueAsNumber)
  function acceptCase(message) {
    advancing = true
    el('caseFeedback').className = 'correct'
    el('caseFeedback').textContent = message
    for (const ctrl of el('caseLab').querySelectorAll(
      '#caseInputs :is(button,input),#caseChoices button'
    ))
      ctrl.disabled = true
    const action = el('caseCheck')
    action.hidden = false
    action.textContent = caseStep === evidence.length - 1 ? 'Finish case' : 'Continue'
    action.focus({ preventScroll: true })
    action.scrollIntoView({ block: 'nearest' })
  }
  function renderCase(focus) {
    advancing = false
    const finished = caseStep === evidence.length
    if (caseStep) {
      selectedChannel = 'pack'
      caseBound = 20
    }
    for (const ctrl of el('caseInputs').querySelectorAll('button,input')) ctrl.disabled = !!caseStep
    el('caseInputs').hidden = !!caseStep
    el('caseChart').hidden = finished
    el('caseStep').textContent = finished
      ? 'Case complete'
      : 'Exercise ' + (caseStep + 1) + ' of ' + evidence.length
    el('casePrompt').textContent = finished
      ? 'Preserve the evidence for the next revision.'
      : evidence[caseStep].title
    el('caseText').textContent = finished
      ? 'If a future board removes the pack test point, both models will still produce the same bus voltage. Record the lost diagnostic coverage in the design review.'
      : evidence[caseStep].detail
    el('caseChoices').replaceChildren()
    el('caseFeedback').className = ''
    el('caseFeedback').textContent = ''
    el('caseCheck').hidden = !!caseStep
    el('caseCheck').textContent = 'Check setup'
    el('caseOpen').hidden = !finished
    const reading = refreshCase()
    if (caseStep && !finished) {
      const drift = evidence[caseStep].drift
      const options = drift
        ? [
            [0, 'None'],
            [3, '3 samples'],
            [5, '5 samples'],
            [8, 'All 8 samples'],
          ]
        : decisions
      for (const [id, label] of options) {
        const btn = make('button', label)
        btn.type = 'button'
        btn.onclick = () => {
          if (id === reading.decision) return acceptCase(evidence[caseStep].explanation)
          el('caseFeedback').textContent = drift
            ? 'Divide each voltage drop by 2 A. Only values from 15 to 25 mΩ are within tolerance.'
            : caseStep === 1
              ? 'Compare the timestamp of the reading to the timestamp of the current.'
              : 'Check both ranges. The dashed line is the simulated reading. Does it lie within either band?'
        }
        el('caseChoices').append(btn)
      }
    }
    if (focus) {
      el('casePrompt').focus({ preventScroll: true })
      el('caseLab').querySelector('.caseQuestion').scrollIntoView({ block: 'start' })
    }
  }
  el('caseCheck').onclick = () => {
    if (advancing) {
      caseStep++
      saveCase()
      renderCase(true)
      return
    }
    const { gap, separate } = refreshCase()
    if (!gap)
      el('caseFeedback').textContent =
        'Both models have 80 mΩ in series. Try a different measurement point.'
    else if (!separate)
      el('caseFeedback').textContent =
        'Each bound reaches toward the other. Their sum must be smaller than the gap.'
    else if (caseBound + 1 < gap / 2)
      el('caseFeedback').textContent =
        'These bands separate, but a wider bound would also work. Try increasing it.'
    else
      acceptCase(
        'Correct. The 91.5 mV gap exceeds twice 45 mV. At ±46 mV the bands already overlap.'
      )
  }
  el('caseReset').onclick = () => {
    caseStep = 0
    selectedChannel = 'bus'
    caseBound = 50
    saveCase()
    renderCase(true)
  }

  // The two worked examples use different inputs from the graded exercises.
  const guide = {
    foundations: {
      formula: 'd = v × t',
      note: 'Move the trainer to the flag. Each second adds 36 m.',
      title: 'Read a flight test',
      level: 'Beginner',
      outcome:
        'Time a flight to a waypoint, convert speed readings and investigate a missing warning.',
      icon: 'M2 13h6l4-10 3 17 3-7h4',
      examples: [
        'At 12 m/s, a vehicle travels 12 metres each second. To cover 60 m it needs 60 ÷ 12 = 5 seconds.',
        'At 10 m/s you cover 36,000 metres in one hour (3,600 seconds). Dividing by 1,000 gives 36 km/h.',
      ],
    },
    aerospace: {
      formula: 'AR = b² / S',
      note: 'The tip chord stays half the root chord as you change the span.',
      title: 'Size a wing for flight',
      level: 'Intermediate',
      outcome:
        'Adjust the span of a tapered wing. Then predict how much lift changes when you double the airspeed.',
      icon: 'M2 11 12 5l10 6v4l-10-3-10 3zM12 5v14m-4 0 4-2 4 2',
      examples: [
        'For a wing with an 8 m span and 1.5 m mean chord, the area is 8 × 1.5 = 12 m². Its aspect ratio is 8² ÷ 12 ≈ 5.33.',
        'With air density 1.1 kg/m³ and speed 10 m/s, dynamic pressure is ½ × 1.1 × 10² = 55 Pa.',
      ],
    },
    cad: {
      formula: 'm = ρ × A × t',
      note: 'The slotted profile has 2,200 mm² of material.',
      title: 'Design a lightweight plate',
      level: 'Beginner',
      outcome:
        'Extrude an aluminum plate to hit a mass target. Work out what a cut removes and spot a missing slot in a model.',
      icon: 'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10M7 5l10 5',
      examples: [
        'A 1,000 mm² profile extruded 3 mm gives 3,000 mm³ or 3 cm³. At 2.7 g/cm³ the plate weighs 8.1 g.',
        'Removing a 20 × 10 × 2 mm block removes 400 mm³ or 0.4 cm³. In aluminum that saves 0.4 × 2.7 = 1.08 g.',
      ],
    },
    electrical: {
      formula: 'I = P / (η × V)',
      note: 'Include the 18 W fixed load and the converter’s 90% efficiency.',
      title: 'Budget onboard power',
      level: 'Intermediate',
      outcome:
        'Fit a computer into a 24 V power budget, estimate heat lost in the wiring and check the voltage at the load.',
      icon: 'M6 6h12v12H6zM9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M10 10h4v4h-4z',
      examples: [
        'A 12 V source supplying 3 A delivers 36 W. A converter at 90% efficiency passes on 32.4 W. A 10 W radio leaves 22.4 W for other loads.',
        'A cable carrying 3 A with 0.2 Ω resistance dissipates 3² × 0.2 = 1.8 W as heat.',
      ],
    },
    chemistry: {
      formula: 'T = Σ(mᵢTᵢ) / Σmᵢ',
      note: 'The samples have equal heat capacity per gram. Assume no heat loss.',
      title: 'Balance a water bath',
      level: 'Beginner',
      outcome:
        'Mix two water samples at different temperatures, estimate the energy needed to heat them and explain a low reading.',
      icon: 'M9 3v7L3 20q0 1 1 1h16q1 0 1-1l-6-10V3M7 3h10M7 14h10',
      examples: [
        'Mixing 100 g of water at 30 °C with 200 g at 60 °C gives (100 × 30 + 200 × 60) ÷ 300 = 50 °C if no heat escapes.',
        'Warming 2 kg of water by 5 °C takes 2 × 4.18 × 5 = 41.8 kJ, ignoring losses.',
      ],
    },
    validation: {
      formula: 'RMSE = √mean(e²)',
      note: 'Residuals can cancel each other. Their squares cannot.',
      title: 'Calibrate an altitude model',
      level: 'Intermediate',
      outcome:
        'Correct a bias in three altitude predictions. Combine measurement uncertainties and choose a fair test for the correction.',
      icon: 'M3 3v17h18M6 16 19 5M7 8h1m6 5h1m4-2h1',
      examples: [
        'If a model reads 4 m and 6 m too low, add their average, 5 m. Errors of −1 m and +1 m remain, giving a root mean square error of 1 m.',
        'With independent standard uncertainties of 5 m and 12 m, the uncertainty of a difference is √(5² + 12²) = 13 m.',
      ],
    },
  }

  // These schematic views only interpolate numbers from the course models.
  // The readouts alongside each figure are its accessible text equivalent.
  const trackStart = 112,
    trackLength = 338
  function illustrate(node, id, x, y) {
    const text = (a, b, label, cls = '') => `<text x="${a}" y="${b}" class="${cls}">${label}</text>`
    const line = (d, cls = '') => `<path d="${d}" class="${cls}"/>`
    const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
    let art
    if (id === 'foundations') {
      const pos = (d) => trackStart + (trackLength * d) / 540
      const at = pos(y)
      const goal = pos(360)
      art =
        line('M25 76H535', 'datum') +
        line('M112 127 H450 M112 118 V132 M450 119 V132', 'guide') +
        repeat(16, (i) => line(`M${pos(36 * i)} 127v${i % 5 ? 4 : 9}`, 'guide')) +
        text(112, 155, '0 m') +
        text(450, 155, '540 m') +
        line(`M${goal} 14V136`, 'target') +
        text(goal, 155, '360 m', 'gold') +
        line(`M${goal} 14h22l-5 6 5 6h-22z`, 'flag') +
        line(`M112 127H${at}V89`, 'trace') +
        `<circle class="point" cx="${at}" cy="127" r="4"/>` +
        `<g transform="translate(${at},76)">
          <ellipse cx="98" cy="0" rx="2.5" ry="30" class="prop"/>
          <path class="shellFill" d="M-93 -6l-11-31 9 1q4 0 8 4l22 24 42 2 14-16q3-4 9-4l30 1q10 0 23 15l30 3q12 1 12 8l-5 7-42 8-57 1-66-14-16-1z"/>
          <path class="shade" d="M-90 0l137 4 46-1-3 4-42 8-57 1-66-14z"/>
          <path class="glass" d="M-20-7l14-14 10-1 2 16zM8-22l17 1 4 15H10zM29-21q9 1 20 13H33z"/>
          <path class="ink" d="M7-5l3 17H31l-1-17M70-8l-1 17M91-4l-7 1v3h8M-90-6l-9-29M-82-14l-4 4M14-2h4"/>
          <path class="shellFill" d="M-36-26q-4-4 9-5h68q6 1 6 5zM-100-8h30l8 3h-44zM95-2q9-1 11 3l-11 2z"/>
          <path class="steel" d="M1 15l-13-40M-10 15l-5 9M74 10l3 12"/>
          <path class="stripe" d="M-83-4L5 1l57 1-57 3z"/>
          <g class="glass"><ellipse cx="-15" cy="25" rx="8" ry="5"/><ellipse cx="78" cy="24" rx="6" ry="4"/></g>
          <path class="ink" d="M-92 -9l-6 -21M-86 -12h17M-78 -9l-3 -6M63 -4h7M63 -2h7M63 0h7M33 5h13v7M7 -19l1 11M29 -18l2 11"/>
          <path class="highlight" d="M8 -20l9 10M13 -20l9 10M32 -19l8 9M-8 -18l5 8"/>
          <circle class="shellFill" cx="-15" cy="25" r="2.2"/><circle class="shellFill" cx="78" cy="24" r="2"/>
        </g>` +
        line('M97 22h47l-7-4m7 4-7 4', 'guide') +
        text(60, 27, '36 m/s')
    } else if (id === 'aerospace') {
      const h = 15 * x
      art =
        line(`M${280 - h} 89L280 57l${h} 32v30H${280 - h}Z`, 'shellFill') +
        line(`M${280 - h} 110L280 102l${h} 8v9H${280 - h}Z`, 'shade') +
        repeat(19, (i) =>
          line(`M${280 + (h * (i - 9)) / 10} ${57 + 3.2 * Math.abs(i - 9)}V119`, 'ink')
        ) +
        line(`M${280 - h} 80V25m0 7h${h * 2}m0-7v55M280 50V130`, 'target') +
        text(280, 23, fmt(x) + ' m', 'gold') +
        text(280, 150, 'Root 2 m') +
        text(280 + h, 150, 'Tip 1 m')
    } else if (id === 'cad') {
      const t = x * 3
      art =
        `<g transform="translate(0 ${-t / 2})">` +
        line(`M146 75l165 50 104-55v${t}L311 ${125 + t} 146 ${75 + t}z`, 'shade') +
        line(`M311 125v${t}`, 'ink') +
        line('M146 75l165 50 104-55-165-50Z M240 70l26-14 55 17-26 14Z', 'shellFill') +
        line(
          `M240 70l26-14 55 17 -${Math.min(t * 1.16, 26)} ${(Math.min(t * 1.16, 26) * 14) / 26}L${266 - Math.min(26, t * 1.16)} ${56 + (Math.min(26, t * 1.16) * 14) / 26}Z`,
          'shade'
        ) +
        line(`M421 70h18m-9 0v${t}m-9 0h18M151 ${85 + t}l150 46M134 69l104-55`, 'target') +
        text(475, 75 + t / 2, fmt(x) + ' mm', 'gold') +
        text(211, 133 + t, '60 mm') +
        text(151, 32, '40 mm') +
        '</g>'
    } else if (id === 'electrical') {
      art =
        line('M95 87H154 M254 87H310V40H376M310 87V135H376', 'guide') +
        line('M27 65h68v44H27zM154 65h100v44H154zM376 18h156v44H376z', 'device') +
        line('M376 113h156v44H376Z', 'target') +
        line(`M376 157h${(156 * x) / 36}`, 'trace') +
        text(61, 92, '24 V') +
        text(125, 55, fmt(y) + ' A', 'mint') +
        text(204, 92, '90%') +
        text(454, 45, 'Fixed 18 W') +
        text(454, 140, 'Computer ' + fmt(x) + ' W', 'gold')
    } else if (id === 'chemistry') {
      const vessel = (a, m, temp, cls) =>
        `<g transform="translate(${a},0)">` +
        line(`M-43 122v-${m / 8}h86V122Z`, cls) +
        line('M-49 22h6v100h86V22h6M-43 57h15m-15 22h9m-9 21h15', 'guide') +
        text(0, 18, fmt(temp) + ' °C') +
        text(0, 148, m + ' g') +
        '</g>'
      art =
        vessel(91, 250, 20, 'water') +
        text(185, 89, '+') +
        vessel(279, x, 60, 'warm') +
        text(373, 89, '=') +
        vessel(467, 250 + x, y, 'mixed')
    } else {
      art =
        line('M280 26V156', 'guide') +
        text(280, 18, '0 m') +
        repeat(3, (i) => {
          const residual = 3 - i - x
          const len = residual * 32
          const b = 51 + i * 43
          return (
            text(50, b + 5, '#' + (i + 1)) +
            line(`M280 ${b}h${len}`, residual < 0 ? 'negative' : 'positive') +
            text(280 + len + (residual < 0 ? -34 : 34), b + 5, fmt(residual) + ' m')
          )
        })
    }
    node.innerHTML = `<svg viewBox="0 0 560 172" aria-hidden="true" focusable="false">${art}</svg>`
  }
  // Convert pointer coordinates through SVG letterboxing. The normal slider
  // remains the keyboard equivalent and the single source of snapped values.
  function bindWaypoint(figure, id, range) {
    const enabled = id === 'foundations'
    figure.classList.toggle('waypoint', enabled)
    function move(event) {
      const svg = figure.querySelector('svg')
      const matrix = svg?.getScreenCTM()
      if (!matrix) return
      const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
      const fraction = Math.max(0, Math.min(1, (pt.x - trackStart) / trackLength))
      range.value = Number(range.min) + fraction * (range.max - range.min)
      range.oninput()
    }
    figure.onpointerdown = enabled
      ? (event) => {
          if (!event.isPrimary || event.button !== 0) return
          figure.setPointerCapture(event.pointerId)
          move(event)
        }
      : null
    figure.onpointermove = enabled
      ? (event) => {
          if (figure.hasPointerCapture(event.pointerId)) move(event)
        }
      : null
  }
  function selectedLesson(course) {
    const keys = course.lessons.map((_, i) => course.id + '/' + (i + 1))
    if (keys.includes(state.last) && !state.solved[state.last]) return state.last
    return keys.find((key) => !state.solved[key]) || keys[0]
  }
  const resume = () => (state.solved[state.last] ? next(state, state.last) : state.last)
  // Only evaluate each position once. CAD samples build real extruded meshes.
  const sampled = new Map()
  function sampleAt(lab, x) {
    if (!sampled.has(lab)) sampled.set(lab, new Map())
    const cache = sampled.get(lab)
    const index = Math.round((x - lab.min) / lab.step)
    if (!cache.has(index)) cache.set(index, lab.model(x))
    return cache.get(index)
  }
  // Run the constant-speed preview in real time, on demand.
  const play = el('playPreview')
  let playback
  function displayPlayback(playing) {
    const label = (playing ? 'Pause' : 'Play') + ' flight preview'
    play.setAttribute('aria-label', label)
    play.title = label
    play
      .querySelector('path')
      .setAttribute('d', playing ? 'M4 2h4v14H4zM11 2h4v14h-4z' : 'M4 2l11 7-11 7Z')
  }
  function pause() {
    if (!playback) return
    clearInterval(playback)
    playback = null
    displayPlayback(false)
    el('sampleReading').removeAttribute('aria-live')
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('pagehide', pause)
  function contents(course) {
    pause()
    const { id, lessons } = course
    const info = guide[id]
    const lab = lessons[0]
    document.title = info.title + ' | SWORT Academy'
    el('name').textContent = info.title
    el('outcome').textContent = info.outcome
    el('subject').textContent =
      'Course ' + numbered(courses.indexOf(course)) + ' of ' + numbered(courses.length - 1)
    el('level').textContent = info.level
    el('quantity').textContent = lab.y
    el('illustrationTitle').textContent = lab.title
    const unit = lab.dimension ? ' ' + lab.dimension : ''
    el('targetLabel').textContent = 'Target ' + fmt(lab.goal) + unit
    el('formula').textContent = info.formula
    el('modelNote').textContent = info.note
    el('unitProgress').textContent =
      lessons.filter((_, i) => state.solved[id + '/' + (i + 1)]).length +
      ' of ' +
      lessons.length +
      ' complete'
    const control = el('sampleInput')
    const original =
      control.dataset.course === id && onStep(control.valueAsNumber, lab)
        ? control.value
        : lab.start
    control.min = lab.min
    control.max = lab.max
    control.step = lab.step
    control.value = original
    control.dataset.course = id
    el('sampleLabel').textContent = lab.x
    function sample() {
      const n = control.valueAsNumber
      const y = sampleAt(lab, n)
      control.setAttribute('aria-valuetext', fmt(n) + ' ' + lab.unit)
      el('sampleReading').textContent =
        fmt(n) + ' ' + lab.unit + '   →   ' + lab.y + ' ' + fmt(y) + ' ' + lab.dimension
      el('magnitude').textContent = fmt(y) + unit
      const delta = y - lab.goal
      el('targetGap').textContent =
        Math.abs(delta) < 1e-8
          ? 'On target'
          : fmt(Math.abs(delta)) + unit + (delta < 0 ? ' below target' : ' above target')
      illustrate(el('sample'), id, n, y)
    }
    control.oninput = () => {
      pause()
      sample()
    }
    control.onpointerdown = pause
    bindWaypoint(el('sample'), id, control)
    play.hidden = id !== 'foundations'
    play.onclick = () => {
      if (playback) return pause()
      const start = performance.now()
      const initial = control.valueAsNumber === lab.max ? lab.min : control.valueAsNumber
      displayPlayback(true)
      el('sampleReading').setAttribute('aria-live', 'off')
      const tick = () => {
        const seconds = initial + (performance.now() - start) / 1000
        const t = Math.min(lab.max, Math.floor(seconds * 10) / 10)
        if (t !== control.valueAsNumber) {
          control.value = t
          sample()
        }
        if (t >= lab.max) pause()
      }
      playback = setInterval(tick, 50)
      tick()
    }
    sample()
    const coursePath = selectedLesson(course)
    const started = lessons.some((_, i) => {
      const key = id + '/' + (i + 1)
      return state.solved[key] || state.misses[key]
    })
    el('begin').textContent = state.solved[coursePath]
      ? 'Review course'
      : started || paths.get(coursePath).i
        ? 'Resume course'
        : 'Start course'
    el('begin').href = '#' + coursePath
    const list = el('syllabus')
    list.replaceChildren()
    lessons.forEach((lesson, i) => {
      const key = id + '/' + (i + 1)
      const link = make('a', undefined, state.solved[key] ? 'complete' : '')
      link.href = '#' + key
      if (key === coursePath && !state.solved[key]) link.setAttribute('aria-current', 'step')
      link.append(
        make('small', numbered(i)),
        make('span', lesson.title),
        make('small', steps[i]),
        make('span', state.solved[key] ? '' : '→', 'indicator')
      )
      if (state.solved[key])
        link.setAttribute('aria-label', lesson.title + ', complete. Review ' + steps[i])
      list.append(link)
    })
  }
  let active, input, slider, refreshPlot
  const steps = ['Lab', 'Calculate', 'Decide']
  const done = () => Object.keys(state.solved).length
  const numbered = (n) => String(n + 1).padStart(2, '0')
  function navigation() {
    el('score').textContent = done() + ' / ' + paths.size
    el('meter').max = paths.size
    el('meter').value = done()
    const { course, path } = active
    const inCase = !el('caseLab').hidden
    el('caseLink').hidden = inCase
    el('caseExit').hidden = !inCase
    el('course').hidden = inCase
    el('caseNotice').hidden = !inCase
    el('storage').hidden = inCase
    const practiceKeys = Object.keys(state.misses).sort((a, b) => state.misses[b] - state.misses[a])
    el('revisionQueue').hidden = !practiceKeys.length || inCase
    el('reviewCount').textContent = practiceKeys.length
    el('trouble').replaceChildren()
    for (const key of practiceKeys) {
      const link = make('a', paths.get(key).lesson.title)
      link.href = '#' + key
      if (path === key) link.setAttribute('aria-current', 'page')
      el('trouble').append(link)
    }
    el('tracks').replaceChildren()
    el('course').replaceChildren()
    courses.forEach((c, i) => {
      const total = c.lessons.length
      const solved = c.lessons.filter((_, j) => state.solved[c.id + '/' + (j + 1)]).length
      const count = solved + '/' + total
      const link = make('a', undefined, solved === total ? 'complete' : '')
      link.href = '#courses/' + c.id
      const icon = make('span', undefined, 'courseIcon')
      icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${guide[c.id].icon}"/></svg>`
      link.append(icon, c.name, make('small', count))
      const option = make('option', c.name + '   ·   ' + count)
      option.value = c.id
      if (!inCase && c === course) {
        link.setAttribute('aria-current', 'page')
        option.selected = true
      }
      el('tracks').append(link)
      el('course').append(option)
    })
    const dest = resume()
    const remain = el('resumeLesson')
    remain.hidden =
      !el('summary').hidden ||
      (dest !== 'complete' &&
        (paths.get(dest).course === course || (!done() && !Object.keys(state.misses).length)))
    remain.href = '#' + dest
    remain.textContent =
      dest === 'complete' ? 'View results' : 'Resume ' + paths.get(dest).course.name + ' →'
    el('unit').textContent = '← ' + course.name
    el('unit').href = '#courses/' + course.id
    el('steps').replaceChildren()
    course.lessons.forEach((_, i) => {
      const key = course.id + '/' + (i + 1)
      const link = make('a', steps[i], state.solved[key] ? 'complete' : '')
      if (key === path) link.setAttribute('aria-current', 'step')
      if (state.solved[key]) link.setAttribute('aria-label', steps[i] + ', complete')
      link.href = '#' + key
      el('steps').append(link)
    })
    el('studio').href = inCase ? 'diagnosis.html' : course.desk
    el('studio').textContent = inCase ? 'Open diagnostics' : 'Open ' + course.deskName
  }

  function clearCheck() {
    el('feedback').textContent = ''
    el('check').hidden = false
    el('next').hidden = true
  }
  function numeric(lesson) {
    input = make('input')
    input.type = 'number'
    input.id = 'answer'
    input.step = 'any'
    input.inputMode = 'decimal'
    input.required = true
    input.setAttribute('aria-describedby', 'units')
    const units = make('span', lesson.unit)
    units.id = 'units'
    const row = make('div', undefined, 'valueEntry')
    row.append(input, units)
    el('control').append(row)
    if (lesson.model) {
      slider = make('input')
      slider.type = 'range'
      slider.setAttribute('aria-label', lesson.x + ' in ' + lesson.unit)
      for (const element of [slider, input]) {
        element.min = lesson.min
        element.max = lesson.max
        element.step = lesson.step
        element.value = lesson.start
      }
      row.prepend(slider)
      refreshPlot = plot(lesson)
      bindWaypoint(el('work').querySelector('.figure'), active.course.id, slider)
      slider.oninput = () => {
        clearCheck()
        input.value = slider.value
        refreshPlot()
      }
      refreshPlot()
    }
    input.oninput = () => {
      clearCheck()
      if (lesson.model) {
        if (onStep(input.valueAsNumber, lesson)) slider.value = input.value
        refreshPlot()
      }
    }
  }
  function choices(lesson) {
    el('control').setAttribute('role', 'radiogroup')
    el('control').setAttribute('aria-labelledby', 'prompt')
    lesson.options.forEach((text, i) => {
      const radio = make('input')
      radio.type = 'radio'
      radio.name = 'choice'
      radio.value = i
      radio.onchange = clearCheck
      const label = make('label', undefined, 'option')
      label.append(radio, text)
      el('control').append(label)
    })
  }

  function plot(lab) {
    const readings = make('div', undefined, 'readouts')
    const outputs = [lab.x, lab.y, 'Target'].map((label) => {
      const box = make('div'),
        output = make('output')
      output.setAttribute('aria-label', label)
      box.append(make('span', label, 'axis'), output)
      readings.append(box)
      return output
    })
    const canvas = make('canvas')
    canvas.id = 'plot'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute(
      'aria-label',
      lab.y + ' as a function of ' + lab.x + '. Use the slider to inspect values.'
    )
    const model = make('div', undefined, 'model')
    const figure = make('div', undefined, 'figure')
    const graph = make('div', undefined, 'lessonGraph')
    const heading = make('div', undefined, 'graphLabels')
    heading.append(
      make('span', lab.y + (lab.dimension ? ' (' + lab.dimension + ')' : '')),
      make('span', lab.x + ' (' + lab.unit + ')')
    )
    graph.append(heading, canvas)
    model.append(figure, graph)
    el('work').append(model, readings)
    const count = Math.round((lab.max - lab.min) / lab.step)
    const samples = Array.from({ length: count + 1 }, (_, i) =>
      sampleAt(lab, lab.min + i * lab.step)
    )
    const ceiling = Math.max(...samples)
    const magnitude = 10 ** Math.floor(Math.log10(ceiling / 4))
    const interval =
      [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * magnitude * 4 >= ceiling) * magnitude
    const max = interval * 4
    const left = 45,
      right = 21,
      top = 17,
      bottom = 28
    const show = (n) => fmt(n) + (lab.dimension ? ' ' + lab.dimension : '')
    outputs[2].textContent = show(lab.goal)
    const scrub = (e) => {
      const width = canvas.clientWidth - left - right
      const ratio = Math.min(1, Math.max(0, (e.offsetX - left) / width))
      const before = slider.value
      slider.value = lab.min + Math.round(ratio * count) * lab.step
      if (slider.value !== before || input.valueAsNumber !== slider.valueAsNumber) slider.oninput()
    }
    canvas.onclick = scrub
    canvas.onpointerdown = (e) => {
      if (e.isPrimary && e.button === 0) canvas.setPointerCapture(e.pointerId)
    }
    canvas.onpointermove = (e) => {
      if (e.isPrimary && canvas.hasPointerCapture(e.pointerId)) scrub(e)
    }
    let last
    return () => {
      const n = input.valueAsNumber,
        valid = onStep(n, lab),
        y = valid ? samples[Math.round((n - lab.min) / lab.step)] : 0
      if (valid) {
        if (last !== n) illustrate(figure, active.course.id, n, y)
        slider.setAttribute('aria-valuetext', fmt(n) + ' ' + lab.unit)
      } else figure.replaceChildren()
      last = n
      outputs[0].textContent = valid ? fmt(n) + ' ' + lab.unit : '...'
      outputs[1].textContent = valid ? show(y) : '...'
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      const scale = Math.min(devicePixelRatio || 1, 3)
      if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale)
      if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.lineWidth = 1
      const X = (t) => left + (w - left - right) * t,
        Y = (value) => h - bottom - ((h - top - bottom) * value) / max
      function line(x0, y0, x1, y1, color) {
        ctx.strokeStyle = color
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.stroke()
      }
      ctx.font = '12px PlexMono, monospace'
      ctx.fillStyle = '#adb4bd'
      const ticks = [6, 5, 4, 3, 2].find((n) => (w >= 410 || n < 5) && count % n === 0) || 1
      for (let i = 0; i <= ticks; i++) {
        const t = i / ticks,
          x = X(t)
        line(x, top, x, Y(0), '#2b3036')
        ctx.textAlign = 'center'
        ctx.fillText(fmt(lab.min + (lab.max - lab.min) * t), x, h - 9)
      }
      for (let i = 0; i <= 4; i++) {
        const value = interval * i,
          y = Y(value)
        line(left, y, X(1), y, '#32373d')
        ctx.textAlign = 'right'
        ctx.fillText(fmt(value), left - 8, y + 4)
      }
      ctx.setLineDash([5, 4])
      line(left, Y(lab.goal), X(1), Y(lab.goal), '#f4b557')
      ctx.setLineDash([])
      ctx.beginPath()
      samples.forEach((sample, i) => ctx.lineTo(X(i / count), Y(sample)))
      ctx.strokeStyle = '#f0f1ef'
      ctx.lineWidth = 1.8
      ctx.stroke()
      if (valid) {
        const x = X((n - lab.min) / (lab.max - lab.min))
        line(x, Y(y), x, Y(0), '#88c8aa')
        ctx.beginPath()
        ctx.arc(x, Y(y), 5, 0, 2 * Math.PI)
        ctx.fillStyle = '#88c8aa'
        ctx.fill()
      }
    }
  }

  function render(route, moveFocus = true) {
    pause()
    const finished = done() === paths.size
    const summary = route === 'complete' && finished
    const section = courses.find((c) => route === c.id)
    if (section) route = selectedLesson(section)
    const inCase = route === 'csia'
    const catalog = !summary && !inCase && !paths.has(route)
    const preview = courses.find((c) => route === 'courses/' + c.id)
    const previous = paths.get(resume()) || paths.get(state.last)
    const wasCatalog = !el('catalog').hidden
    active = paths.get(route) || paths.get(selectedLesson(preview || previous.course))
    if (!catalog && !summary && !inCase) {
      state.last = active.path
      save()
      if (location.hash !== '#' + active.path) history.replaceState(null, '', '#' + active.path)
    }
    const article = document.querySelector('article')
    article.hidden = document.querySelector('.stepbar').hidden = summary || catalog || inCase
    el('catalog').hidden = !catalog
    el('caseLab').hidden = !inCase
    el('summary').hidden = !summary
    refreshPlot = input = slider = null
    navigation()
    if (moveFocus) {
      el('revisionQueue').open = false
      window.scrollTo(0, 0)
    }
    if (inCase) {
      document.title = 'Battery or wiring? | SWORT Academy'
      renderCase(false)
      if (moveFocus) el('caseTitle').focus({ preventScroll: true })
      return
    }
    if (catalog) {
      contents(active.course)
      if (moveFocus) el('name').focus({ preventScroll: true })
      return
    }
    if (summary) {
      const missed = Object.keys(state.misses).length
      el('result').textContent =
        'You completed all ' +
        paths.size +
        ' exercises. ' +
        (paths.size - missed) +
        ' were correct on the first attempt. ' +
        (missed
          ? 'Review the lesson that took the most tries.'
          : 'Revisit the first lab or explore your own project.')
      document.title = 'Results | SWORT Academy'
      const review = el('reviewLessons')
      review.replaceChildren()
      const misses = Object.keys(state.misses).sort((a, b) => state.misses[b] - state.misses[a])
      if (misses.length) review.append(make('h3', 'Exercises to revisit'))
      for (const key of misses) {
        const link = make('a', paths.get(key).lesson.title)
        link.href = '#' + key
        link.append(make('small', state.misses[key] + ' incorrect'))
        review.append(link)
      }
      if (moveFocus) el('summary').querySelector('h2').focus()
      return
    }

    const { lesson } = active
    document.title = lesson.title + ' | SWORT Academy'
    el('title').textContent = lesson.title
    el('context').textContent = lesson.context
    el('prompt').textContent = lesson.prompt
    el('hint').open = false
    el('worked').open = false
    el('worked').hidden = !!lesson.options
    el('worked').querySelector('p').textContent = guide[active.course.id].examples[active.i] || ''
    el('check').textContent = state.solved[active.path] ? 'Check again' : 'Check answer'
    el('hint').querySelector('p').textContent = lesson.hint
    el('lessonNote').hidden = !lesson.model
    el('lessonFormula').textContent = guide[active.course.id].formula
    el('lessonModel').textContent = guide[active.course.id].note
    el('work').replaceChildren()
    el('control').replaceChildren()
    el('control').removeAttribute('role')
    el('control').removeAttribute('aria-labelledby')
    clearCheck()
    if (lesson.givens) {
      const strip = make('div', undefined, 'given')
      for (const [label, value] of lesson.givens) {
        const pair = make('div')
        pair.append(make('small', label), make('strong', value))
        strip.append(pair)
      }
      el('work').append(strip)
    }
    if (lesson.options) {
      el('prompt').removeAttribute('for')
      choices(lesson)
    } else {
      el('prompt').htmlFor = 'answer'
      numeric(lesson)
      const previewInput = el('sampleInput')
      if (wasCatalog && slider && previewInput.dataset.course === active.course.id) {
        slider.value = previewInput.value
        slider.oninput()
      }
    }
    if (moveFocus) el('title').focus({ preventScroll: true })
  }

  el('attempt').noValidate = true
  el('attempt').onsubmit = (event) => {
    event.preventDefault()
    const { lesson, path } = active
    const checked = el('control').querySelector('input:checked')
    const answer = input ? input.valueAsNumber : Number(checked?.value)
    const verdict = grade(lesson, answer)
    record(state, path, verdict)
    save()
    el('feedback').classList.toggle('pass', !!verdict.passed)
    el('feedback').textContent = verdict.message
    if (verdict.passed === false) {
      el('check').textContent = 'Try again'
      navigation()
    }
    if (verdict.passed) {
      navigation()
      const following = next(state, path)
      el('next').textContent =
        following === 'complete'
          ? 'View results'
          : paths.get(following).course === active.course
            ? 'Continue'
            : 'Next · ' + paths.get(following).course.name
      el('check').hidden = true
      el('next').hidden = false
      el('next').focus({ preventScroll: true })
    }
    if (verdict.passed) el('next').scrollIntoView({ block: 'nearest' })
    else el('feedback').scrollIntoView({ block: 'nearest' })
  }
  el('next').onclick = () => {
    location.hash = next(state, active.path)
  }
  el('retry').onclick = () => render(active.path)
  el('practice').onclick = () => {
    const keys = Array.from(paths.keys())
    keys.sort((a, b) => (state.misses[b] || 0) - (state.misses[a] || 0))
    location.hash = keys[0]
  }
  el('course').onchange = (e) => {
    location.hash = 'courses/' + e.target.value
  }
  window.addEventListener('hashchange', () => render(location.hash.slice(1)))
  window.addEventListener('resize', () => refreshPlot?.())
  // The project hub may have synced progress while this tab was in the background.
  function updateProgress() {
    try {
      merge(state, restore(DeviceProfile.storage().getItem(storageKey)))
      navigation()
      if (!el('catalog').hidden) contents(active.course)
    } catch {
      unavailable()
    }
  }
  window.addEventListener('storage', (e) => {
    if (e.key === storageKey) updateProgress()
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) updateProgress()
  })
  render(location.hash.slice(1), false)
  document.fonts.ready.then(() => refreshPlot?.())
}
