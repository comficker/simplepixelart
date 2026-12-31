import {cleanAddressBar, hasTokens, stripTokens} from '~/helper/auth-url'
import {isWindowsApp} from '~/helper/windows-app'
import {gateFor, whenHuman} from '~/utils/botGate'

export default defineNuxtPlugin((nuxtApp) => {
  if (import.meta.dev) return

  // Bots run JS too, and most now call themselves plain Chrome; keep them out
  // of GA (the site still serves them). See botGate for who waits for what.
  // ?analytics_debug forces analytics on for testing. The Windows app has an
  // odd window and no referrer by nature, so only a named bot is refused there.
  let gate = gateFor()
  if (gate !== 'never' && isWindowsApp()) gate = 'now'
  if (gate === 'never') return

  const config = useRuntimeConfig().public.firebase as Record<string, string>

  // GA on its own sends the first page_view with the address it finds once it
  // has loaded. A visitor held at the gate, or a quick one, can be on another
  // page by then and the landing page would be lost. So the landing page is
  // noted here, and so is every page opened before GA is running; from then
  // on it follows page changes by itself.
  type View = {page_location: string, page_title: string, page_referrer?: string}
  let log: ((view: View) => void) | null = null
  const views: View[] = []
  const see = (view: View) => log ? log(view) : views.push(view)

  let here = stripTokens(location.href)
  const cameFrom = stripTokens(document.referrer)
  see({page_location: here, page_title: document.title, ...(cameFrom ? {page_referrer: cameFrom} : {})})
  const stop = useRouter().afterEach((to, from, failure) => {
    if (failure || !from.matched.length || to.path === from.path) return
    if ((window as any).google_tag_manager?.[config.measurementId!]) return stop()
    const page_referrer = here
    const page_location = here = stripTokens(new URL(to.fullPath, location.origin).href)
    // The new page writes its title a moment after the address changes.
    setTimeout(() => see({page_location, page_title: document.title, page_referrer}), 1000)
  })

  const init = async () => {
    try {
      const {initializeApp, getApps, getApp} = await import('firebase/app')
      const app = getApps().length ? getApp() : initializeApp(config)
      const {initializeAnalytics, isSupported, logEvent} = await import('firebase/analytics')
      if (await isSupported()) {
        // GA takes the page address and the referrer by itself.
        cleanAddressBar()
        const analytics = initializeAnalytics(app, {config: {
          send_page_view: false,
          ...(cameFrom === document.referrer ? {} : {page_referrer: cameFrom}),
        }})
        log = view => logEvent(analytics, 'page_view', view)
        views.splice(0).forEach(log)
        setTracker((name, params) => logEvent(analytics, name, params))
      }
    } catch (e) {
      console.warn('[firebase] init failed', e)
    }
  }

  const start = () => {
    if ('requestIdleCallback' in window) {
      // A visitor gone before analytics starts is never counted, and the old
      // 5s wait lost every quick bounce.
      (window as any).requestIdleCallback(init, {timeout: 1500})
    } else {
      setTimeout(init, 1000)
    }
  }
  // The router writes the address it was opened with back to the bar before
  // the app mounts. With tokens in it, cleaning any earlier is undone.
  if (hasTokens(location.href)) nuxtApp.hook('app:mounted', () => whenHuman(start, gate))
  else whenHuman(start, gate)
})
