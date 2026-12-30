// Session tokens must never reach analytics or ads. The server already takes
// them off the address (server/middleware/auth-tokens.ts); this is the second
// lock, run right before each third-party script reads it.
const TOKEN = /(?:access|refresh)_token/i

export const hasTokens = (url: string) => TOKEN.test(url)

export function stripTokens(url: string): string {
  if (!hasTokens(url)) return url
  try {
    const u = new URL(url)
    // The value too: a nested address (?next=...) can carry them.
    for (const [k, v] of [...u.searchParams]) if (hasTokens(k) || hasTokens(v)) u.searchParams.delete(k)
    if (hasTokens(u.hash)) u.hash = ''
    return u.href
  } catch {
    return url.split(/[?#]/)[0]!
  }
}

export function cleanAddressBar() {
  const clean = stripTokens(location.href)
  if (clean !== location.href) history.replaceState(history.state, '', clean)
}
