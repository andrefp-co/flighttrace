const root = 'https://cdn.jsdelivr.net/npm/@0x62/jsbsim-wasm@1.2.4-beta.4/dist/'
const manifest = [
  ['index.js', 'd54a8be7dcdaec9f4f70aed2580797d67e6e18aff60b1bf5bbfd2df915ac5bc7'],
  ['wasm/jsbsim_wasm.mjs', '1652f81718a69bb6ec22a786be5495ee3f9b5f6ca5c5c67487948f918495d55a'],
  ['wasm/jsbsim_wasm.wasm', '2c79b90ff12c7cd94b36a9af8db07e0bde19ffe4e2716816dc6cea8ad4f8de92'],
]
async function checked([name, hash]) {
  const r = await fetch(root + name, { credentials: 'omit', signal: AbortSignal.timeout(40000) })
  if (!r.ok) throw Error('JSBSim download failed')
  const data = await r.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', data)
  if (Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('') !== hash)
    throw Error('JSBSim integrity check failed')
  return data
}
export async function runtime() {
  const [sdk, glue, wasmBinary] = await Promise.all(manifest.map(checked))
  async function load(data) {
    const url = URL.createObjectURL(new Blob([data], { type: 'text/javascript' }))
    try {
      return await import(url)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const [{ JSBSimSdk }, { default: factory }] = await Promise.all([load(sdk), load(glue)])
  return () =>
    JSBSimSdk.create({
      moduleFactory: (options) => factory({ ...options, wasmBinary }),
      log: { console: false },
    })
}
