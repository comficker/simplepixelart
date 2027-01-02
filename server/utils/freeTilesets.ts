// Public tilesets offered as a free download: the ones that declare a licence
// in meta.about. The sitemap and the links to them read this list.
import {ofetch} from 'ofetch'
import {tilesetLicense} from '~/helper/tileset-license'

export interface FreeTileset {
    id_string: string
    name: string
    updated?: string
    worlds: { id_string: string; updated?: string }[]
}

/** The rows of the public list that are free downloads, with their public maps. */
export function pickFreeTilesets(rows: any[]): FreeTileset[] {
    return rows
        .filter(r => r?.id_string && r.status === 'public' && tilesetLicense(r.meta?.about))
        .map(r => ({
            id_string: r.id_string,
            name: r.name || r.id_string,
            updated: r.updated,
            worlds: (r.worlds || [])
                .filter((w: any) => w?.id_string && w.status === 'public')
                .map((w: any) => ({id_string: w.id_string, updated: w.updated})),
        }))
}

const load = defineCachedFunction(async (): Promise<FreeTileset[]> => {
    const api = useRuntimeConfig().public.api as string
    const rows: any[] = []
    for (let page = 1, pages = 1; page <= pages && page <= 10; page++) {
        const res = await ofetch(`${api}/coloring/tilesets/`, {query: {public: 1, page, page_size: 100}, timeout: 8000})
        rows.push(...(res?.results || []))
        pages = Number(res?.num_pages) || 1
    }
    return pickFreeTilesets(rows)
}, {name: 'free-tilesets', maxAge: 60 * 60, swr: true, getKey: () => 'all'})

/** Empty when the API cannot be reached: a page or sitemap goes without. */
export const freeTilesets = () => load().catch(() => [] as FreeTileset[])
