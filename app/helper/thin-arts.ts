import type {ResponseSharedPage} from '~/types'

// Which pieces are fit for a strip on Home: named, drawn rather than
// photographed, and not all from one creator.

const DEFAULT_NAME = /^(untitled|board \d+|art \d+)?$/i
// Slugs the backend makes when nothing better was given: untitled-12812,
// board-1-14381, art-1000250471.
const DEFAULT_SLUG = /^(untitled|board-\d+|art)-\d+$/i

/** A sloppy title on a default slug: "Untitled", "Board 2", or a name with
 *  under two letters ("6", "..", "x") on untitled-12812. A real title on a
 *  default slug ("Lugar nevado" on untitled-14716, renamed later) is fine,
 *  and so is a short name the slug backs up. */
function isLowEffort(item: {name?: string, id_string?: string}): boolean {
    const name = (item.name || '').trim()
    const sloppyName = DEFAULT_NAME.test(name) || (name.match(/\p{L}/gu)?.length || 0) < 2
    return sloppyName && DEFAULT_SLUG.test(item.id_string || '')
}

// A photo or a downloaded picture run through the converter and published
// as is, told by its file name: "Images (82)", "Download (57)", "IMG_2041",
// "Screenshot 2026 12 08", a long hex hash, "... Pinterest". Home's What's
// new is for pixel art people drew; these keep their own pages. Size is no
// sign: hand-drawn scenes and sprite sheets run past 128px too.
const FILE_NAME = /^(images?|download|img|dsc|pxl|photo|unnamed|maxresdefault)([\s_-]*(\(\d+\)|\d+))*$|^(screenshot|whatsapp)\b|^[0-9a-f]{16,}$|pinterest/i

// A photo can carry an ordinary name ("Ian"), so its colors decide too:
// the converter caps a picture at 64, and pieces at that cap are converted
// pictures, not drawings. color_count comes from the list API; an older
// API without it leaves this to the name alone.
const PHOTO_COLORS = 64

function looksLikePhoto(item: {name?: string, color_count?: number | null}): boolean {
    return FILE_NAME.test((item.name || '').trim()) || (item.color_count ?? 0) >= PHOTO_COLORS
}

/** Pick `limit` pieces, newest first within each tier: named pieces, then
 *  low-effort ones, at most `cap` per creator. When that leaves the page
 *  short, the cap rises a step at a time rather than the page coming up
 *  short -- a visitor who set eight columns wants whole rows -- so the fill
 *  is still spread across creators. With a set column count (`row`), the
 *  result is cut to whole rows. */
export function thinByCreator(res: ResponseSharedPage, limit: number, cap: number, row = 0): ResponseSharedPage {
    if (!res?.results) return res
    const perUser = new Map<string, number>()
    const out: typeof res.results = []
    const picked = new Set<number>()
    const take = (list: typeof res.results, max: number) => {
        for (const item of list) {
            if (out.length >= limit) return
            if (picked.has(item.id)) continue
            const who = (item as any).creator?.username || `#${item.id}`
            const n = perUser.get(who) || 0
            if (n >= max) continue
            perUser.set(who, n + 1)
            picked.add(item.id)
            out.push(item)
        }
    }
    const art = res.results.filter(i => !looksLikePhoto(i as any))
    const named = art.filter(i => !isLowEffort(i))
    const lowEffort = art.filter(i => isLowEffort(i))
    take(named, cap)
    // A slow week: fill up with the low-effort ones, newest first.
    take(lowEffort, cap)
    // Still short: one more per creator each round, named pieces first. These
    // go last, after the low-effort ones -- variety first, then fill.
    for (let max = cap + 1; out.length < limit && picked.size < art.length; max++) {
        take(named, max)
        take(lowEffort, max)
    }
    const whole = row > 0 && out.length >= row ? out.length - (out.length % row) : out.length
    return {...res, results: out.slice(0, whole)}
}
