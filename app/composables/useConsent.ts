import {asksForConsent, CONSENT_KEY, savedConsent} from '~/helper/consent'

// Google's own consent message (AdSense, Privacy & messaging). It loads with
// the ad script, so only pages with an ad have it; its answer is kept in a
// cookie, which tells the other pages that the visitor was already asked.
const googleAsks = () => typeof (window as any).__tcfapi === 'function'
const googleAnswered = () => /(^|; )FCCDCF=/.test(document.cookie)

export function useConsent() {
  const open = useState('consent-open', () => false)

  function apply(granted: boolean) {
    const w = window as any
    if (typeof w.gtag !== 'function') {
      w.dataLayer = w.dataLayer || []
      w.gtag = function () { w.dataLayer.push(arguments) }
    }
    const state = granted ? 'granted' : 'denied'
    w.gtag('consent', 'update', {
      ad_storage: state,
      ad_user_data: state,
      ad_personalization: state,
      analytics_storage: state,
    })
  }

  function choose(granted: boolean) {
    apply(granted)
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({choice: granted ? 'accepted' : 'rejected', ts: Date.now()}))
    } catch {}
    if (!granted) clearGoogleCookies()
    open.value = false
  }

  /** On load: put the saved choice back, or ask where asking is needed. */
  function restore() {
    const saved = savedConsent()
    if (saved) apply(saved === 'accepted')
    else open.value = asksForConsent() && !googleAsks() && !googleAnswered()
  }

  /** "Cookie settings": Google's message for whoever got that one, else ours. */
  function openSettings() {
    if (!googleAsks() && !googleAnswered()) {
      open.value = true
      return
    }
    const w = window as any
    w.googlefc = w.googlefc || {}
    w.googlefc.callbackQueue = w.googlefc.callbackQueue || []
    w.googlefc.callbackQueue.push({CONSENT_API_READY: () => w.googlefc.showRevocationMessage()})
    if (googleAsks()) return
    // This page has no ad, so load the message on its own.
    const s = document.createElement('script')
    s.async = true
    s.src = 'https://fundingchoicesmessages.google.com/i/pub-7842478840527195?ers=1'
    s.onerror = () => { open.value = true }
    document.head.appendChild(s)
  }

  return {open, choose, restore, openSettings, googleAsks}
}

/** Denying stops new cookies but leaves the ones set while it was granted. */
function clearGoogleCookies() {
  const domain = location.hostname.replace(/^www\./, '')
  for (const part of document.cookie.split('; ')) {
    const name = part.split('=')[0] ?? ''
    if (!/^_(ga|gcl)/.test(name)) continue
    for (const d of ['', `; domain=.${domain}`]) {
      document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT${d}`
    }
  }
}
