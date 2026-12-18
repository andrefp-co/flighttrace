'use strict'
// Intentionally independent of Git and the current contents of the working tree.
// A file is publishable only after its exact POSIX name is reviewed and listed.
const path = require('node:path')
const fs = require('node:fs')
const root = fs.realpathSync(path.join(__dirname, '..'))
const names = require('./public-assets.json')
const approved = new Set(names)
if (
  !Array.isArray(names) ||
  !names.length ||
  approved.size !== names.length ||
  names.some(
    (name) =>
      typeof name !== 'string' || !/^[a-z0-9_][a-z0-9_.-]*(\/[a-z0-9_][a-z0-9_.-]*)*$/i.test(name)
  )
)
  throw Error('Invalid public asset manifest')

function isPublic(rel) {
  return approved.has(rel)
}
function resolvePublic(rel) {
  if (!isPublic(rel)) return null
  let file = root
  const parts = rel.split('/')
  try {
    for (let i = 0; i < parts.length; i++) {
      file = path.join(file, parts[i])
      const stat = fs.lstatSync(file)
      if (stat.isSymbolicLink() || !(i === parts.length - 1 ? stat.isFile() : stat.isDirectory()))
        return null
    }
    return fs.realpathSync(file) === file ? file : null
  } catch {
    return null
  }
}
module.exports = { files: () => [...approved], isPublic, resolvePublic }
