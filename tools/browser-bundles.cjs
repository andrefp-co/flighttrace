'use strict'
// Keep one shared lexical scope for the classic scripts. Modules that use
// import.meta, Workers, and the sandboxed flight deck retain their own URLs.
const fs = require('node:fs')
const path = require('node:path')
const { transformSync } = require('esbuild')
const { isPublic } = require('./public-assets.cjs')
const { version, pages, groups, hubGroups } = require('./browser-groups.json')

module.exports = function browserBundles(dir) {
  const release = 'static/v' + version + '/'
  const modules = {}
  const scriptPattern = /<script\s+(?:defer\s+)?src="([\w./-]+\.js)\?v=\d+"\s*><\/script>/g
  const stylePattern = /<link\s+rel="stylesheet"\s+href="([\w./-]+\.css)\?v=\d+"\s*\/?>/g
  const deferred = new Set(Object.values(groups).flat())
  fs.mkdirSync(path.join(dir, release), { recursive: true })
  const read = (name) => {
    if (!isPublic(name)) throw Error('Unreviewed bundle asset: ' + name)
    return fs.readFileSync(path.join(dir, name), 'utf8')
  }
  function emit(name, source) {
    if (!/^[a-z-]+\.(css|js)$/.test(name)) throw Error('Bad bundle name')
    const file = release + name
    const { code } = transformSync(source, {
      loader: name.endsWith('.css') ? 'css' : 'js',
      target: 'es2022',
      legalComments: 'inline',
      minifyWhitespace: true,
      minifySyntax: true,
      minifyIdentifiers: true,
      sourcemap: false,
    })
    fs.writeFileSync(path.join(dir, file), code, { flag: 'wx' })
    return file
  }
  const scripts = (names) => names.map(read).join('\n;\n')
  for (const [name, list] of Object.entries(groups)) {
    modules[name] = emit(name + '.js', scripts(list))
  }
  const project = new Set(hubGroups.project)
  const extra = []
  for (const name of pages) {
    const page = path.join(dir, name + '.html')
    let html = fs.readFileSync(page, 'utf8')
    const js = [],
      css = []
    html = html
      .replace(scriptPattern, (_, file) => {
        if (name !== 'studio' || !deferred.has(file)) js.push(file)
        return ''
      })
      .replace(stylePattern, (_, file) => {
        css.push(file)
        return ''
      })
    if (!js.length || !css.length) throw Error('Missing dependencies: ' + name)
    if (name === 'studio') {
      const expected = Object.values(groups)
        .flat()
        .filter((f) => !groups.world.includes(f))
      const seen = [...fs.readFileSync(page, 'utf8').matchAll(scriptPattern)]
        .map((m) => m[1])
        .filter((f) => deferred.has(f))
      if (expected.length !== seen.length || expected.some((f) => !seen.includes(f)))
        throw Error('Check Studio module manifest')
    }
    // A defer tag runs after the documents and modal markup exist. Preserve
    // the original late execution of the shared suite navigation helper.
    const order = js
      .filter((j) => j !== 'suite-detail.js')
      .concat(js.filter((j) => j === 'suite-detail.js'))
    let program
    if (name === 'hub') {
      const studies = order.filter((file) => project.has(file))
      if (studies.length !== project.size) throw Error('Check project module dependencies')
      const url = emit('project.js', scripts(studies))
      extra.push(url)
      program =
        "'use strict';\nglobalThis.FTProjectBundle=" +
        JSON.stringify(url) +
        ';\n' +
        scripts(order.filter((file) => !project.has(file)))
    } else program = scripts(order)
    if (name === 'studio') {
      const loader = fs.readFileSync(path.join(__dirname, 'studio-modules.js'), 'utf8')
      program =
        "'use strict';\n" +
        'globalThis.FTModules=Object.freeze(' +
        JSON.stringify(modules) +
        ');\n' +
        loader +
        '\n;\n' +
        program
    }
    const style = css
      .map((file) => read(file).replace(/url\((['"]?)(brand\/[^)'"]+)\1\)/g, 'url($1../../$2$1)'))
      .join('\n')
    const styleURL = emit(name + '.css', style),
      scriptURL = emit(name + '.js', program)
    html = html.replace(
      '</head>',
      '<link rel="stylesheet" href="' +
        styleURL +
        '">\n<script defer src="' +
        scriptURL +
        '"></script>\n</head>'
    )
    fs.writeFileSync(page, html.replace(/\n(\s*\n)+/g, '\n'))
  }
  return Object.values(modules).concat(extra)
}
