'use strict'
// This bundle includes only the fictional experiment. No Studio assets, profiles or stored projects.
const fs = require('node:fs')
const path = require('node:path')
const file = process.argv[2]
if (!file || !file.endsWith('.html')) throw Error('Supply an unused .html destination.')
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
const css = read('power-desk.css')
const code = ['flight-power.js', 'power-review.js', 'power-desk.js'].map(read).join('\n;\n')
if (/<\/script/i.test(code) || /<\/style/i.test(css)) throw Error('Unexpected markup boundary')
fs.writeFileSync(
  file,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>FlightTrace · Electric cruise review</title>
<style>
html,body{padding:0;margin:0;background:#f4f5f0}
${css}
</style>
</head>
<body>
<main id="review"></main>
<noscript>Open this file in a current browser with JavaScript enabled.</noscript>
<script>
${code}
;FlightBench.mount(document.getElementById('review'))
</script>
</body>
</html>
`,
  { flag: 'wx' }
)
