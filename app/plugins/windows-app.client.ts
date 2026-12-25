import {isWindowsApp} from '~/helper/windows-app'

export default defineNuxtPlugin((nuxtApp) => {
  if (!isWindowsApp()) return
  const router = useRouter()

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
    await useEditor().flush().catch(() => {})
    location.assign(targetURL)
  })
})
