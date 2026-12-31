// Keeps bots out of Google Analytics. Copy into the site (app/utils/botGate.ts).
//   never  : says it is a bot, or is driven by automation. Do not load GA.
//   touch  : impossible device (desktop browser on a phone-sized screen, a
//            headless default size, a phone without touch). Hold GA until the
//            visitor really touches, clicks, types or moves the mouse. People
//            using "Desktop site" on a phone land here and are still counted.
//   settle : first visit with no referrer and no campaign. Hold GA until the
//            same signals, or 10 s with the page visible.
//   now    : everyone else.
export type Gate = 'never' | 'touch' | 'settle' | 'now'

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|prerender|phantom|puppeteer|playwright|selenium|python|curl|wget|node-fetch|axios|scrapy|httpclient|preview|monitor|scanner|googleother|google-inspectiontool|mediapartners/i
const CAMPAIGN = /[?&](utm_\w+|gclid|gbraid|wbraid|fbclid|msclkid|ttclid)=/i

export function gateFor(w: Window = window): Gate {
  const n = w.navigator
  const ua = n.userAgent
  if (/[?&]analytics_debug\b/.test(w.location.search)) return 'now'
  if (n.webdriver || !n.languages?.length || BOT.test(ua)) return 'never'

  const { width, height } = w.screen
  const short = Math.min(width, height)
  const size = `${width}x${height}`
  const phone = /Android|iPhone|iPod|Mobile/i.test(ua)
  if (!phone && short < 600) return 'touch'
  if (size === '800x600' || (size === '1280x1200' && /Windows/.test(ua))) return 'touch'
  if (phone && (n.maxTouchPoints === 0 || size === '412x823' || size === '1600x1200' || size === '1024x1024')) return 'touch'

  const known = /(?:^|; )_ga=/.test(w.document.cookie)
  if (!known && !w.document.referrer && !CAMPAIGN.test(w.location.search)) return 'settle'
  return 'now'
}

/** Runs `start` once, when the gate opens. `never` never runs it. */
export function whenHuman(start: () => void, gate: Gate = gateFor(), w: Window = window) {
  if (gate === 'never') return
  if (gate === 'now') return start()
  const signals = ['pointerdown', 'pointermove', 'touchstart', 'wheel', 'keydown'] as const
  let left = 10
  let timer: ReturnType<typeof setInterval> | undefined
  const open = () => {
    clearInterval(timer)
    signals.forEach(s => w.removeEventListener(s, onSignal, true))
    start()
  }
  // Scripts can fire events too; only the browser itself sets isTrusted.
  const onSignal = (e: Event) => { if (e.isTrusted) open() }
  signals.forEach(s => w.addEventListener(s, onSignal, { capture: true, passive: true }))
  if (gate === 'settle') {
    timer = setInterval(() => {
      if (w.document.visibilityState === 'visible' && --left <= 0) open()
    }, 1000)
  }
}
