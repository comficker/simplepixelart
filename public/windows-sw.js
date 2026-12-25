/* Service worker of the Windows app only: it lets the app open without a
   connection. Its scope is "/editor?app=windows", so the browser never lets
   it touch a page of the ordinary site. Registered and switched off in
   app/plugins/windows-app.client.ts.

   Pages always come from the network when there is one; the stored copy only
   answers when the network does not. */

const START = '/editor?app=windows'
const LIST = '/windows-app-files.json'
const PREFIX = 'windows-app-'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('message', e => { if (e.data === 'store') e.waitUntil(store().catch(() => {})) })

const stored = async () => (await caches.keys()).filter(k => k.startsWith(PREFIX))

/** Stores the current build. The page goes in last: a cache that has it is complete. */
async function store() {
  // No cookies: the stored page must be a signed-out one.
  const [list, page] = await Promise.all([
    fetch(LIST, {cache: 'no-store'}),
    fetch(START, {cache: 'no-store', credentials: 'omit'}),
  ])
  if (!list.ok || !page.ok || page.redirected) return
  const {id, entry, files} = await list.json()
  // A deploy is under way, or a cache still has the old page: next start.
  if (!(await page.clone().text()).includes(entry)) return

  const name = PREFIX + id
  const cache = await caches.open(name)
  if (!await cache.match(START)) {
    const missing = []
    for (const file of files) {
      if (await cache.match(file)) continue
      const same = file.startsWith('/_nuxt/') && await caches.match(file)
      if (same) await cache.put(file, same)
      else missing.push(file)
    }
    for (let i = 0; i < missing.length; i += 8) await cache.addAll(missing.slice(i, i + 8))
  }
  await cache.put(START, page)
  for (const old of await stored()) if (old !== name) await caches.delete(old)
}

async function answerPage(request) {
  const response = await fetch(request).catch(() => null)
  if (response && response.status < 500) return response
  return await caches.match(START) || response || Response.error()
}

async function answerFile(request) {
  const {pathname} = new URL(request.url)
  // Built files carry a hash in their name and never change.
  const hit = pathname.startsWith('/_nuxt/') && await caches.match(request)
  if (hit) return hit
  try {
    return await fetch(request)
  } catch (e) {
    const copy = await caches.match(request, {ignoreSearch: true})
    if (copy) return copy
    throw e
  }
}

self.addEventListener('fetch', (e) => {
  const {request} = e
  if (request.method !== 'GET') return
  if (request.mode === 'navigate') return e.respondWith(answerPage(request))
  const {origin, pathname} = new URL(request.url)
  if (origin === self.location.origin && /^\/(_nuxt|fonts|icons)\//.test(pathname)) e.respondWith(answerFile(request))
})
