import {PREFIXED_LOCALES} from '~/helper/locales'
import {ofetch} from "ofetch";
import {KEEP_THIN_SIZES, MIN_SIZE_ARTS} from "~/helper/thin-tags";

const domain = "simplepixelart.com"
const LOCALES = PREFIXED_LOCALES

export default defineEventHandler(async (event) => {
    defaultContentType(event, "text/xml")
    setHeader(event, 'cache-control', 'public, max-age=3600, stale-while-revalidate=86400')

    let sizes: { width: number; height: number; count: number }[] = []
    try {
        sizes = await ofetch(`https://touch.ninosaur.com/coloring/shared-pages/sizes/`)
    } catch {
        // Serve a valid empty urlset rather than a 500 — a broken sitemap is worse
        // than a stale one, and the next fetch will refill it.
    }

    const lastmod = new Date().toISOString()
    // Size pages are index,follow with a self canonical in every locale, so
    // each locale goes in as a page of its own with the full set of
    // alternates, as in the tag sitemap.
    const urls = (sizes || [])
        .filter(s => s.width > 0 && s.height > 0
            // Thin sizes stay indexable but are only listed once they earn
            // impressions.
            && (s.count >= MIN_SIZE_ARTS || KEEP_THIN_SIZES.has(`size-${s.width}x${s.height}`)
                || LOCALES.some(c => localeArtsHasImpressions(c, `size-${s.width}x${s.height}`))))
        .map(s => {
            const path = `/arts/size-${s.width}x${s.height}`
            const alts =
                `<xhtml:link rel="alternate" hreflang="x-default" href="https://${domain}${path}"/>` +
                `<xhtml:link rel="alternate" hreflang="en" href="https://${domain}${path}"/>` +
                LOCALES.map(c => `<xhtml:link rel="alternate" hreflang="${c}" href="https://${domain}/${c}${path}"/>`).join('')
            // Sizes holding more art are the ones worth crawling most often.
            const priority = s.count >= 10 ? 0.8 : 0.6
            // A thin size kept for its English traffic is listed in another
            // locale only where that page earns impressions itself.
            const slug = `size-${s.width}x${s.height}`
            const locales = s.count >= MIN_SIZE_ARTS ? LOCALES : LOCALES.filter(c => localeArtsHasImpressions(c, slug))
            const enListed = s.count >= MIN_SIZE_ARTS || KEEP_THIN_SIZES.has(slug)
            return [...(enListed ? [''] : []), ...locales.map(c => `/${c}`)].map(prefix =>
                `<url>` +
                `<loc>https://${domain}${prefix}${path}</loc>` +
                `<lastmod>${lastmod}</lastmod>` +
                `<changefreq>weekly</changefreq>` +
                `<priority>${prefix ? (priority - 0.2).toFixed(1) : priority.toFixed(1)}</priority>` +
                alts +
                `</url>`
            ).join('')
        }).join('')

    return `<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="/sitemap-template.xsl"?>` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`
})
