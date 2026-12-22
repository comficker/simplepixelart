import data from '../data/gsc-keep.json'

// URLs that already earn Google Search impressions (scripts/seo/gsc-keep.py
// regenerates the JSON from Search Console; nothing calls GSC at request time).
// Sitemaps keep listing these even when the page is thin. Thin pages outside
// the list stay live and indexable, reached through links -- they are only
// not advertised (onpage-minimum, 29/11/2026: no noindex for thin pages).
const localeArts = new Map<string, Set<string>>(
    Object.entries(data.localeArts as Record<string, string[]>).map(([c, v]) => [c, new Set(v)]))

/** /<locale>/arts/<slug> (tag or size-WxH) has impressions. */
export const localeArtsHasImpressions = (locale: string, slug: string) =>
    !!localeArts.get(locale)?.has(slug)
export const PALETTES_WITH_IMPRESSIONS = new Set<string>(data.palettes)
export const ARTS_WITH_IMPRESSIONS = new Set<string>(data.arts)
