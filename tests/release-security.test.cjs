const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { createHash } = require('node:crypto')
const { execFileSync, spawnSync } = require('node:child_process')
const assets = require('../tools/public-assets.cjs')
const read = (file) => fs.readFileSync(file, 'utf8')
const python = ['python3', 'python'].find(
  (program) => spawnSync(program, ['-I', '--version']).status === 0
)

test('every public asset is reviewed and local, and no server paths are public', () => {
  for (const file of assets.files()) {
    assert.equal(assets.resolvePublic(file), fs.realpathSync(file))
    assert.doesNotMatch(
      file,
      /^(?:tests|portable|api|cloud|tools|node_modules)\/|\.(?:cjs|env|key|map|pem|log)$/i
    )
  }
  for (const file of [
    '.env',
    'customer.js',
    'secret.csv',
    'private-project.json',
    'docs/local.md',
    'api/server.cjs',
    'cloud/worker.mjs',
    './index.html',
    '../index.html',
    'brand\\favicon-32x32.png',
  ]) {
    assert.equal(assets.resolvePublic(file), null)
  }
  for (const file of ['deck/isolate.js', 'deck/host.js', 'passkeys.js', 'review-evidence.js'])
    assert.ok(assets.isPublic(file))
})

test(
  'a tracked path cannot become a symlink to a private file',
  { skip: process.platform === 'win32' },
  (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flighttrace-release-'))
    t.after(() => fs.rmSync(root, { force: true, recursive: true }))
    for (const name of ['tools', 'portable', 'docs', 'local']) fs.mkdirSync(path.join(root, name))
    for (const file of ['tools/public-assets.cjs', 'portable/build.py'])
      fs.copyFileSync(file, path.join(root, file))
    const rel = 'docs/public.md'
    const manifest = path.join(root, 'tools/public-assets.json')
    fs.writeFileSync(manifest, JSON.stringify([rel]))
    fs.writeFileSync(path.join(root, rel), 'example')
    fs.writeFileSync(path.join(root, 'docs/other.md'), 'not listed')
    fs.writeFileSync(path.join(root, 'local/public.md'), 'private')
    const { resolvePublic } = require(path.join(root, 'tools/public-assets.cjs'))
    const pack = () =>
      execFileSync(python, ['-I', 'portable/build.py', '--web-only'], { cwd: root, stdio: 'pipe' })
    assert.ok(resolvePublic(rel))
    if (python) {
      pack()
      execFileSync(
        python,
        [
          '-I',
          '-c',
          "import zipfile; assert zipfile.ZipFile('portable/web.zip').namelist()==['docs/public.md']",
        ],
        { cwd: root }
      )
    }
    fs.unlinkSync(path.join(root, rel))
    fs.symlinkSync('../local/public.md', path.join(root, rel))
    assert.equal(resolvePublic(rel), null)
    if (python) assert.throws(pack, /unsafe public file/)
    fs.renameSync(path.join(root, 'docs'), path.join(root, 'backup'))
    fs.symlinkSync('local', path.join(root, 'docs'), 'dir')
    assert.equal(resolvePublic(rel), null)
    if (python) assert.throws(pack, /unsafe public file/)
  }
)

test(
  'release scanner inspects nested archives, rejects credential patterns and requires explicit signing mode',
  { skip: !python },
  () => {
    const source = `
import io,zipfile,runpy,base64
scan=runpy.run_path('tools/package-release.py')['scan']
def archive(file,data):
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w',compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr(file,data)
    return buf.getvalue()
def rejects(name,data):
    try:
        scan(name,data)
    except ValueError:
        return
    raise AssertionError('Expected rejected fixture')
sample=b'ghp_'+b'x'*36
scan('sample.zip',archive('file.js',b"const data='plain'"))
rejects('sample.zip',archive('nested.zip',archive('file.js',sample)))
rejects('sample.zip',archive('a/../file.js',b'data'))
rejects('sample.zip',archive('customer.env',b'data'))
rejects('asset.js',b'//# sourceMappingURL=data:application/json;base64,'+base64.b64encode(sample))
`
    execFileSync(python, ['-I', '-c', source])
    for (const argv of [[], ['--ci-candidate']]) {
      assert.throws(
        () =>
          execFileSync(python, ['-I', 'portable/build.py', ...argv], {
            env: { ...process.env, GITHUB_ACTIONS: 'false' },
            stdio: 'pipe',
          }),
        /required/
      )
    }
  }
)

test('the flight deck confines remote code and the CSP matches the exact loader bytes', async () => {
  const html = read('deck.html'),
    host = read('deck/host.js'),
    loader = read('deck/isolate.js')
  const pin = 'sha256-' + createHash('sha256').update(loader).digest('base64')
  const js = loader.match(/integrity: '(sha384-[a-zA-Z0-9+/=]+)'/)[1]
  assert.match(html, /<iframe[^>]*sandbox="allow-scripts allow-downloads"/)
  assert.doesNotMatch(html, /allow-same-origin|<script[^>]*src="https?:/)
  for (const page of [html, host]) {
    assert.ok(page.includes(pin))
    assert.ok(page.includes(js))
    assert.doesNotMatch(page, /'unsafe-eval'/)
  }
  assert.match(host, /widgets\.css" integrity="sha384-/)
  assert.match(host, /await DeviceProfile\.ready/)
  assert.doesNotMatch(read('deck/app.mjs'), /localStorage|sessionStorage|DeviceProfile/)
  const { staticGlue } = await import('../deck/runtime.mjs')
  assert.throws(() => staticGlue(new TextEncoder().encode('unknown bindings')), /Unrecognized/)
})

test('third-party actions, npm packages and native container images are pinned', () => {
  const actions = ['test', 'release']
    .map((name) => read('.github/workflows/' + name + '.yml'))
    .join('\n')
  for (const [, ref] of actions.matchAll(/\buses:\s*(\S+)/g)) assert.match(ref, /@[0-9a-f]{40}$/)
  assert.match(actions, /--deny-self-hosted-runners/)
  assert.match(actions, /github\.ref_protected/)
  for (const [entry, pkg] of Object.entries(require('../package-lock.json').packages)) {
    if (!entry) continue
    assert.match(pkg.resolved, /^https:\/\/registry\.npmjs\.org\//)
    assert.match(pkg.integrity, /^sha512-/)
  }
  assert.match(read('tools/Dockerfile'), /^FROM [^\s]+@sha256:[a-f0-9]{64}$/m)
  for (const name of ['python', 'gcc'])
    assert.match(read('tools/native.cjs'), new RegExp(name + ':[^\\s]+@sha256:[0-9a-f]{64}'))
})
