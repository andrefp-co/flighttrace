'use strict'
// The directory is local by default. Only an explicit search contacts api.github.com.
globalThis.ExploreProjects = (() => {
  const studies = [
    [
      'Electrical',
      'Teton accessory bus',
      'Inspect a 60 s replay with a 2.2 A limit. Save an independent copy for a wiring study.',
      'teton-project.json',
      'Save copy',
    ],
    [
      'Controls',
      'Motorized slide',
      'Open the Bench study to compare controller gains, drive resistance and return spring. Select Motorized slide if needed.',
      'index.html?coach=best&study=joint#bench',
      'Open study',
    ],
    [
      'Measurement',
      'PX4 vertical tracking',
      'Integrate climb rate and inspect disagreement with altitude from the same recording.',
      'validate.html#px4',
      'Inspect log',
    ],
    [
      'Electrical',
      'Controller board',
      'Editable KiCad layout, pad maps and placement data. Verify before manufacturing.',
      'docs/controller-layout.zip',
      'KiCad ZIP',
    ],
    [
      'Mechanical',
      'Drilled plate',
      'In CAD, open Solids. Cut a 6 mm bore through the sample plate and check the calculated volume.',
      'index.html#cad',
      'Open CAD',
    ],
    [
      'Process',
      'Two-stream mixer',
      'Balance mass and sensible heat for two liquid feeds, then adjust the outlet temperature.',
      'hub.html#process',
      'Open lab',
    ],
    [
      'Flight',
      'Flight deck',
      'Explore flight controls, local terrain and changing light with the JSBSim flight deck.',
      'deck.html',
      'Open deck',
    ],
  ]
  const sources = [
    [
      'Electrical',
      'pixhawk/Hardware',
      'Inspect published PX4 hardware designs and board revisions.',
    ],
    [
      'Electrical',
      'adafruit/Adafruit-Feather-M4-Express-PCB',
      'Compare the schematic and layout of a compact microcontroller board.',
    ],
    [
      'Electrical',
      'LibrePCB/LibrePCB',
      'Explore schematic, board and library management in an open EDA suite.',
    ],
    [
      'Electrical',
      'KiCad/kicad-source-mirror',
      'Read the KiCad development mirror. Contributions go through the upstream GitLab project.',
    ],
    [
      'Flight',
      'JSBSim-Team/jsbsim',
      'Explore aircraft definitions and the flight dynamics engine used by FlightTrace.',
    ],
    ['Controls', 'PX4/PX4-Autopilot', 'Inspect the flight stack behind PX4 logs and simulation.'],
    [
      'Controls',
      'ArduPilot/ardupilot',
      'Review control software for fixed wings, multicopters and ground vehicles.',
    ],
    [
      'Controls',
      'zephyrproject-rtos/zephyr',
      'Study real-time firmware, device drivers and supported boards.',
    ],
    ['Mechanical', 'FreeCAD/FreeCAD', 'Study a parametric modeler and its mechanical workbenches.'],
    [
      'Mechanical',
      'OpenFOAM/OpenFOAM-dev',
      'Browse finite-volume flow solvers and numerical methods.',
    ],
    [
      'Mechanical',
      'OpenMDAO/OpenMDAO',
      'Explore multidisciplinary model connections and optimization.',
    ],
    ['Process', 'Cantera/cantera', 'Explore thermodynamics and transport calculations.'],
    ['Process', 'CoolProp/CoolProp', 'Look up fluid property model implementations.'],
    ['Measurement', 'ethz-asl/kalibr', 'Review camera and inertial sensor calibration workflows.'],
  ]
  function filter(rows, discipline, term) {
    const terms = term.toLowerCase().trim().split(/\s+/)
    return rows.filter(
      ([kind, name, description]) =>
        (!discipline || kind === discipline) &&
        terms.every((t) => [kind, name, description].join(' ').toLowerCase().includes(t))
    )
  }
  function searchURL(term) {
    term = term.trim()
    if (term.length < 2 || term.length > 80 || !/^[\p{L}\p{N} .+#_-]+$/u.test(term))
      throw Error('Use 2 to 80 characters. Enter public keywords only.')
    const url = new URL('https://api.github.com/search/repositories')
    url.search = new URLSearchParams({
      q: term + ' is:public archived:false',
      sort: 'stars',
      order: 'desc',
      per_page: 20,
    })
    return url.href
  }
  function cleanRepos(data) {
    if (!Array.isArray(data?.items)) throw Error('GitHub did not return a project list.')
    const result = []
    for (const item of data.items.slice(0, 20)) {
      // Never use arbitrary HTML, avatar URLs or link targets from a search response.
      if (
        item?.private !== false ||
        typeof item.full_name !== 'string' ||
        !/^[a-z\d-]{1,39}\/[a-z\d_.-]{1,100}$/i.test(item.full_name) ||
        /\/\.{1,2}$/.test(item.full_name)
      )
        continue
      const stars =
        Number.isSafeInteger(item.stargazers_count) && item.stargazers_count >= 0
          ? item.stargazers_count.toLocaleString('en-US') + ' stars'
          : 'GitHub'
      const description =
        typeof item.description === 'string'
          ? item.description.slice(0, 220)
          : 'No description provided.'
      result.push([stars, item.full_name, description.replace(/[\u202A-\u202E\u2066-\u2069]/g, '')])
    }
    return result
  }
  const groups = [
    ['Mechanical', 'design', 'browser'],
    ['PCB and schematic', 'analogLink', 'boards', 'boardRevision', 'multilayer'],
    ['Power', 'bus'],
    ['Firmware and code', 'monitor', 'scripts'],
    ['Bench and limits', 'lab', 'review'],
    ['Process', 'processInputs'],
    ['Flight editor', 'draft'],
  ]
  // Ignore JSON object key ordering but preserve array (sample, part and vertex) order.
  function same(a, b, depth = 0) {
    if (depth > 96) throw Error('File structure is too deeply nested.')
    if (a === b) return true
    if (
      !a ||
      !b ||
      typeof a !== 'object' ||
      typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)
    )
      return false
    const keys = Object.keys(a)
    return (
      keys.length === Object.keys(b).length &&
      keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k], depth + 1))
    )
  }
  function difference(a, b) {
    const changes = []
    for (const [label, ...keys] of groups)
      if (keys.some((k) => !same(a.workspace?.[k], b.workspace?.[k]))) changes.push(label)
    for (const [key, label] of [
      ['p', 'Flight parameters'],
      ['rows', 'Recorded run'],
      ['pin', 'Reference run'],
    ])
      if (!same(a[key], b[key])) changes.push(label)
    const omit = (obj, known) =>
      Object.fromEntries(Object.entries(obj || {}).filter(([key]) => !known.includes(key)))
    if (
      !same(
        omit(
          a.workspace,
          groups.flatMap((g) => g.slice(1))
        ),
        omit(
          b.workspace,
          groups.flatMap((g) => g.slice(1))
        )
      ) ||
      !same(omit(a, ['workspace', 'p', 'rows', 'pin']), omit(b, ['workspace', 'p', 'rows', 'pin']))
    )
      changes.push('Project details')
    return changes
  }
  function measurements(p) {
    const { bus, design, multilayer, processInputs } = p.workspace
    return {
      'Full pack (V)': bus?.volts,
      'Capacity (Ah)': bus?.ah,
      'Pack resistance (mΩ)': bus?.resistance,
      'Peak servos (W)': bus?.servos,
      'Current limit (A)': bus?.limit,
      'Low voltage (V)': bus?.threshold,
      'CAD parts': design?.parts?.length,
      'PCB parts': multilayer?.parts?.length,
      'Flight mass (kg)': p.p?.mass,
      'Wing span (m)': p.p?.span,
      'Starting speed (m/s)': p.p?.speed,
      'Heat input (kW)': processInputs?.[8],
      'Outlet target (°C)': processInputs?.[9],
      'Flight samples': p.rows.length,
    }
  }
  function changedNumbers(a, b) {
    const baseline = measurements(a),
      candidate = measurements(b)
    return Object.keys(baseline)
      .filter(
        (key) =>
          Number.isFinite(baseline[key]) &&
          Number.isFinite(candidate[key]) &&
          baseline[key] !== candidate[key]
      )
      .map((key) => [key, baseline[key], candidate[key]])
  }
  function inspect(value) {
    if (
      !value ||
      value.version !== 'SWORT-1' ||
      !value.p ||
      typeof value.p !== 'object' ||
      Array.isArray(value.p) ||
      typeof value.workspace?.name !== 'string' ||
      value.workspace.name.length > 60 ||
      !Array.isArray(value.rows) ||
      !value.rows.length ||
      !value.rows.every((r) => Number.isFinite(r?.t))
    )
      throw Error('Select an exported FlightTrace project with a named workspace and recorded run.')
    return value
  }
  function add(to, tag, text, cls) {
    const node = document.createElement(tag)
    if (text !== undefined) node.textContent = text
    if (cls) node.className = cls
    to.append(node)
    return node
  }
  function button(to, label, click) {
    const b = add(to, 'button', label)
    b.type = 'button'
    b.onclick = click
    return b
  }
  function download(name, text, mime) {
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(new Blob([text], { type: mime }))
    anchor.download = name
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(anchor.href), 15000)
  }
  async function saveCopy(data, node, status) {
    node.disabled = true
    try {
      const p = DeviceProfile.portable(inspect(await data()))
      if (!globalThis.Revisions) throw Error('Local revision storage is unavailable.')
      await Revisions.add('Copy · ' + p.workspace.name, JSON.stringify(p))
      node.textContent = 'Saved'
      status.textContent = DeviceProfile.cloud
        ? 'Saved as a revision in this tab until sign-out. '
        : 'Saved as a separate local revision. '
      add(status, 'a', 'Review in Projects').href = 'hub.html#projects'
    } catch (error) {
      node.disabled = false
      status.textContent = error.message
    }
  }
  function share(root, project) {
    const left = add(root, 'div', undefined, 'xp-side')
    add(left, 'h3', 'Send a review copy')
    const ready = project?.workspace && project?.version === 'SWORT-1'
    if (ready) {
      const name = project.workspace.name
      add(left, 'strong', name)
      add(
        left,
        'p',
        'The snapshot includes saved geometry, code and recordings. Inspect it before sharing. Loose files and open editors stay on this device.'
      )
      button(left, 'Download snapshot', () =>
        download('FlightTrace-snapshot.json', JSON.stringify(project), 'application/json')
      )
    } else add(left, 'p', 'Open a project to create a review copy.')
    const right = add(root, 'div', undefined, 'xp-side')
    add(right, 'h3', 'Compare a received copy')
    add(
      right,
      'p',
      'Open a trusted SWORT-1 file to compare saved fields locally. Full validation runs on restore.'
    )
    const input = add(right, 'input')
    input.setAttribute('aria-label', 'Received FlightTrace project')
    input.type = 'file'
    input.accept = '.json'
    const report = add(right, 'div', undefined, 'xp-report')
    report.setAttribute('aria-live', 'polite')
    input.onchange = async () => {
      const f = input.files[0]
      if (!f) return
      input.disabled = true
      report.textContent = 'Reading…'
      try {
        if (f.size > 12000000) throw Error('Choose a file up to 12 MB.')
        const received = inspect(JSON.parse(await f.text()))
        const changes = ready ? difference(project, received) : null
        report.replaceChildren()
        add(report, 'strong', received.workspace.name)
        add(
          report,
          'p',
          received.rows.length.toLocaleString() +
            ' samples · ' +
            (f.size / 1024).toFixed(1) +
            ' KiB'
        )
        const summary = changes
          ? changes.length
            ? 'Changed fields by area · ' + changes.join(', ')
            : 'All saved fields match.'
          : 'No current project for comparison.'
        add(report, 'p', summary)
        const numbers = ready ? changedNumbers(project, received) : []
        if (numbers.length) {
          const table = add(report, 'table')
          add(table, 'caption', 'Selected parameter changes')
          const titles = add(add(table, 'thead'), 'tr')
          for (const text of ['Parameter', 'Local', 'Received'])
            add(titles, 'th', text).scope = 'col'
          const body = add(table, 'tbody')
          for (const [label, from, to] of numbers) {
            const row = add(body, 'tr')
            add(row, 'th', label).scope = 'row'
            add(row, 'td', from)
            add(row, 'td', to)
          }
        }
        const notes = add(report, 'textarea')
        notes.placeholder = 'Review notes for your collaborator'
        notes.setAttribute('aria-label', 'Review notes')
        notes.maxLength = 4000
        const status = add(report, 'p')
        const actions = add(report, 'div', undefined, 'xp-actions')
        const save = button(actions, 'Save as revision', () =>
          saveCopy(() => received, save, status)
        )
        button(actions, 'Download notes', () =>
          download(
            'FlightTrace-review.txt',
            [
              'SWORT / FlightTrace design review',
              'Compared against ' + (ready ? project.workspace.name : 'no local project'),
              'Received ' + received.workspace.name + ' (' + f.name + ')',
              summary,
              ...numbers.map(([key, from, to]) => key + ' changed from ' + from + ' to ' + to),
              'Field comparison only. Engineering review required.',
              notes.value,
            ].join('\n\n'),
            'text/plain'
          )
        )
      } catch (error) {
        report.textContent =
          error instanceof SyntaxError ? 'This file is not valid JSON.' : error.message
      } finally {
        input.value = ''
        input.disabled = false
      }
    }
  }
  function render(container, project) {
    if (!container) return
    container.replaceChildren()
    const tabs = add(container, 'div', undefined, 'xp-tabs')
    tabs.setAttribute('role', 'group')
    tabs.setAttribute('aria-label', 'Explore engineering projects')
    const library = add(container, 'div')
    const bar = add(library, 'div', undefined, 'xp-bar')
    const local = add(bar, 'input')
    local.type = 'search'
    local.setAttribute('aria-label', 'Filter this list')
    local.placeholder = 'Filter this list'
    const topic = add(bar, 'select')
    topic.setAttribute('aria-label', 'Engineering discipline')
    add(topic, 'option', 'All disciplines').value = ''
    for (const key of [...new Set([...sources, ...studies].map((s) => s[0]))].sort())
      add(topic, 'option', key)
    const online = add(library, 'div', undefined, 'xp-online')
    add(
      online,
      'p',
      'Search sends these keywords to GitHub. Keep private design details out of the query. No project files are sent.'
    )
    const form = add(online, 'form')
    const query = add(form, 'input')
    query.setAttribute('aria-label', 'Public GitHub keywords')
    query.placeholder = 'e.g. KiCad sensor board'
    query.autocomplete = 'off'
    query.type = 'search'
    query.maxLength = 80
    const submit = add(form, 'button', 'Search GitHub')
    submit.type = 'submit'
    const status = add(library, 'p', undefined, 'xp-status')
    status.setAttribute('role', 'status')
    const results = add(library, 'ul', undefined, 'xp-results')
    const comparison = add(container, 'div', undefined, 'xp-side-by-side')
    share(comparison, project)
    let page = 0,
      controller,
      remote = []
    function list() {
      const rows =
        page === 2 ? remote : filter(page === 1 ? sources : studies, topic.value, local.value)
      const kind = ['FlightTrace examples', 'curated repositories', 'GitHub results by stars'][page]
      status.textContent = rows.length + ' ' + kind
      results.replaceChildren()
      for (const [discipline, title, description, href, label] of rows) {
        const row = add(results, 'li')
        add(row, 'span', discipline)
        const details = add(row, 'div')
        add(details, 'strong', title)
        add(details, 'p', description)
        if (href === 'teton-project.json') {
          const save = button(row, label, () =>
            saveCopy(
              async () => {
                const response = await fetch(href)
                if (!response.ok) throw Error('Example unavailable. Reconnect to load the project.')
                return response.json()
              },
              save,
              status
            )
          )
        } else {
          const link = add(row, 'a', label || 'View source')
          if (href) {
            link.href = href
            if (href.endsWith('.zip')) link.download = 'FlightTrace-controller.zip'
          } else {
            link.href = 'https://github.com/' + title
            link.target = '_blank'
            link.rel = 'noopener noreferrer'
            link.setAttribute('aria-label', 'View ' + title + ' on GitHub in a new tab')
          }
        }
      }
      if (!rows.length && page !== 2) {
        status.textContent = 'No matches. '
        button(status, 'Clear filters', () => {
          local.value = ''
          topic.value = ''
          list()
        })
      }
    }
    function stop() {
      controller?.abort()
      controller = null
      submit.disabled = false
    }
    function show(i) {
      stop()
      page = i
      Array.from(tabs.children).forEach((b, k) =>
        b.setAttribute('aria-pressed', String(k === page))
      )
      library.hidden = page === 3
      comparison.hidden = page !== 3
      bar.hidden = page >= 2
      online.hidden = page !== 2
      if (page === 3) return
      local.value = ''
      topic.value = ''
      if (page === 2 && !remote.length) {
        status.textContent = 'Search public repositories, sorted by stars.'
        results.replaceChildren()
      } else list()
    }
    for (const [i, label] of [
      'Examples',
      'Open projects',
      'GitHub search',
      'Peer review',
    ].entries())
      button(tabs, label, () => show(i))
    local.oninput = topic.onchange = list
    query.oninput = () => {
      stop()
      remote = []
      results.replaceChildren()
      status.textContent = 'Press Search GitHub to send this query.'
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      stop()
      remote = []
      results.replaceChildren()
      const active = (controller = new AbortController())
      const timer = setTimeout(() => active.abort(), 12000)
      try {
        const url = searchURL(query.value)
        status.textContent = 'Searching GitHub…'
        submit.disabled = true
        const response = await fetch(url, {
          method: 'GET',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
          cache: 'no-store',
          signal: active.signal,
        })
        if ([403, 429].includes(response.status))
          throw Error('GitHub did not allow this search. Try later or use Open projects.')
        if (!response.ok) throw Error('GitHub search returned HTTP ' + response.status + '.')
        const rows = cleanRepos(await response.json())
        if (controller !== active) return
        remote = rows
        list()
      } catch (error) {
        if (controller === active)
          status.textContent =
            error.name === 'AbortError' || error instanceof TypeError
              ? 'Search unavailable. Open projects works offline.'
              : error.message
      } finally {
        clearTimeout(timer)
        if (controller === active) stop()
      }
    }
    show(0)
  }
  return {
    render,
    filter,
    searchURL,
    cleanRepos,
    difference,
    changedNumbers,
    inspect,
    sources,
    studies,
  }
})()
if (typeof module !== 'undefined') module.exports = globalThis.ExploreProjects
