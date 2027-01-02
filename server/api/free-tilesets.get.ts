// The free tilesets, for the links to them (components/FreeTilesets.vue).
export default defineEventHandler(async (event) => {
    setResponseHeader(event, 'cache-control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400')
    return (await freeTilesets()).map(({id_string, name}) => ({id_string, name}))
})
