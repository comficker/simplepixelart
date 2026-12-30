// GA4 events, sent through the Firebase Analytics instance the firebase
// plugin starts once the page settles. Events fired before it is up wait in
// a short queue; in dev (no analytics) they go nowhere. Names follow the
// mobile app's where the action is the same (new_canvas, art_remix), and
// GA's recommended ones otherwise (login, sign_up).
// Never name a param `source`, `medium`, `campaign`, `term` or `content`: GA4
// reads those as the traffic source and overwrites the session's. Where on
// the site something happened goes in `placement`.
type TrackParams = Record<string, string | number | boolean | undefined>

let send: ((name: string, params?: TrackParams) => void) | null = null
const pending: [string, TrackParams | undefined][] = []

// Events that are something the visitor did with the product, as opposed
// to errors and bookkeeping. The first one marks the visit engaged.
const NOT_PRODUCT = /_failed$|^app_exception$|^save_recovered$|^engaged_visit$/
let onProduct: (() => void) | null = null
export function onProductEvent(fn: (() => void) | null) {
  onProduct = fn
}

export function track(name: string, params?: TrackParams) {
  if (import.meta.server) return
  if (onProduct && !NOT_PRODUCT.test(name)) onProduct()
  if (send) send(name, params)
  else if (pending.length < 50) pending.push([name, params])
}

// `feature_use`: a named editor or tool feature did its job (a layer added, a
// palette applied, borders built). Once per page load and feature, so it
// counts people and not clicks. The name goes in `tool`, a param GA already
// has as a dimension.
const featuresUsed = new Set<string>()
export function trackFeature(tool: 'layers' | 'palette' | 'reference' | 'animation' | 'borders' | 'converter') {
  if (import.meta.server || featuresUsed.has(tool)) return
  featuresUsed.add(tool)
  track('feature_use', {tool})
}

export function setTracker(fn: (name: string, params?: TrackParams) => void) {
  send = fn
  for (const [name, params] of pending.splice(0)) fn(name, params)
}

// A short, low-cardinality reason for a *_failed event: the backend's error
// code when it sent one (ART_EMPTY...), else what kind of failure it was.
// Never the raw message -- that would put free text into GA.
export function failReason(e: any): string {
  const data = e?.response?._data ?? e?.data
  const code = Array.isArray(data) ? data[0] : undefined
  if (typeof code === 'string' && /^[A-Z][A-Z0-9_]+$/.test(code)) return code
  const status = e?.statusCode ?? e?.response?.status
  if (status) return `http_${status}`
  if (e?.name === 'AbortError' || /timeout/i.test(e?.message || '')) return 'timeout'
  if (e?.name === 'FetchError') return 'network'
  if (e?.name === 'QuotaExceededError') return 'storage_full'
  return e?.name || 'error'
}

// The error's own message, cut down to what the browser wrote: no URLs,
// numbers or quoted strings (a file name could sit in one), so it stays
// short and low-cardinality. `export_failed TypeError` alone did not say
// which call broke.
export function failMessage(e: any): string {
  return String(e?.message ?? '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/"[^"]*"/g, '""')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || '(none)'
}
