'use strict'
// No design data leaves the worker. Fetch and check the fixed kernel before parsing.
async function kernel() {
  const sources = [
    'node_modules/occt-import-js/dist/',
    'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/',
    'https://unpkg.com/occt-import-js@0.0.23/dist/',
  ]
  async function asset(ext, hash) {
    const file = 'occt-import-js.' + ext
    const cache = await self.caches?.open('swort-occt-0.0.23').catch(() => null)
    async function verified(buffer) {
      const digest = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)),
        (v) => v.toString(16).padStart(2, '0')
      ).join('')
      if (digest !== hash) throw Error('Invalid STEP kernel hash')
      return buffer
    }
    try {
      const saved = await cache?.match(file)
      if (saved) return await verified(await saved.arrayBuffer())
    } catch {}
    for (const base of sources) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), base.startsWith('https') ? 32000 : 5000)
      try {
        const response = await fetch(base + file, {
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        })
        if (!response.ok) continue
        const buf = await verified(await response.arrayBuffer())
        if (cache) await cache.put(file, new Response(buf)).catch(() => {})
        return buf
      } catch {
      } finally {
        clearTimeout(timeout)
      }
    }
    throw Error(
      'Cannot load verified ' + file + '. Retry online or install the pinned package locally.'
    )
  }
  const [js, wasmBinary] = await Promise.all([
    asset('js', '3fb44ce11d00611f9b3f3c5775d520ebab48930c1f08279b7b1316f05f0d3379'),
    asset('wasm', '33391fc9d94ea5c869a6718488bf0a9a464222bac9bdc764dfe1690cef281952'),
  ])
  const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }))
  try {
    importScripts(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  return self.occtimportjs({ wasmBinary })
}
self.onmessage = async (e) => {
  try {
    const occt = await kernel()
    const result = occt.ReadStepFile(new Uint8Array(e.data), {
      linearUnit: 'meter',
      linearDeflectionType: 'bounding_box_ratio',
      linearDeflection: 0.002,
      angularDeflection: 0.35,
    })
    if (!result.success || !result.meshes.length) throw Error('No tessellated bodies found in STEP')
    let total = 0
    if (result.meshes.length > 40) throw Error('Split the assembly into at most 40 bodies per file')
    const meshes = result.meshes.map((m) => {
      const points = m.attributes.position.array,
        index = m.index.array
      total += index.length / 3
      if (total > 40000) throw Error('Over 40,000 triangles. Simplify or split the STEP file.')
      return {
        points: Array.from(points, (v) => +v.toFixed(8)),
        index: Array.from(index),
        name: m.name,
      }
    })
    self.postMessage({ meshes })
  } catch (err) {
    self.postMessage({ error: err.message || 'STEP import failed' })
  }
}
