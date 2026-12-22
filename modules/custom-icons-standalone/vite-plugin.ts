import {promises as fs} from 'fs'
import {createHash} from 'crypto'
// @ts-ignore
import path from 'path'
import type {Plugin} from 'vite'

const TARGET_DIRS = ['app/pages', 'app/components']
const ICON_REGEX = /icon-([\w-]+)/g;

// Icon sets live side by side in public/icons/<set>/<name>.svg (mdi,
// pixel, ...), every set holding the same names. Components only ever say
// `icon-<name>`; which drawing that is comes from here. The default set
// (NUXT_PUBLIC_ICON_SET, else mdi) gets plain `.icon-<name>` rules, every
// other set the same rules under html[data-icons="<set>"], which the
// icon-set plugin sets from ?icons=<set> for testing without a rebuild.
const ICONS_DIR = 'public/icons'

export default function iconStylesOptimized(options: {
  whiteList?: string[]
  output?: string
  defaultSet?: string
} = {}): Plugin {
  const root = process.cwd()
  const output = path.resolve(root, options.output ?? 'app/assets/css/icons.css')
  const iconNames: string[] = options.whiteList ?? []
  let lastCss: string | null = null
  let sets: string[] = []
  let defaultSet = options.defaultSet || 'mdi'

  // Every set must have every name: a name missing from one set would show
  // as a blank square only when that set is picked. Fails the build.
  async function checkSets() {
    const dir = path.join(root, ICONS_DIR)
    sets = (await fs.readdir(dir, {withFileTypes: true})).filter(e => e.isDirectory()).map(e => e.name).sort()
    if (!sets.includes(defaultSet)) throw new Error(`[icons] default set "${defaultSet}" not found in ${ICONS_DIR}/ (have: ${sets.join(', ')})`)
    const names = new Map<string, Set<string>>()
    for (const set of sets) {
      const files = (await fs.readdir(path.join(dir, set))).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4))
      names.set(set, new Set(files))
    }
    const all = new Set([...names.values()].flatMap(n => [...n]))
    const problems: string[] = []
    for (const [set, have] of names) {
      const lack = [...all].filter(n => !have.has(n)).sort()
      if (lack.length) problems.push(`${set} lacks: ${lack.join(', ')}`)
    }
    if (problems.length) throw new Error(`[icons] sets in ${ICONS_DIR}/ differ:\n  ${problems.join('\n  ')}`)
  }

  async function initialScan() {
    await checkSets()
    for (const dir of TARGET_DIRS) {
      await walk(path.join(root, dir))
    }
    await rebuildCSS()
  }

  async function extractFromContent(content: string) {
    const set = new Set<string>()
    let match: RegExpExecArray | null
    while ((match = ICON_REGEX.exec(content)) !== null) {
      // @ts-ignore
      if (!iconNames.includes(match[1])) {
        // @ts-ignore
        iconNames.push(match[1])
      }
    }
  }

  async function walk(dir: string) {
    let entries: any[] = []
    try {
      entries = await fs.readdir(dir, {withFileTypes: true})
    } catch {
      return
    }

    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (['node_modules', '.nuxt', '.output'].includes(entry.name)) continue
        await walk(full)
      } else if (entry.isFile() && full.endsWith('.vue')) {
        await readFileContent(full)
      }
    }
  }

  async function readFileContent(file: string) {
    try {
      await extractFromContent(await fs.readFile(file, 'utf8'))
    } catch {}
  }

  async function rebuildCSS() {
    const rules: string[] = []
    // The default set first, unscoped; the others after it, scoped, so they
    // win only when picked.
    for (const set of [defaultSet, ...sets.filter(x => x !== defaultSet)]) {
      const scope = set === defaultSet ? '' : `html[data-icons="${set}"] `
      for (const cls of iconNames) {
        try {
          // The file's own hash in the URL: /icons/** is cached for a week
          // by Cloudflare and browsers, so a redrawn icon under the same URL
          // kept showing the old one. A changed file is a new URL.
          const svg = await fs.readFile(path.join(root, ICONS_DIR, set, `${cls}.svg`))
          const v = createHash('md5').update(svg).digest('hex').slice(0, 8)
          rules.push(`${scope}.icon-${cls} {mask-image: url("/icons/${set}/${cls}.svg?v=${v}");}`)
        } catch {}
      }
    }
    const css = rules.join('\n')
    // Unchanged → leave the file alone: every write is an HMR update of a
    // global stylesheet, and most saves add no new icon.
    if (css === lastCss) return
    lastCss = css
    await fs.mkdir(path.dirname(output), {recursive: true})
    await fs.writeFile(output, css, 'utf8')
  }

  async function handleFileChanged(file: string) {
    if (!file.endsWith('.vue')) return
    if (!TARGET_DIRS.some(dir => file.startsWith(path.join(root, dir)))) return

    const before = iconNames.length
    await readFileContent(file)
    // Names are only ever added, so no new name means no new rule.
    if (iconNames.length !== before) await rebuildCSS()
  }

  return {
    name: 'vite:icon-style-optimized',
    enforce: 'post',

    async buildStart() {
      await initialScan()
    },

    configureServer(server) {
      server.watcher.on('add', async (file) => {
        if (file.endsWith('.vue')) {
          await handleFileChanged(file)
        }
      })
    },

    // @ts-ignore
    async handleHotUpdate(ctx) {
      const file = ctx.file
      await handleFileChanged(file)
      return null
    }
  }
}
