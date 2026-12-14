// GitHub Pages can serve a fresh HTML document while the browser still has old JS.
// Version the static imports from the leaves up, so a shared module has one URL.
import {createHash} from 'node:crypto'
import {readFileSync, writeFileSync} from 'node:fs'

const versions = new Map()
function version(name) {
  if (versions.has(name)) return versions.get(name)
  const path = 'site/' + name
  const source = readFileSync(path, 'utf8').replaceAll('\r\n','\n')
  const updated = source.replace(/((?:from\s+|src=|href=)["'](?:\.\/)?)([\w-]+\.(?:m?js|css))(?:\?v=[a-f0-9]+)?(?=["'])/g,
    (_, prefix, file) => prefix + file + '?v=' + version(file))
  if (updated !== source) {
    if (!process.argv.includes('--write')) throw Error(path + ' needs node scripts/assets.mjs --write')
    writeFileSync(path, updated)
  }
  const hash = createHash('sha256').update(updated).digest('hex').slice(0,12)
  versions.set(name,hash)
  return hash
}

version('index.html')
