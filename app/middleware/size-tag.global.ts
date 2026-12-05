import {sizeTagTarget} from '~/helper/thin-tags'
import {LOCALE_PREFIX} from '~/helper/locales'

// Tags named for a canvas size (/arts/32x32, /arts/32x32-236, /es/arts/64px)
// competed with /arts/size-NxN for the same searches; they 301 there, in the
// same locale. A route middleware rather than a server one so a tag chip
// clicked in the app lands on the size page too.
const TAG_PATH = new RegExp(`^${LOCALE_PREFIX}\\/arts\\/([^/]+)\\/?$`)

export default defineNuxtRouteMiddleware((to) => {
  const m = to.path.match(TAG_PATH)
  const target = m && sizeTagTarget(m[2]!)
  if (target) return navigateTo({path: `${m![1] || ''}/arts/${target}`, query: to.query}, {redirectCode: 301})
})
