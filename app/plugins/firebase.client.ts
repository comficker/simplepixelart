import {cleanAddressBar, hasTokens, stripTokens} from '~/helper/auth-url'

export default defineNuxtPlugin((nuxtApp) => {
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
      const {getAnalytics, initializeAnalytics, isSupported, logEvent} = await import('firebase/analytics')
      if (await isSupported()) {
        // GA takes the page address and the referrer by itself.
        cleanAddressBar()
        const referrer = stripTokens(document.referrer)
        const analytics = referrer === document.referrer
            ? getAnalytics(app)
            : initializeAnalytics(app, {config: {page_referrer: referrer}})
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
  if (hasTokens(location.href)) nuxtApp.hook('app:mounted', start)
  else start()
})
