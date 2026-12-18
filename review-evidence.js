'use strict'
// A local association between a replay and two measurements. Digests prevent
// accidental mismatches. They do not authenticate an instrument or a browser.
globalThis.ReviewEvidence = (() => {
  const model = 'FlightTrace accessory bus · replay 1'
  const schema = 'swort.bus-evidence.1'
  const labels = ['Current · A', 'Bus · V']
  const scope = (k) => globalThis.DeviceProfile?.scope(k) ?? k
  const storage = () => (globalThis.DeviceProfile ? DeviceProfile.storage() : localStorage)
  const evidenceKey = (ref) => scope('swort.bus-evidence.1.' + ref.revision)
  const handoff = () => scope('swort.bus-validation.1')
  const finite = Number.isFinite
  const validHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
  const referenceOK = (x) => x?.model === model && validHash(x.revision) && validHash(x.run)
  async function digest(bytes) {
    if (!globalThis.crypto?.subtle)
      throw Error('Use HTTPS or localhost to identify an evidence record.')
    const input = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes
    const sum = await crypto.subtle.digest('SHA-256', input)
    return Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('')
  }
  async function reference(project, trace) {
    const revision = await digest(JSON.stringify(project))
    const run = await digest(JSON.stringify(trace))
    return { revision, model, run }
  }
  function packet(ref, trace) {
    if (!referenceOK(ref) || !trace?.length) throw Error('Reopen Engineering checks to link a run.')
    const { revision, model, run } = ref
    sessionStorage.setItem(handoff(), JSON.stringify({ revision, model, run, trace }))
  }
  async function receive() {
    const raw = sessionStorage.getItem(handoff())
    if (!raw || raw.length > 4e6)
      throw Error('Open Engineering checks in this tab and select Compare measurements.')
    const { revision, model, run, trace } = JSON.parse(raw)
    if (
      !referenceOK({ revision, model, run }) ||
      !Array.isArray(trace) ||
      trace.length < 2 ||
      trace.length > 20000 ||
      trace.some(
        (r, i) =>
          !r?.online ||
          !finite(r.t) ||
          !finite(r.current) ||
          !finite(r.bus_v) ||
          (i && r.t <= trace[i - 1].t)
      ) ||
      (await digest(JSON.stringify(trace))) !== run
    )
      throw Error('The handoff is incomplete. Start from Engineering checks again.')
    const t = trace.map((r) => r.t - trace[0].t)
    const signals = {
      [labels[0]]: { t, v: trace.map((r) => r.current) },
      [labels[1]]: { t, v: trace.map((r) => r.bus_v) },
    }
    return {
      ref: { revision, model, run },
      eventS: trace.some((r) => r.warning) ? trace.find((r) => r.warning).t - trace[0].t : null,
      signals,
      notes: [
        'Simulated converter input, with branch loads. Elapsed time starts at the first frame.',
      ],
    }
  }
  function signal(summary, unit) {
    const s = summary
    return {
      unit,
      count: s.matched,
      bias: s.bias,
      rmse: s.rmse,
      outside: s.outsideBand,
      bound: s.expandedUncertainty,
      start: s.start_s,
      end: s.end_s,
      skipped: s.outsideTimeRange + s.skippedInGaps,
      measurementStd: s.measurementStd,
      simulationStd: s.simulationStd,
    }
  }
  function cross(current, voltage, eventS = null) {
    // Exact timestamp matches only. Never interpolate a measured sensor to
    // create a spurious synchronized power reading.
    let n = 0,
      i = 0,
      j = 0,
      acc = 0,
      sq = 0,
      peak = 0,
      peakS = null,
      first = null,
      last = null,
      nearest = null
    while (i < current.time.length && j < voltage.time.length) {
      if (current.time[i] < voltage.time[j]) {
        i++
        continue
      }
      if (current.time[i] > voltage.time[j]) {
        j++
        continue
      }
      const error =
        current.measured[i] * voltage.measured[j] - current.predicted[i] * voltage.predicted[j]
      if (!finite(error) || !finite(sq + error * error))
        throw Error('Paired power exceeds the numeric range.')
      if (n === 0 || Math.abs(error) > peak) {
        peak = Math.abs(error)
        peakS = current.time[i]
      }
      first ??= current.time[i]
      last = current.time[i]
      if (eventS !== null) nearest = Math.min(nearest ?? Infinity, Math.abs(last - eventS))
      acc += error
      sq += error * error
      i++
      j++
      n++
    }
    if (n < 2)
      throw Error('Two synchronized V and A samples are required. Check acquisition times.')
    return {
      paired: n,
      biasW: acc / n,
      rmseW: Math.sqrt(sq / n),
      peakW: peak,
      peakS,
      first,
      last,
      eventS,
      nearest,
    }
  }
  function create(ref, measurement, mode, current, voltage, eventS = null, channels = [0, 1]) {
    if (
      current.summary.shift_s !== voltage.summary.shift_s ||
      current.summary.maximumGap_s !== voltage.summary.maximumGap_s
    )
      throw Error('Use the same alignment and gap settings for both signals.')
    const record = {
      schema,
      revision: ref.revision,
      run: ref.run,
      model,
      measurement,
      mode,
      shift: current.summary.shift_s,
      gap: current.summary.maximumGap_s,
      signals: [signal(current.summary, 'A'), signal(voltage.summary, 'V')],
      power: cross(current, voltage, eventS),
      channels,
    }
    if (mode !== 'independent') {
      for (const s of record.signals) {
        s.bound = null
        s.outside = null
        s.measurementStd = null
        s.simulationStd = null
      }
    }
    if (!valid(record, ref)) throw Error('Check comparison metadata and source selection.')
    return record
  }
  const whole = (n) => Number.isSafeInteger(n) && n >= 0
  const nonnegative = (n) => finite(n) && n >= 0
  const nullable = (n) => n === null || nonnegative(n)
  function valid(record, ref) {
    const r = record,
      p = r?.power
    return !!(
      referenceOK(ref) &&
      referenceOK(r) &&
      r.schema === schema &&
      r.revision === ref.revision &&
      r.run === ref.run &&
      validHash(r.measurement) &&
      finite(r.shift) &&
      finite(r.gap) &&
      r.gap > 0 &&
      ['independent', 'same-source', 'unconfirmed'].includes(r.mode) &&
      whole(p?.paired) &&
      p.paired >= 2 &&
      finite(p.biasW) &&
      nonnegative(p.rmseW) &&
      nonnegative(p.peakW) &&
      finite(p.peakS) &&
      finite(p.first) &&
      finite(p.last) &&
      p.first < p.last &&
      p.peakS >= p.first &&
      p.peakS <= p.last &&
      (p.eventS === null ? p.nearest === null : nonnegative(p.eventS) && nonnegative(p.nearest)) &&
      Array.isArray(r.channels) &&
      r.channels.length === 2 &&
      r.channels.every(whole) &&
      r.channels[0] !== r.channels[1] &&
      Array.isArray(r.signals) &&
      r.signals.length === 2 &&
      r.signals.every(
        (s, i) =>
          s?.unit === (i ? 'V' : 'A') &&
          whole(s.count) &&
          s.count >= p.paired &&
          whole(s.skipped) &&
          finite(s.bias) &&
          nonnegative(s.rmse) &&
          finite(s.start) &&
          finite(s.end) &&
          s.end > s.start &&
          nullable(s.simulationStd) &&
          nullable(s.measurementStd) &&
          (s.bound == null
            ? s.bound === null && s.outside === null
            : r.mode === 'independent' &&
              nonnegative(s.bound) &&
              whole(s.outside) &&
              s.outside <= s.count)
      )
    )
  }
  function read(ref) {
    if (!referenceOK(ref)) return null
    const raw = storage().getItem(evidenceKey(ref))
    if (!raw) return null
    const record = raw.length < 4096 ? JSON.parse(raw) : null
    if (!valid(record, ref))
      throw Error('Stored comparison does not match the reviewed model and replay. Compare again.')
    // Do not reflect arbitrary localStorage fields into an exported report.
    const pick = (obj, keys) => Object.fromEntries(keys.split(' ').map((k) => [k, obj[k]]))
    return {
      ...pick(record, 'schema revision run model measurement mode shift gap'),
      signals: record.signals.map((s) =>
        pick(s, 'unit count bias rmse outside bound start end skipped simulationStd measurementStd')
      ),
      power: pick(record.power, 'paired biasW rmseW peakW peakS first last eventS nearest'),
      channels: [...record.channels],
    }
  }
  function save(record, ref) {
    if (!valid(record, ref)) throw Error('Comparison changed or failed validation.')
    storage().setItem(evidenceKey(ref), JSON.stringify(record))
  }
  function remove(ref) {
    if (referenceOK(ref)) storage().removeItem(evidenceKey(ref))
  }
  // Relative effort levels: inspect the existing record, check an independent
  // source, then acquire another trace. They do not represent prices or risk.
  function next(metrics, comparison) {
    const choices = []
    const add = (effort, title, why) => choices.push({ effort, title, why })
    if (!metrics || metrics.cut_w || metrics.offline) {
      add(
        1,
        'Check the replay and supply state',
        'A disconnected branch or missing supply trace prevents a like-for-like comparison.'
      )
    } else {
      if (!comparison) {
        const t = metrics.firstS
        add(
          1,
          'Find synchronized input voltage and current',
          t != null
            ? 'Look near ' +
                Number(t.toFixed(3)) +
                ' s in existing records. Current alone cannot distinguish a demand increase from falling supply voltage.'
            : 'Start with the recorded peak demand. Compare the same electrical node in both records.'
        )
      } else {
        const p = comparison.power
        if (
          p.eventS !== null &&
          (p.first > p.eventS + 1e-8 || p.last < p.eventS - 1e-8 || p.nearest > comparison.gap)
        ) {
          add(
            1,
            'Find readings at the first limit crossing',
            'The nearest paired observation is ' +
              Number(p.nearest.toPrecision(4)) +
              ' s away from the predicted event at ' +
              Number(p.eventS.toFixed(3)) +
              ' s elapsed. Check whether the recording covers it.'
          )
        }
        if (
          comparison.signals.some((s) => s.skipped) ||
          comparison.power.paired < Math.max(...comparison.signals.map((s) => s.count))
        )
          add(
            1,
            'Check clock alignment and gaps',
            'Missing or asynchronous samples can move a transient. Inspect the matched interval before attributing a discrepancy.'
          )
        if (comparison.mode !== 'independent')
          add(
            1,
            'Check the signal sources',
            'A replay and a derived signal from the same estimator can agree despite a common error. Identify the actual sensors and calibration record.'
          )
        if (comparison.mode === 'independent' && comparison.signals.some((s) => s.bound === null))
          add(
            1,
            'Find the measurement and model uncertainties',
            'Obtain calibration and model error estimates. Residual magnitude alone cannot distinguish expected noise from a mismatch.'
          )
        if (comparison.signals.some((s) => s.outside > 0))
          add(
            1,
            'Inspect the largest residual',
            'Check timestamps, scaling and the response to a load change. A disagreement can arise from a sensor offset or an unmodeled load.'
          )
        add(
          2,
          'Compare a separate power reference',
          'Use an independently recorded power channel at the same node to distinguish sensor disagreement from a real demand shift.'
        )
      }
      add(
        2,
        'Compare pack and bus voltage',
        'A stable pack voltage with a falling bus voltage suggests distribution loss. If both decline, review the source model and demand together.'
      )
      add(
        3,
        'Repeat with an independent load trace',
        'Check a separately recorded operating condition. Reusing the tuning run cannot establish reproducibility.'
      )
    }
    return choices
  }
  return {
    model,
    labels,
    digest,
    reference,
    packet,
    receive,
    cross,
    create,
    valid,
    read,
    save,
    has: (ref) => referenceOK(ref) && storage().getItem(evidenceKey(ref)) !== null,
    remove,
    next,
  }
})()
if (typeof module !== 'undefined') module.exports = ReviewEvidence
