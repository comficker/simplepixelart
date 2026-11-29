/**
 * Side-by-side comparisons with other pixel art editors (/compare/<slug>).
 *
 * The copy lives in the locale files under `compare_data` (English is the
 * source; the other six are translations of it). This file keeps what does
 * not translate: slugs, names, search keywords and the official pages each
 * competitor's facts were read from.
 *
 * Rules for the copy: every SimplePixelArt claim must be something the
 * product does today, and every competitor claim must come from that tool's
 * own site (listed in `sources`, read on COMPARE_CHECKED). Anything the
 * official pages do not state is "—", never a guess. Where the other tool is
 * ahead, `otherWins` says so plainly. No digs at anyone.
 *
 * Pixilart's site turns automated readers away; its details were read in a
 * regular browser on 2026-11-29 (pixilart.com, /subscribe, /mobile).
 */

export const COMPARE_CHECKED = '2026-11-29'

/** The table rows, in order. Labels are translated (p_compare.row_<key>). */
export const COMPARE_ROWS = [
  'price', 'platforms', 'signup', 'layers', 'animation', 'spritesheet',
  'photo', 'ai', 'mcp', 'community', 'offline', 'openSource',
] as const
export type CompareRowKey = typeof COMPARE_ROWS[number]

/** How many "SimplePixelArt is the pick" points compare_data.spa.wins holds. */
export const SPA_WIN_COUNT = 3

export interface Competitor {
  slug: string
  name: string
  keywords: string
  /** Lengths of compare_data.items.<slug>.otherWins / .faq. */
  otherWins: number
  faq: number
  /** Official pages the facts were read from, on COMPARE_CHECKED. */
  sources: string[]
}

export const COMPETITORS: Competitor[] = [
  {slug: 'aseprite', name: 'Aseprite', keywords: 'aseprite alternative, free aseprite alternative, aseprite online, aseprite vs, aseprite browser', otherWins: 2, faq: 2, sources: ['https://www.aseprite.org/', 'https://www.aseprite.org/faq/', 'https://www.aseprite.org/trial/']},
  {slug: 'piskel', name: 'Piskel', keywords: 'piskel alternative, piskel vs, free piskel alternative, piskel online, sites like piskel', otherWins: 2, faq: 2, sources: ['https://www.piskelapp.com/', 'https://www.piskelapp.com/download', 'https://github.com/piskelapp/piskel']},
  {slug: 'pixelorama', name: 'Pixelorama', keywords: 'pixelorama vs, pixelorama alternative, pixelorama online, free pixel art editor', otherWins: 2, faq: 2, sources: ['https://orama-interactive.itch.io/pixelorama', 'https://github.com/Orama-Interactive/Pixelorama', 'https://pixelorama.org/']},
  {slug: 'pixilart', name: 'Pixilart', keywords: 'pixilart alternative, pixilart vs, sites like pixilart, free pixilart alternative, pixel art app', otherWins: 2, faq: 2, sources: ['https://www.pixilart.com/', 'https://www.pixilart.com/subscribe', 'https://www.pixilart.com/mobile']},
  {slug: 'lospec-pixel-editor', name: 'Lospec Pixel Editor', keywords: 'lospec pixel editor, lospec pixel editor alternative, lospec editor vs, free online pixel editor', otherWins: 1, faq: 2, sources: ['https://lospec.com/pixel-editor', 'https://github.com/lospec/pixel-editor']},
  {slug: 'makepixel', name: 'MakePixel', keywords: 'makepixel, makepixel alternative, makepixel vs, ai pixel art editor, pixel art mcp', otherWins: 2, faq: 2, sources: ['https://makepixel.ai/', 'https://makepixel.ai/features/', 'https://makepixel.ai/pricing/', 'https://makepixel.ai/tools/']},
]

export const competitor = (slug: string) => COMPETITORS.find(c => c.slug === slug)
