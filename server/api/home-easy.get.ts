import type {ResponseSharedPage, SharedPage} from '~/types'
import {thinByCreator} from '~/helper/thin-arts'

// The easy pieces that open the home page: hand-pixelled, most liked first,
// on grids from 8x8 to 16x16 -- what a search for "easy pixel art" is after,
// and Google sends that search to Home. Same in every language, and it moves
// slowly, so one cached answer serves everyone.
const MIN = 8
const LIMIT = 16
const PER_CREATOR = 3

export type EasyArt = Pick<SharedPage, 'id' | 'id_string' | 'name' | 'width' | 'height' | 'updated'>

export default defineCachedEventHandler(async (event): Promise<EasyArt[]> => {
    const api = useRuntimeConfig().public.api as string
    const res = await $fetch<ResponseSharedPage>(`${api}/coloring/shared-pages/`, {
        query: {
            status: 'public', width__lt: 17, height__lt: 17, is_ai: 'false', template__isnull: 'true',
            ordering: '-score,-id', page_size: 96,
        },
        timeout: 8000,
    })
    // The API caps the size from above only; 4x4 and 5x7 doodles go here.
    const results = (res.results || []).filter(a => +a.width >= MIN && +a.height >= MIN)
    setResponseHeader(event, 'cache-control', 'public, max-age=600, s-maxage=21600, stale-while-revalidate=86400')
    return thinByCreator({...res, results}, LIMIT, PER_CREATOR).results
        .map(({id, id_string, name, width, height, updated}) => ({id, id_string, name, width, height, updated}))
}, {
    name: 'home-easy',
    maxAge: 60 * 60 * 6,
    swr: true,
    getKey: () => 'all',
})
