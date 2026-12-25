import {mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {defineNuxtModule} from '@nuxt/kit';

/* Writes /windows-app-files.json at build: every file the editor page can
   ask for. The Windows app's service worker (public/windows-sw.js) stores
   them, so the app opens without a connection. */

const LIST = 'windows-app-files.json';
const PAGE = /(^|\/)pages\/editor\.vue$/;
// Loaded from the entry by the framework, whatever the page.
const ENGLISH = /(^|\/)locales\/en(\/|\.)|(^|\/)i18n\.config\./;

export default defineNuxtModule({
  meta: {name: 'windows-app-files'},
  setup(_, nuxt) {
    if (nuxt.options.dev) return;
    const dir = join(nuxt.options.buildDir, 'windows-app');
    nuxt.options.nitro.publicAssets = [...(nuxt.options.nitro.publicAssets || []), {dir, baseURL: '/', maxAge: 0}];

    nuxt.hook('build:manifest', (manifest) => {
      const keys = Object.keys(manifest);
      const page = keys.find(k => PAGE.test(k));
      const entry = keys.find(k => manifest[k]!.isEntry);
      if (!page || !entry) throw new Error('windows-app-files: editor page or entry not in the build manifest');

      const base = nuxt.options.app.buildAssetsDir;
      const files = new Set<string>();
      const seen = new Set<string>();
      const walk = (key: string) => {
        const item = manifest[key];
        if (!item || seen.has(key)) return;
        seen.add(key);
        for (const f of [item.file, ...(item.css || []), ...(item.assets || [])]) if (f) files.add(base + f);
        item.imports?.forEach(walk);
        // The entry's dynamic imports are all the other pages.
        if (key !== entry) item.dynamicImports?.forEach(walk);
      };
      walk(entry);
      walk(page);
      keys.filter(k => ENGLISH.test(k)).forEach(walk);

      const publicDir = join(nuxt.options.rootDir, 'public');
      const iconSet = `icons/${process.env.NUXT_PUBLIC_ICON_SET || 'mdi'}`;
      for (const folder of ['fonts', iconSet]) {
        for (const f of readdirSync(join(publicDir, folder))) files.add(`/${folder}/${f}`);
      }

      const list = [...files].sort();
      // Here and not above: the build empties its folder first.
      mkdirSync(dir, {recursive: true});
      writeFileSync(join(dir, LIST), JSON.stringify({
        id: createHash('sha1').update(list.join()).digest('hex').slice(0, 12),
        entry: base + manifest[entry]!.file,
        files: list,
      }));
    });
  },
});
