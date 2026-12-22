import {PREFIXED_LOCALES} from '~/helper/locales'
const domain = "simplepixelart.com"

const staticPages = [
    {loc: '/', changefreq: 'daily', priority: '1.0'},
    {loc: '/easy-pixel-art', changefreq: 'monthly', priority: '0.9'},
    {loc: '/pixel-art-grid', changefreq: 'weekly', priority: '0.8'},
    {loc: '/8-bit-pixel-art', changefreq: 'weekly', priority: '0.8'},
    {loc: '/ideas', changefreq: 'weekly', priority: '0.9'},
    {loc: '/learn/how-to-make-pixel-art', changefreq: 'monthly', priority: '0.8'},
    {loc: '/color-by-number', changefreq: 'monthly', priority: '0.8'},
    {loc: '/sprite-maker', changefreq: 'monthly', priority: '0.8'},
    {loc: '/pixel-art-animation-maker', changefreq: 'monthly', priority: '0.8'},
    {loc: '/color-by-number/christmas', changefreq: 'weekly', priority: '0.7'},
    {loc: '/color-by-number/thanksgiving', changefreq: 'weekly', priority: '0.7'},
    {loc: '/color-by-number/halloween', changefreq: 'weekly', priority: '0.7'},
    {loc: '/color-by-number/fall', changefreq: 'weekly', priority: '0.7'},
    {loc: '/color-by-number/for-kids', changefreq: 'weekly', priority: '0.7'},
    {loc: '/color-by-number/for-adults', changefreq: 'weekly', priority: '0.7'},
    {loc: '/palettes', changefreq: 'daily', priority: '0.8'},
    {loc: '/arts', changefreq: 'daily', priority: '0.8'},
    {loc: '/arts/sizes', changefreq: 'weekly', priority: '0.8'},
    {loc: '/tags', changefreq: 'weekly', priority: '0.8'},
    {loc: '/creator', changefreq: 'daily', priority: '0.7'},
    {loc: '/collections', changefreq: 'daily', priority: '0.7'},
    {loc: '/about', changefreq: 'monthly', priority: '0.4'},
    {loc: '/contact', changefreq: 'yearly', priority: '0.3'},
    {loc: '/privacy', changefreq: 'yearly', priority: '0.3'},
    {loc: '/terms', changefreq: 'yearly', priority: '0.3'},
    {loc: '/guidelines', changefreq: 'yearly', priority: '0.3'},
    {loc: '/dmca', changefreq: 'yearly', priority: '0.3'},
    // Game dev pages, English only so far.
    {loc: '/pixel-art-for-godot', changefreq: 'monthly', priority: '0.8'},
    {loc: '/mcp', changefreq: 'monthly', priority: '0.7'},
    {loc: '/gif-to-sprite-sheet', changefreq: 'monthly', priority: '0.8'},
    {loc: '/compare', changefreq: 'monthly', priority: '0.6'},
    {loc: '/compare/aseprite', changefreq: 'monthly', priority: '0.7'},
    {loc: '/compare/piskel', changefreq: 'monthly', priority: '0.7'},
    {loc: '/compare/pixelorama', changefreq: 'monthly', priority: '0.7'},
    {loc: '/compare/pixilart', changefreq: 'monthly', priority: '0.7'},
    {loc: '/compare/lospec-pixel-editor', changefreq: 'monthly', priority: '0.7'},
    {loc: '/compare/makepixel', changefreq: 'monthly', priority: '0.7'},
]

// Locale codes are only listed for pages whose content is actually translated.
// Submitting /ja/privacy while it still reads in English would be asking Google
// to index a page that does not deliver what the URL promises.
const LOCALES = PREFIXED_LOCALES
const TRANSLATED = new Set(['/', '/arts', '/arts/sizes', '/tags', '/compare', '/compare/aseprite', '/compare/piskel', '/compare/pixelorama', '/compare/pixilart', '/compare/lospec-pixel-editor', '/compare/makepixel', '/palettes', '/easy-pixel-art', '/pixel-art-grid', '/8-bit-pixel-art', '/ideas', '/creator', '/collections', '/about', '/contact',
    '/color-by-number', '/color-by-number/christmas', '/color-by-number/thanksgiving', '/color-by-number/halloween',
    '/color-by-number/fall', '/color-by-number/for-kids', '/color-by-number/for-adults'])

const localise = (loc: string, code: string) =>
    `https://${domain}/${code}${loc === '/' ? '' : loc}`

export default defineEventHandler((event) => {
    defaultContentType(event, "text/xml")
    setHeader(event, 'cache-control', 'public, max-age=86400, stale-while-revalidate=604800')
    const lastmod = new Date().toISOString()
    const urls = staticPages.flatMap(p => {
        const translated = TRANSLATED.has(p.loc)
        const alts = !translated ? '' :
            `<xhtml:link rel="alternate" hreflang="x-default" href="https://${domain}${p.loc}"/>` +
            `<xhtml:link rel="alternate" hreflang="en" href="https://${domain}${p.loc}"/>` +
            LOCALES.map(c => `<xhtml:link rel="alternate" hreflang="${c}" href="${localise(p.loc, c)}"/>`).join('')
        const entry = (loc: string) =>
            `<url>` +
            `<loc>${loc}</loc>` +
            `<lastmod>${lastmod}</lastmod>` +
            `<changefreq>${p.changefreq}</changefreq>` +
            `<priority>${p.priority}</priority>` +
            alts +
            `</url>`
        return [
            entry(`https://${domain}${p.loc}`),
            ...(translated ? LOCALES.map(c => entry(localise(p.loc, c))) : []),
        ]
    }).join('')
    return `<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="/sitemap-template.xsl"?>` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`
})
