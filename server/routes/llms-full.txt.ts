// /llms-full.txt: everything a language model needs in one file.
//
// llms.txt (the index), then the product details written for this file,
// the comparison tables and the home page FAQ -- the last two read from the
// same English copy the pages render, so this file never drifts from them.
import en from '~~/i18n/locales/en.json'
import {COMPARE_CHECKED, COMPARE_ROWS, COMPETITORS} from '~/helper/compare'

const strip = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()

export default defineEventHandler(async (event) => {
    const storage = useStorage('assets:server')
    const read = async (name: string) => {
        const body = await storage.getItemRaw(`text/${name}`)
        return body == null ? '' : typeof body === 'string' ? body : new TextDecoder().decode(body)
    }
    const [index, details] = await Promise.all([read('llms.txt'), read('llms-full-base.md')])

    const data = (en as any).compare_data
    const labels = (en as any).p_compare
    const compare = COMPETITORS.map((c) => {
        const item = data.items[c.slug]
        const rows = COMPARE_ROWS.map(k => `| ${labels[`row_${k}`]} | ${data.spa.values[k]} | ${item.values[k]} |`)
        return [
            `### SimplePixelArt vs ${c.name}`,
            `URL: https://simplepixelart.com/compare/${c.slug}`,
            '',
            item.summary,
            '',
            `| | SimplePixelArt | ${c.name} |`,
            '|---|---|---|',
            ...rows,
            '',
            `Where ${c.name} is ahead: ${item.otherWins.join(' ')}`,
            '',
            `${c.name} facts from its official site, checked ${COMPARE_CHECKED} ("—" = not stated there): ${c.sources.join(', ')}`,
        ].join('\n')
    }).join('\n\n')

    const p = (en as any).p_index
    const faq: string[] = []
    for (let i = 0; p[`faq${i}q`]; i++) faq.push(`### ${strip(p[`faq${i}q`])}\n${strip(p[`faq${i}a`])}`)

    const body = [
        index.trim(),
        '',
        details.trim(),
        '',
        '## Comparison tables',
        '',
        `Why SimplePixelArt: ${data.spa.wins.join(' ')}`,
        '',
        compare,
        '',
        '## Frequently asked questions',
        '',
        faq.join('\n\n'),
        '',
    ].join('\n')

    setHeader(event, 'content-type', 'text/plain; charset=utf-8')
    setHeader(event, 'cache-control', 'public, max-age=3600')
    return body
})
