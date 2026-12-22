// The visitor's analytics consent, as the ConsentBanner and the Consent Mode
// defaults in nuxt.config decide it: a saved choice wins; with none, the
// regions that default to denied (EEA, UK, Switzerland -- read from the time
// zone, since the page has no geo lookup) stay denied until accepted.
export const CONSENT_KEY = 'sp_consent_v1'

// Europe/* minus the countries that need no banner. Europe/Belgrade stays in:
// browsers report it for Zagreb and Ljubljana too. nuxt.config puts this same
// pattern in the head script, so the banner and the defaults cannot disagree.
export const CONSENT_ZONES = /^(Europe\/(?!(Moscow|Kaliningrad|Samara|Saratov|Volgograd|Astrakhan|Ulyanovsk|Kirov|Simferopol|Istanbul|Kiev|Kyiv|Uzhgorod|Zaporozhye|Minsk|Chisinau|Tiraspol|Tirane)$)|Arctic\/|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe|Faeroe)$|Asia\/(Nicosia|Famagusta)$|Africa\/Ceuta$)/

export function asksForConsent(): boolean {
  try {
    return CONSENT_ZONES.test(Intl.DateTimeFormat().resolvedOptions().timeZone || '')
  } catch {
    return true
  }
}

export function savedConsent(): 'accepted' | 'rejected' | null {
  try {
    const raw = localStorage.getItem(CONSENT_KEY)
    if (raw) return JSON.parse(raw).choice === 'accepted' ? 'accepted' : 'rejected'
  } catch {}
  return null
}

export function analyticsDenied(): boolean {
  const saved = savedConsent()
  return saved ? saved !== 'accepted' : asksForConsent()
}
