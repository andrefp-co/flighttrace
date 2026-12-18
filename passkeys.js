'use strict'
// The authenticator keeps the private key. These functions exchange only
// public WebAuthn options, registration data and signed assertions.
globalThis.FlightPasskeys = (() => {
  const available = () =>
    window.isSecureContext &&
    window.top === window &&
    !!window.PublicKeyCredential &&
    !!navigator.credentials?.create &&
    !!navigator.credentials?.get
  const encode = (buffer) =>
    btoa(String.fromCharCode(...new Uint8Array(buffer)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '')
  const decode = (data) =>
    Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
  async function send(path, body) {
    const response = await fetch('/api/passkey/' + path, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-FlightTrace-Auth': 'passkey-v1' },
      body: JSON.stringify(body),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data || typeof data !== 'object')
      throw Error(data?.error || 'Sign-in is unavailable.')
    return data
  }
  let pending = false
  async function start(action) {
    if (!available()) throw Error('Use a passkey-capable browser on the secure site.')
    if (pending) throw Error('A passkey request is already open.')
    pending = true
    try {
      const creating = action === 'register'
      const options = await send(action + '/begin', {})
      const publicKey = { ...options, challenge: decode(options.challenge) }
      if (creating) publicKey.user = { ...options.user, id: decode(options.user.id) }
      for (const k of ['excludeCredentials', 'allowCredentials']) {
        if (options[k]) publicKey[k] = options[k].map((c) => ({ ...c, id: decode(c.id) }))
      }
      const credential = creating
        ? await navigator.credentials.create({ publicKey })
        : await navigator.credentials.get({ publicKey })
      if (!credential?.response) throw Error('No passkey was selected.')
      const raw = credential.response
      const response = { clientDataJSON: encode(raw.clientDataJSON) }
      if (creating) response.attestationObject = encode(raw.attestationObject)
      else {
        response.authenticatorData = encode(raw.authenticatorData)
        response.signature = encode(raw.signature)
        response.userHandle = raw.userHandle ? encode(raw.userHandle) : null
      }
      const result = await send(action + '/finish', {
        credential: {
          type: credential.type,
          id: credential.id,
          rawId: encode(credential.rawId),
          response,
          clientExtensionResults: {},
        },
      })
      if (result.ok !== true) throw Error('Sign-in did not complete.')
      return result
    } catch (error) {
      if (error.name === 'NotAllowedError' || error.name === 'AbortError')
        throw Error('Passkey request canceled, unavailable or timed out.')
      throw error
    } finally {
      pending = false
    }
  }
  return Object.freeze({
    available,
    register: () => start('register'),
    login: () => start('login'),
  })
})()
