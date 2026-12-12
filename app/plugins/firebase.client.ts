export default defineNuxtPlugin(() => {
  if (import.meta.dev) return

  // Crawlers and headless browsers run JS too; keep them out of GA (the site
  // still serves them). ?analytics_debug forces analytics on for testing.
  const force = /[?&]analytics_debug\b/.test(location.search)
  const bot =
    navigator.webdriver ||
    /bot|crawl|spider|slurp|headless|lighthouse|chrome-lighthouse|pagespeed|gtmetrix|pingdom|prerender|phantom|puppeteer|playwright|python|curl|wget|node-fetch|axios|scrapy|httpclient|preview|monitor|scanner|scan/i.test(navigator.userAgent)
  if (bot && !force) return

  const config = useRuntimeConfig().public.firebase as Record<string, string>

  const init = async () => {
    try {
      const {initializeApp, getApps, getApp} = await import('firebase/app')
      const app = getApps().length ? getApp() : initializeApp(config)
      const {getAnalytics, isSupported, logEvent} = await import('firebase/analytics')
      if (await isSupported()) {
        const analytics = getAnalytics(app)
        setTracker((name, params) => logEvent(analytics, name, params))
      }
    } catch (e) {
      console.warn('[firebase] init failed', e)
    }
  }

  if ('requestIdleCallback' in window) {
    // A visitor gone before analytics starts is never counted, and the old
    // 5s wait lost every quick bounce.
    (window as any).requestIdleCallback(init, {timeout: 1500})
  } else {
    setTimeout(init, 1000)
  }
})
