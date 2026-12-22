// Rebuilds public/icons/mdi/ from scripts/icons/mdi.json: one file per
// icon name the app uses (the same names as every other set), each drawn
// from Material Design Icons (pictogrammers.com/library/mdi).
//
//   node scripts/icons/sync-mdi.mjs --from <path to @mdi/svg's svg/ dir>
//
// Get that folder with `npm pack @mdi/svg` and untar it, or from
// node_modules/@mdi/svg/svg if the package is installed. Map values:
//   "<mdi-id>"       the MDI icon of that id
//   "@same"          a brand logo: the pixel set's file, unchanged
//   "@git:<rev>"     the file as it was at <rev> (a drawing MDI lacks)
import {readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import path from 'node:path'

const root = process.cwd()
const arg = process.argv.indexOf('--from')
const from = arg > 0 ? process.argv[arg + 1] : path.join(root, 'node_modules/@mdi/svg/svg')
const map = JSON.parse(readFileSync(path.join(root, 'scripts/icons/mdi.json'), 'utf8'))
const out = path.join(root, 'public/icons/mdi')
mkdirSync(out, {recursive: true})

const missing = []
for (const [name, src] of Object.entries(map)) {
  const dest = path.join(out, `${name}.svg`)
  if (src === '@same') {
    copyFileSync(path.join(root, 'public/icons/pixel', `${name}.svg`), dest)
  } else if (src.startsWith('@git:')) {
    // Before the pixel sets, icons sat straight in public/icons/.
    const svg = execFileSync('git', ['show', `${src.slice(5)}:public/icons/${name}.svg`], {cwd: root})
    writeFileSync(dest, svg)
  } else {
    const file = path.join(from, `${src}.svg`)
    if (!existsSync(file)) { missing.push(`${name} -> ${src}`); continue }
    writeFileSync(dest, readFileSync(file))
  }
}
if (missing.length) {
  console.error(`Not in ${from}:\n  ${missing.join('\n  ')}`)
  process.exit(1)
}
console.log(`public/icons/mdi: ${Object.keys(map).length} icons`)
