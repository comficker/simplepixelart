// Google and Apple sign-in come back with the session tokens in the query
// (/auth/callback for Google, / for Apple). Move them to the auth cookies and
// answer with the same address without them, so no page is ever opened at an
// address that holds a session: analytics, ads, the browser history and the
// referrer all read it from there.
const TOKEN = /(?:access|refresh)_token/i
const JWT = /^[\w-]+\.[\w-]+\.[\w-]+$/
// As long as useStatefulCookie keeps them.
const MAX_AGE = 60 * 60 * 24 * 7 * 30

export default defineEventHandler((event) => {
  const url = getRequestURL(event)
  const query = url.searchParams
  if (!TOKEN.test(url.search)) return

  const access = query.get('access_token') || ''
  const refresh = query.get('refresh_token') || ''
  if (JWT.test(access) && JWT.test(refresh)) {
    setCookie(event, 'auth_token', access, {path: '/', maxAge: MAX_AGE})
    setCookie(event, 'auth_token_refresh', refresh, {path: '/', maxAge: MAX_AGE})
    // Tells the page that this visit is the sign-in itself (see auth.client.ts).
    setCookie(event, 'auth_fresh', '1', {path: '/', maxAge: 600})
  }

  // The value too: a nested address (?next=...) can carry them.
  for (const [k, v] of [...query]) if (TOKEN.test(k) || TOKEN.test(v)) query.delete(k)
  setHeader(event, 'cache-control', 'no-store')
  setHeader(event, 'referrer-policy', 'no-referrer')
  // One leading slash: "//host" would send the visitor to another site.
  const path = url.pathname.replace(/^\/+/, '/')
  return sendRedirect(event, path + (query.size ? `?${query}` : ''), 302)
})
