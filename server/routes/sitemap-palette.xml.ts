import {ofetch} from "ofetch";
import type {ResponsePalette} from "~/types";

const domain = "simplepixelart.com"
const api = "https://touch.ninosaur.com"
const MIN_PALETTE_USES = 3

export default defineEventHandler(async (event) => {
    let out = '<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="/sitemap-template.xsl"?>'
    out += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    const lastmod = new Date().toISOString()

    const tags = await ofetch<{ id_string: string }[]>(`${api}/coloring/palettes/tags/`).catch(() => [])

    for (const t of (tags || [])) {
        if (!t.id_string) continue
        out += '<url>' +
            `<loc>https://${domain}/palettes/tag/${t.id_string}</loc>` +
            `<lastmod>${lastmod}</lastmod>` +
            '<changefreq>weekly</changefreq><priority>0.6</priority></url>'
    }

    const PER = 500
    const MAX_PAGES = 25
    for (let page = 1; page <= MAX_PAGES; page++) {
        const res = await ofetch<ResponsePalette>(`${api}/coloring/palettes/`, {
            // The API's default order (-score, -id) is stable; '-score' alone
            // tied across pages and dropped palettes between them.
            query: {page_size: PER, page},
        }).catch(() => null)
        const results = res?.results || []
        for (const p of results) {
            // Most palettes are one-off sets used by a single piece (~115
            // words, 0-3 art). Listed only once 3+ public pieces use one or
            // it earns impressions; the rest stay indexable, reached through
            // links (onpage-minimum: no noindex for thin pages).
            if (!p.id_string) continue
            if ((p.usage_count || 0) < MIN_PALETTE_USES && !PALETTES_WITH_IMPRESSIONS.has(p.id_string)) continue
            out += '<url>' +
                `<loc>https://${domain}/palettes/${p.id_string}</loc>` +
                `<lastmod>${p.updated || lastmod}</lastmod>` +
                '<changefreq>monthly</changefreq><priority>0.5</priority></url>'
        }
        if (!res?.links?.next || results.length < PER) break
    }

    out += '</urlset>'
    defaultContentType(event, "text/xml")
    setHeader(event, 'cache-control', 'public, max-age=3600, stale-while-revalidate=86400')
    return out
})
