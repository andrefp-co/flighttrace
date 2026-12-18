// Called only after the main Worker verifies the session and, for changes, Origin + CSRF.
// Keep this module dependency-free for the single-file Pages adapter.
export async function handleQuote(request, env, user) {
  const reply = (value, status = 200) =>
    Response.json(value, {
      status,
      headers: {
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    })
  const fail = (status, error) => reply({ error }, status)
  if (!user?.id) return fail(401, 'Sign in to use the SWORT request queue.')
  const kinds = new URL(request.url).searchParams.getAll('kind')
  if (kinds.length && (kinds.length !== 1 || kinds[0] !== 'pilot'))
    return fail(400, 'Unknown request type.')
  // References are server-generated. Separate receipts without returning private
  // briefs or changing the existing D1 retention, audit and per-owner budgets.
  const pilot = kinds.length === 1
  const now = Date.now()
  const cutoff = now - 30 * 86400000
  const query = (sql, ...args) => env.DB.prepare(sql).bind(...args)
  if (request.method === 'GET') {
    const { results } = await query(
      `SELECT reference,created_ms,status,reply FROM quote_requests
       WHERE owner=? AND created_ms>? AND (reference GLOB 'SWP-*')=?
       ORDER BY created_ms DESC,reference LIMIT 20`,
      user.id,
      cutoff,
      pilot ? 1 : 0
    ).all()
    return reply({ requests: results })
  }
  if (request.method !== 'POST') return fail(405, 'Unsupported method.')
  if (
    request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  )
    return fail(415, 'Use application/json.')
  const tooLarge = () => fail(413, 'Quote briefs cannot exceed 8 KiB.')
  if (Number(request.headers.get('Content-Length')) > 8192) return tooLarge()
  const reader = request.body?.getReader()
  if (!reader) return fail(400, 'A brief is required.')
  let body
  try {
    let size = 0,
      text = ''
    const decode = new TextDecoder('utf-8', { fatal: true })
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 8192) {
        await reader.cancel()
        return tooLarge()
      }
      text += decode.decode(value, { stream: true })
    }
    body = JSON.parse(text + decode.decode())
  } catch {
    return fail(400, 'Expected a JSON brief.')
  }
  const exact = (object, fields) =>
    !!object &&
    typeof object === 'object' &&
    !Array.isArray(object) &&
    Object.keys(object).length === fields.length &&
    fields.every((key) => Object.hasOwn(object, key))
  if (!exact(body, ['consent', 'key', 'brief']) || body.consent !== true)
    return fail(400, 'Explicit consent and only the requested fields are required.')
  const { key, brief: b } = body
  if (
    typeof key !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)
  )
    return fail(400, 'Invalid request key.')
  if (pilot) {
    if (
      !exact(b, ['plan', 'goal', 'projects']) ||
      !['Pro', 'Business'].includes(b.plan) ||
      !['projects', 'history', 'storage'].includes(b.goal) ||
      !Number.isSafeInteger(b.projects) ||
      b.projects < 1 ||
      b.projects > 9999
    )
      return fail(400, 'Check the pilot plan, goal and expected project count.')
  } else {
    const plain = (s, max) =>
      typeof s === 'string' && s.length <= max && !/[\u0000-\u001f\u007f]/u.test(s)
    if (
      !exact(b, ['reference', 'service', 'quantity', 'finish', 'sourcing', 'board', 'notes']) ||
      !plain(b.reference, 60) ||
      !b.reference.trim() ||
      !['Bare PCB', 'PCB assembly'].includes(b.service) ||
      !Number.isSafeInteger(b.quantity) ||
      b.quantity < 1 ||
      b.quantity > 100000 ||
      !['Supplier recommendation', 'Lead-free HASL', 'ENIG'].includes(b.finish) ||
      !(b.service === 'Bare PCB'
        ? b.sourcing === 'None'
        : ['SWORT sources parts', 'Customer supplies parts', 'Mixed sourcing'].includes(
            b.sourcing
          )) ||
      typeof b.notes !== 'string' ||
      !plain(b.notes.replaceAll('\n', ''), 600) ||
      b.notes.length > 600
    )
      return fail(400, 'Review the reference, quantity and board options.')
    const board = b.board
    if (
      board !== null &&
      (!exact(board, ['width', 'height', 'layers', 'thickness', 'placements']) ||
        ![board.width, board.height].every((x) => Number.isFinite(x) && x > 0 && x <= 2000) ||
        ![2, 4, 6, 8].includes(board.layers) ||
        !Number.isFinite(board.thickness) ||
        board.thickness < 0.4 ||
        board.thickness > 4 ||
        (b.service === 'Bare PCB'
          ? board.placements !== null
          : !Number.isSafeInteger(board.placements)) ||
        board.placements < 0 ||
        board.placements > 100000)
    )
      return fail(400, 'Review the board summary.')
    if (board === null && !b.notes.trim()) return fail(400, 'Describe the board you need priced.')
  }
  const brief = JSON.stringify(b)
  if (new TextEncoder().encode(brief).length > 8192) return tooLarge()
  const reference =
    (pilot ? 'SWP-' : 'SW-') + crypto.randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()
  // The cap and insertion run in a single SQL statement, including duplicate retries.
  const result = await query(
    `INSERT INTO quote_requests(reference,owner,request_key,created_ms,brief,consent_version)
     SELECT ?,?,?,?,?,2 WHERE
       (SELECT COUNT(*) FROM quote_requests WHERE owner=? AND created_ms>=?)<5
     ON CONFLICT(owner,request_key) DO NOTHING`,
    reference,
    user.id,
    key,
    now,
    brief,
    user.id,
    now - 86400000
  ).run()
  if (result.meta.changes)
    return reply({ reference, status: 'requested', created_ms: now, reply: null }, 201)
  const old = await query(
    `SELECT reference,status,created_ms,brief,reply FROM quote_requests
     WHERE owner=? AND request_key=? AND created_ms>?`,
    user.id,
    key,
    cutoff
  ).first()
  if (!old) {
    const first = await query(
      'SELECT MIN(created_ms) AS earliest FROM quote_requests WHERE owner=? AND created_ms>=?',
      user.id,
      now - 86400000
    ).first()
    if (first?.earliest == null) return fail(409, 'Expired request. Start a new brief.')
    const response = fail(429, 'Five requests in 24 hours. Try later or check an existing brief.')
    response.headers.set(
      'Retry-After',
      String(Math.max(1, Math.ceil((first.earliest + 86400001 - now) / 1000)))
    )
    return response
  }
  if (old.brief !== brief)
    return fail(409, 'This request key was already used. Review your previous requests.')
  return reply({
    reference: old.reference,
    status: old.status,
    created_ms: old.created_ms,
    reply: old.reply,
  })
}
