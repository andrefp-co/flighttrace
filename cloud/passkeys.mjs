// Credentials are discoverable. A new registration always creates a separate,
// randomly named account. It can never attach to an existing GitHub account.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'

const algorithms = [-7, -257]
const utf8 = new TextEncoder()
const base64 = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const binary = (data) =>
  Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const name = (id) => 'key-' + id.slice(3, 15)
const check = (o, fields) =>
  !!o &&
  typeof o === 'object' &&
  Object.keys(o).length === fields.length &&
  fields.every((k) => Object.hasOwn(o, k))
const cookieName = '__Host-ft_passkey'
const lifetime = 180
const query = (env, sql, ...values) => env.DB.prepare(sql).bind(...values)
const exactId = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,1364}$/.test(s)

export async function passkeys(request, env, kind, step, helpers) {
  const { body, nonce, hash, cookie, set, error, json, issue } = helpers
  if (request.method !== 'POST') return error(405, 'Use POST for passkeys.')
  if (
    request.headers.get('Origin') !== env.PUBLIC_ORIGIN ||
    request.headers.get('X-FlightTrace-Auth') !== 'passkey-v1' ||
    (request.headers.has('Sec-Fetch-Site') &&
      request.headers.get('Sec-Fetch-Site') !== 'same-origin')
  )
    return error(403, 'Start sign-in on this site.')
  const rpID = new URL(env.PUBLIC_ORIGIN).hostname
  if (step === 'begin') {
    const input = await body(request, 128)
    if (input instanceof Response) return input
    if (!check(input, [])) return error(400, 'No profile details are required.')
    const id = kind === 'register' ? 'pk_' + crypto.randomUUID().replaceAll('-', '') : null
    const timeout = 120000
    const options = id
      ? await generateRegistrationOptions({
          rpName: 'SWORT FlightTrace',
          rpID,
          userID: utf8.encode(id),
          userName: name(id),
          userDisplayName: name(id),
          timeout,
          attestationType: 'none',
          authenticatorSelection: {
            residentKey: 'required',
            requireResidentKey: true,
            userVerification: 'required',
          },
          supportedAlgorithmIDs: algorithms,
        })
      : await generateAuthenticationOptions({ rpID, timeout, userVerification: 'required' })
    const token = nonce()
    await query(
      env,
      `INSERT INTO key_challenges(token_hash,kind,challenge,pending_id,expires_ms)
      VALUES(?,?,?,?,?)`,
      await hash(token),
      kind,
      options.challenge,
      id,
      Date.now() + lifetime * 1000
    ).run()
    return set(json(options), cookieName, token, lifetime)
  }

  const finish = (response) => set(response, cookieName, '', 0)
  const denied = () => finish(error(401, 'Passkey verification failed or expired. Start again.'))
  const token = cookie(request, cookieName)
  if (!token || !/^[\w-]{43}$/.test(token)) return denied()
  // Consume even failed attempts. Concurrent finish requests cannot both win.
  const attempt = await query(
    env,
    `DELETE FROM key_challenges WHERE token_hash=?
     RETURNING kind,challenge,pending_id,expires_ms`,
    await hash(token)
  ).first()
  if (!attempt || kind !== attempt.kind || attempt.expires_ms <= Date.now()) return denied()
  const data = await body(request, 32768)
  if (data instanceof Response) return finish(data)
  const result = data.credential
  if (
    !check(data, ['credential']) ||
    !exactId(result?.id) ||
    result.rawId !== result.id ||
    result.type !== 'public-key'
  )
    return denied()
  const common = {
    response: result,
    expectedRPID: rpID,
    expectedOrigin: env.PUBLIC_ORIGIN,
    expectedChallenge: attempt.challenge,
    requireUserVerification: true,
  }
  // Reject all framed ceremonies, including clients that omit topOrigin.
  try {
    const clientData = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(binary(result.response.clientDataJSON))
    )
    if (clientData.crossOrigin !== undefined && clientData.crossOrigin !== false) return denied()
    if (clientData.topOrigin !== undefined) return denied()
  } catch {
    return denied()
  }

  if (kind === 'register') {
    let verified
    try {
      verified = await verifyRegistrationResponse({
        ...common,
        expectedType: 'webauthn.create',
        requireUserPresence: true,
        supportedAlgorithmIDs: algorithms,
      })
    } catch {
      return denied()
    }
    const credential = verified.registrationInfo?.credential
    if (!verified.verified || !credential || credential.id !== result.id || !attempt.pending_id)
      return denied()
    const id = attempt.pending_id
    if (await query(env, 'SELECT 1 FROM passkeys WHERE credential_id=?', result.id).first())
      return denied()
    // D1 batches are atomic. A duplicate credential or failed session issue rolls back the account.
    return finish(
      await issue(id, [
        query(env, 'INSERT INTO accounts(id,login) VALUES(?,?)', id, name(id)),
        query(
          env,
          'INSERT INTO passkeys(credential_id,owner,public_key,counter) VALUES(?,?,?,?)',
          result.id,
          id,
          base64(credential.publicKey),
          credential.counter
        ),
      ])
    )
  }

  const row = await query(
    env,
    `SELECT owner,public_key,counter FROM passkeys WHERE credential_id=?`,
    result.id
  ).first()
  if (!row || result.response.userHandle !== base64(utf8.encode(row.owner))) return denied()
  let verification
  try {
    verification = await verifyAuthenticationResponse({
      ...common,
      expectedType: 'webauthn.get',
      credential: { id: result.id, publicKey: binary(row.public_key), counter: row.counter },
    })
  } catch {
    return denied()
  }
  if (!verification.verified) return denied()
  const count = verification.authenticationInfo.newCounter
  // Credentials reporting zero consistently (including synced passkeys) use
  // the one-time transaction above for replay protection.
  const update = await query(
    env,
    `UPDATE passkeys SET counter=? WHERE credential_id=? AND owner=? AND counter=?`,
    count,
    result.id,
    row.owner,
    row.counter
  ).run()
  if (!update.meta.changes) return denied()
  return finish(await issue(row.owner, []))
}
