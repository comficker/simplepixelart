// Tilesets offered as a free download, and their public maps. The pages read
// the same in every language, so each is listed once, in English.
const domain = 'simplepixelart.com'

export default defineEventHandler(async (event) => {
    const lastmod = new Date().toISOString()
    const entry = (loc: string, updated: string | undefined, priority: string) =>
        `<url><loc>https://${domain}${loc}</loc><lastmod>${updated || lastmod}</lastmod>` +
        `<changefreq>monthly</changefreq><priority>${priority}</priority></url>`
    const urls = (await freeTilesets()).flatMap(s => [
        entry(`/tilesets/${s.id_string}`, s.updated, '0.8'),
        ...s.worlds.map(w => entry(`/worlds/${w.id_string}`, w.updated, '0.6')),
    ]).join('')
    defaultContentType(event, 'text/xml')
    setHeader(event, 'cache-control', 'public, max-age=3600, stale-while-revalidate=86400')
    return `<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="/sitemap-template.xsl"?>` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`
})
