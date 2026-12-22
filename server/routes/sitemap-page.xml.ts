import {ofetch} from "ofetch";

const domain = "simplepixelart.com"
// The newest public uploads, listed before they can earn a like or an impression.
const NEWEST_GRACE = 300

type Row = { id_string: string; updated: string }

export default defineEventHandler(async (event) => {
    // Only the art the page will actually let Google index. This used to list
    // every public template, but /art/<slug> noindexes anything without a
    // description or matching the IP deny-list -- 190 of 393 URLs, which is
    // most of Search Console's "Excluded by 'noindex' tag". The backend owns
    // the rule (SharedPage.is_indexable) so the sitemap and the page cannot
    // disagree again.
    // A failed fetch serves a valid empty urlset rather than a 500 to crawlers.
    const rows: Row[] | null = await ofetch(
        `https://touch.ninosaur.com/coloring/shared-pages/indexable/`,
    ).catch(() => null)

    // Engagement, from the public list (likes per piece). Most art pages
    // carry ~60 words of their own and ~70% of them earned no impression in
    // 90 days, so the sitemap lists the ones people respond to: a like, a
    // Search impression (gsc-keep.json), or one of the newest uploads still
    // waiting for either. The rest stay indexable, reached through tag
    // pages and links (onpage-minimum: no noindex for thin pages). A failed
    // walk lists everything, as before.
    const likes = new Map<string, number>()
    const newest = new Set<string>()
    for (let page = 1; page <= 30; page++) {
        const res: { results?: { id_string: string; likes: number }[]; links?: { next?: string } } | null =
            await ofetch(`https://touch.ninosaur.com/coloring/shared-pages/`, {
                query: {page_size: 500, page, ordering: '-id'},
            }).catch(() => null)
        if (!res?.results?.length) break
        for (const r of res.results) {
            likes.set(r.id_string, r.likes || 0)
            if (likes.size <= NEWEST_GRACE) newest.add(r.id_string)
        }
        if (!res.links?.next) break
    }
    const strong = (r: Row) => (likes.get(r.id_string) || 0) > 0 || ARTS_WITH_IMPRESSIONS.has(r.id_string)
    const listed = likes.size ? (rows || []).filter(r => strong(r) || newest.has(r.id_string)) : (rows || [])

    const lastmod = new Date().toISOString()
    // Each art URL carries its image -- the same versioned ~512px upscale the
    // page shows -- so Google Images finds it without rendering the page.
    const image = (r: Row) => {
        const v = Date.parse(r.updated)
        const q = Number.isFinite(v) ? `?v=${v}` : ''
        return `https://touch.ninosaur.com/coloring/files/art-large/${r.id_string}.png${q}`
    }
    const urls = listed.map(r =>
        '<url>' +
        `<loc>https://${domain}/art/${r.id_string}</loc>` +
        `<lastmod>${r.updated || lastmod}</lastmod>` +
        '<changefreq>weekly</changefreq>' +
        `<priority>${!likes.size || strong(r) ? '0.8' : '0.6'}</priority>` +
        `<image:image><image:loc>${image(r)}</image:loc></image:image>` +
        '</url>',
    ).join('')

    defaultContentType(event, "text/xml")
    setHeader(event, 'cache-control', 'public, max-age=3600, stale-while-revalidate=86400')
    return '<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="/sitemap-template.xsl"?>' +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls}</urlset>`
})
