'use strict'

// Use the same aircraft, geometry, power and heat calculations as the workspaces.
const Academy = (() => {
  const browser = typeof module === 'undefined'
  const aero = browser ? Aero : require('./dynamics')
  const profiles = browser ? Profiles : require('./profiles')
  const parts = browser ? Components : require('./components')
  const compute = browser ? Compute : require('./compute')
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

  const courses = [
    {
      id: 'foundations',
      name: 'Getting started',
      desk: 'index.html#flight',
      deskName: 'Flight',
      lessons: [
        {
          title: 'Meet a target',
          context:
            'A trainer moves at a steady 36 m/s over the ground. Drag the time slider or tap the chart to see how far it travels. The amber line marks the target.',
          prompt: 'How many seconds will it take to travel 360 m?',
          x: 'Time',
          unit: 's',
          start: 4,
          min: 0,
          max: 15,
          step: 1,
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
  return { courses, paths, grade, restore, record, merge, next, fmt, onStep }
})()

if (typeof module !== 'undefined') module.exports = Academy
else
  DeviceProfile.ready.then(() => {
    if (!DeviceProfile.locked) startAcademy()
  })

function startAcademy() {
  const { courses, paths, grade, restore, record, merge, next, fmt, onStep } = Academy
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

  let active, input, slider, refreshPlot
  const steps = ['Lab', 'Calculate', 'Decide']
  const done = () => Object.keys(state.solved).length
  const numbered = (n) => String(n + 1).padStart(2, '0')
  function navigation() {
    el('score').textContent = done() + ' / ' + paths.size
    el('meter').max = paths.size
    el('meter').value = done()
    const { course, path } = active
    el('tracks').replaceChildren()
    el('course').replaceChildren()
    courses.forEach((c, i) => {
      const total = c.lessons.length
      const solved = c.lessons.filter((_, j) => state.solved[c.id + '/' + (j + 1)]).length
      const count = solved + '/' + total
      const link = make('a', undefined, solved === total ? 'complete' : '')
      link.href = '#' + c.id
      link.append(make('small', numbered(i)), c.name, make('small', count))
      const option = make('option', numbered(i) + '   ' + c.name + '   ·   ' + count)
      option.value = c.id
      if (c === course) {
        link.setAttribute('aria-current', 'page')
        option.selected = true
      }
      el('tracks').append(link)
      el('course').append(option)
    })
    el('unit').textContent = course.name
    el('steps').replaceChildren()
    course.lessons.forEach((_, i) => {
      const key = course.id + '/' + (i + 1)
      const link = make('a', steps[i], state.solved[key] ? 'complete' : '')
      if (key === path) link.setAttribute('aria-current', 'step')
      if (state.solved[key]) link.setAttribute('aria-label', steps[i] + ', complete')
      link.href = '#' + key
      el('steps').append(link)
    })
    el('studio').href = course.desk
    el('studio').textContent = 'Open ' + course.deskName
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
      box.append(make('label', label), output)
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
    el('work').append(readings, canvas)
    const count = Math.round((lab.max - lab.min) / lab.step)
    const samples = Array.from({ length: count + 1 }, (_, i) => lab.model(lab.min + i * lab.step))
    const ceiling = Math.max(...samples)
    const magnitude = 10 ** Math.floor(Math.log10(ceiling / 4))
    const interval =
      [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * magnitude * 4 >= ceiling) * magnitude
    const max = interval * 4
    const left = 49,
      right = 21,
      top = 17,
      bottom = 28
    const show = (n) => fmt(n) + (lab.dimension ? ' ' + lab.dimension : '')
    outputs[2].textContent = show(lab.goal)
    const scrub = (e) => {
      const width = canvas.clientWidth - left - right
      const ratio = Math.min(1, Math.max(0, (e.offsetX - left) / width))
      slider.value = lab.min + Math.round(ratio * count) * lab.step
      slider.oninput()
    }
    canvas.onclick = scrub
    canvas.onpointerdown = (e) => {
      if (e.isPrimary && e.button === 0) canvas.setPointerCapture(e.pointerId)
    }
    canvas.onpointermove = (e) => {
      if (e.isPrimary && canvas.hasPointerCapture(e.pointerId)) scrub(e)
    }
    return () => {
      const n = input.valueAsNumber,
        valid = onStep(n, lab),
        y = valid ? lab.model(n) : 0
      outputs[0].textContent = valid ? fmt(n) + ' ' + lab.unit : '...'
      outputs[1].textContent = valid ? show(y) : '...'
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      const scale = Math.min(devicePixelRatio || 1, 3)
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.scale(scale, scale)
      const X = (t) => left + (w - left - right) * t,
        Y = (value) => h - bottom - ((h - top - bottom) * value) / max
      function line(x0, y0, x1, y1, color) {
        ctx.strokeStyle = color
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.stroke()
      }
      ctx.font = '11px PlexMono, monospace'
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
      line(left, Y(lab.goal), X(1), Y(lab.goal), '#edbd72')
      ctx.setLineDash([])
      ctx.beginPath()
      samples.forEach((sample, i) => ctx.lineTo(X(i / count), Y(sample)))
      ctx.strokeStyle = '#e5e8eb'
      ctx.lineWidth = 1.8
      ctx.stroke()
      if (valid) {
        const x = X((n - lab.min) / (lab.max - lab.min))
        line(x, Y(y), x, Y(0), '#85d8b6')
        ctx.beginPath()
        ctx.arc(x, Y(y), 5, 0, 2 * Math.PI)
        ctx.fillStyle = '#85d8b6'
        ctx.fill()
      }
    }
  }

  function render(route, moveFocus = true) {
    const finished = done() === paths.size
    const summary = route === 'complete' && finished
    const section = courses.find((c) => route === c.id)
    if (section) {
      const keys = section.lessons.map((_, i) => section.id + '/' + (i + 1))
      route = keys.find((key) => !state.solved[key]) || keys[0]
    }
    active = paths.get(route) || paths.get(state.last)
    state.last = active.path
    save()
    navigation()
    // Keep browser back and forward tied to a specific lesson after a course is completed.
    const canonical = '#' + (summary ? 'complete' : active.path)
    if (location.hash !== canonical) history.replaceState(null, '', canonical)

    const article = document.querySelector('article')
    article.hidden = document.querySelector('.stepbar').hidden = summary
    el('summary').hidden = !summary
    refreshPlot = input = slider = null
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
      if (moveFocus) el('summary').querySelector('h2').focus()
      return
    }

    const { lesson } = active
    document.title = lesson.title + ' | SWORT Academy'
    el('title').textContent = lesson.title
    el('context').textContent = lesson.context
    el('prompt').textContent = lesson.prompt
    el('hint').open = false
    el('hint').querySelector('p').textContent = lesson.hint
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
    }
    if (moveFocus) {
      el('title').focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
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
    if (verdict.passed) {
      navigation()
      const following = next(state, path)
      el('next').textContent = following === 'complete' ? 'View results' : 'Continue'
      el('check').hidden = true
      el('next').hidden = false
      el('next').focus({ preventScroll: true })
    }
    document.querySelector('.actions').scrollIntoView({ block: 'nearest' })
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
    location.hash = e.target.value
  }
  window.addEventListener('hashchange', () => render(location.hash.slice(1)))
  window.addEventListener('resize', () => refreshPlot?.())
  // The project hub may have synced progress while this tab was in the background.
  function updateProgress() {
    try {
      merge(state, restore(DeviceProfile.storage().getItem(storageKey)))
      navigation()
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
  const resume = state.solved[state.last] ? next(state, state.last) : state.last
  render(location.hash.slice(1) || resume, false)
  document.fonts.ready.then(() => refreshPlot?.())
}
