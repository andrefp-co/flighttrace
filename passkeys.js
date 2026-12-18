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
  async function send(path, body, signal) {
    // Expire network requests independently from the OS passkey chooser.
    const timeout = AbortSignal.timeout(15000)
    const response = await fetch('/api/passkey/' + path, {
      method: 'POST',
      signal: signal && AbortSignal.any ? AbortSignal.any([timeout, signal]) : timeout,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-FlightTrace-Auth': 'passkey-v1' },
      body: JSON.stringify(body),
    })
    if (response.status === 429) throw Error('Too many attempts. Wait a few minutes and try again.')
    if (response.status === 401) throw Error('Verification failed or expired. Please try again.')
    if (!response.ok) throw Error('Can’t reach sign-in. Check your connection and try again.')
    const data = await response.json()
    if (!data || typeof data !== 'object') throw Error('Sign-in is unavailable.')
    return data
  }
  let pending = false
  async function start(action, { signal, verifying } = {}) {
    if (!available()) throw Error('Use a passkey-capable browser on the secure site.')
    if (pending) throw Error('A passkey request is already open.')
    pending = true
    try {
      const creating = action === 'register'
      const options = await send(action + '/begin', {}, signal)
      signal?.throwIfAborted()
      const publicKey = { ...options, challenge: decode(options.challenge) }
      if (creating) publicKey.user = { ...options.user, id: decode(options.user.id) }
      for (const k of ['excludeCredentials', 'allowCredentials']) {
        if (options[k]) publicKey[k] = options[k].map((c) => ({ ...c, id: decode(c.id) }))
      }
      const credential = creating
        ? await navigator.credentials.create({ publicKey, signal })
        : await navigator.credentials.get({ publicKey, signal })
      if (!credential?.response) throw Error('No passkey was selected.')
      const raw = credential.response
      const response = { clientDataJSON: encode(raw.clientDataJSON) }
      if (creating) response.attestationObject = encode(raw.attestationObject)
      else {
        response.authenticatorData = encode(raw.authenticatorData)
        response.signature = encode(raw.signature)
        response.userHandle = raw.userHandle ? encode(raw.userHandle) : null
      }
      signal?.throwIfAborted()
      verifying?.()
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
        throw Error(
          action === 'register'
            ? 'Passkey setup canceled or timed out. Try again when ready.'
            : 'No passkey selected. Try again or choose another device.'
        )
      if (error.name === 'InvalidStateError')
        throw Error('This device already has a passkey. Try signing in instead.')
      if (['SecurityError', 'NotSupportedError'].includes(error.name))
        throw Error('This browser can’t use passkeys here. Try another browser or a security key.')
      if (['TimeoutError', 'TypeError', 'SyntaxError'].includes(error.name))
        throw Error('Couldn’t complete sign-in. Check your connection and try again.')
      if (error.name !== 'Error') throw Error('Passkey verification failed. Please try again.')
      throw error
    } finally {
      pending = false
    }
  }
  return Object.freeze({
    available,
    register: (options) => start('register', options),
    login: (options) => start('login', options),
  })
})()
