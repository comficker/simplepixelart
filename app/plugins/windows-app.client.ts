import {isWindowsApp} from '~/helper/windows-app'

// Loaded when needed: a static import would put the editor in every page.
const editor = async () => (await import('~/stores/editor.store')).useEditor()

/** The app opens without a connection thanks to public/windows-sw.js. Its
 *  scope is the app's start address, so it never controls a page of the site.
 *  Off switch: NUXT_PUBLIC_WINDOWS_OFFLINE=false and a restart; each app then
 *  removes it at its next start. */
async function offline(on: boolean) {
  const sw = navigator.serviceWorker
  if (!sw) return
  const scope = '/editor?app=windows'
  try {
    if (on) {
      const reg = await sw.register('/windows-sw.js', {scope, updateViaCache: 'none'})
      await new Promise(r => setTimeout(r, 3000))
      ;(reg.active || reg.waiting || reg.installing)?.postMessage('store')
      return
    }
    for (const reg of await sw.getRegistrations()) if (reg.scope.endsWith(scope)) await reg.unregister()
    for (const key of await caches.keys()) if (key.startsWith('windows-app-')) await caches.delete(key)
  } catch {  }
}

export default defineNuxtPlugin((nuxtApp) => {
  if (!isWindowsApp()) return
  const router = useRouter()
  const useOffline = String(useRuntimeConfig().public.windowsOffline) !== 'false'

  // The editor is the only screen. Anything else opens in the browser.
  router.beforeEach((to) => {
    const page = String(to.name || '').split('___')[0]
    if (page === 'editor') return
    if (page !== 'index') window.open(to.fullPath, '_blank', 'noopener')
    return router.currentRoute.value.matched.length ? false : '/editor'
  })

  // The title bar takes the theme's colour.
  const {current} = useTheme()
  const paint = () => {
    const color = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()
    if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
  }
  nuxtApp.hook('app:mounted', paint)
  nuxtApp.hook('page:finish', paint)
  watch(current, () => requestAnimationFrame(paint))

  // One window only (launch_handler): two editors would write over each
  // other's saved work. "New canvas" on the taskbar icon comes here while the
  // app is open; a plain start only brings the window forward.
  const firstUrl = location.href
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  ;(window as any).launchQueue?.setConsumer(async ({targetURL}: {targetURL?: string}) => {
    // The launch that opened this page, or a reload handing it over again.
    if (performance.now() < 5000 && (nav?.type === 'reload' || targetURL === firstUrl)) return
    if (!targetURL || new URL(targetURL).searchParams.get('new') !== 'true') return
    // The editor reads new=true when it mounts, so save and load it afresh.
    await (await editor()).flush().catch(() => {})
    location.assign(targetURL)
  })

  // Opened without a connection, the page came signed out. Sign in once the
  // connection is back and send what was drawn since.
  const auth = useAuthStore()
  window.addEventListener('online', async () => {
    if (auth.isLogged || !auth.hasSession) return
    if (await auth.restore()) (await editor()).save()
  })

  if (!import.meta.dev) nuxtApp.hook('app:mounted', () => { void offline(useOffline) })
})
