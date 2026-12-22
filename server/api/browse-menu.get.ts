import {LOCALES} from '~/helper/locales'
import {MIN_SIZE_ARTS} from '~/helper/thin-tags'
import type {TagIndexRow} from './tags-index.get'
// The top bar's Browse menu: the most-used tags, square sizes and colour
// tags, each list in A-Z (sizes smallest first). One small cached response,
// fetched the first time the menu opens.
const LANGS = new Set<string>(LOCALES.map(l => l.code))
const TAG_LIMIT = 30
const SIZE_LIMIT = 12

// Colour tags that exist in the library, with a swatch for each.
const COLORS: Record<string, string> = {
    'black': '#1c1a17',
    'black-and-white': 'linear-gradient(135deg, #1c1a17 50%, #ffffff 50%)',
    'blue': '#2f6fdf',
    'brown': '#8b5a2b',
    'gold': '#d4a017',
    'green': '#3fa34d',
    'grey': '#9a958c',
    'orange': '#f08a24',
    'pink': '#f06ba8',
    'purple': '#8456d1',
    'rainbow': 'linear-gradient(90deg, #e53935, #fb8c00, #fdd835, #43a047, #1e88e5, #8e24aa)',
    'red': '#e03a3a',
    'white': '#ffffff',
    'yellow': '#f5d33d',
}
// Tags that are a size or a colour already have their own column.
const SIZE_TAG = /^\d+x\d+(-\d+)?$/

export type BrowseMenu = {
    tags: { slug: string; title: string }[]
    sizes: { w: number; h: number; count: number }[]
    colors: { slug: string; title: string; swatch: string }[]
}

export default defineCachedEventHandler(async (event): Promise<BrowseMenu> => {
    const lang = langOf(event)
    const api = useRuntimeConfig().public.api as string
    const [index, sizes] = await Promise.all([
        $fetch<TagIndexRow[]>('/api/tags-index', {query: {lang}}).catch(() => [] as TagIndexRow[]),
        $fetch<{ width: number; height: number; count: number }[]>(`${api}/coloring/shared-pages/sizes/`, {
            headers: {'Accept-Language': lang},
            timeout: 8000,
        }).catch(() => []),
    ])
    const az = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title, lang)

    // One of a singular/plural pair (icon, icons): the more used, listed first.
    const seen = new Set<string>()
    const tags = index
        .filter(t => !SIZE_TAG.test(t.slug) && !(t.slug in COLORS))
        .filter(t => {
            const stem = t.slug.replace(/s$/, '')
            if (seen.has(stem)) return false
            seen.add(stem)
            return true
        })
        .slice(0, TAG_LIMIT)
        .sort(az)
    const colors = index
        .filter(t => t.slug in COLORS)
        .map(t => ({slug: t.slug, title: t.title, swatch: COLORS[t.slug]!}))
        .sort(az)
    const square = (sizes || [])
        .filter(s => s.width > 0 && s.width === s.height && s.count >= MIN_SIZE_ARTS)
        .sort((a, b) => b.count - a.count)
        .slice(0, SIZE_LIMIT)
        .sort((a, b) => a.width - b.width)
        .map(s => ({w: s.width, h: s.height, count: s.count}))

    setResponseHeader(event, 'cache-control', 'public, max-age=600, s-maxage=21600, stale-while-revalidate=86400')
    return {tags, sizes: square, colors}
}, {
    name: 'browse-menu-v3',
    maxAge: 60 * 60 * 6,
    swr: true,
    getKey: event => langOf(event),
})

function langOf(event: Parameters<typeof getQuery>[0]): string {
    const l = String(getQuery(event).lang || 'en')
    return LANGS.has(l) ? l : 'en'
}
