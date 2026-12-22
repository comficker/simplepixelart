// The lists every page shares (popular tags, challenges, creators, the first
// grids) were asked of the API again on each server render. Their answers are
// kept in memory for signed-out renders: fresh for ten minutes, then served
// once more while a new copy loads. Stored as text, so no render can change
// what another one reads.
const FRESH = 10 * 60_000
const STALE = 60 * 60_000
const MAX = 150
const SHARED = /^\/coloring\/(tags\/(\?|$)|challenges\/(\?|$)|creators\/(top|new)\/|palettes\/tags\/|shared-pages\/(sizes\/)?(\?|$))/

type Entry = {text: string, at: number}
const store = new Map<string, Entry>()
const loading = new Map<string, Promise<string>>()

function load(key: string, request: string, options: any): Promise<string> {
    let p = loading.get(key)
    if (!p) {
        p = $fetch(request, options).then((res) => {
            const text = JSON.stringify(res ?? null)
            store.delete(key)
            store.set(key, {text, at: Date.now()})
            if (store.size > MAX) store.delete(store.keys().next().value!)
            return text
        }).finally(() => loading.delete(key))
        loading.set(key, p)
    }
    return p
}

export async function cachedApiFetch(request: any, options: any = {}): Promise<any> {
    const url = String(request)
    const query = {...options.params, ...options.query}
    const known = SHARED.test(url) && !query.user && !query.search && !query.following && !query.liked
    if (!known || (options.method && options.method !== 'GET')) return $fetch(request, options)

    // No visitor's cookie or abort signal in a request many renders share.
    const lang = new Headers(options.headers || {}).get('accept-language') || ''
    const shared = {baseURL: options.baseURL, query, timeout: 20_000, headers: {'Accept': 'application/json', ...(lang ? {'Accept-Language': lang} : {})}}
    const key = `${lang}|${url}|${JSON.stringify(query)}`
    const hit = store.get(key)
    const age = hit ? Date.now() - hit.at : Infinity
    if (hit && age < STALE) {
        // Most recently used goes last; the oldest is dropped first.
        store.delete(key)
        store.set(key, hit)
        if (age > FRESH) load(key, url, shared).catch(() => {})
        return JSON.parse(hit.text)
    }
    return JSON.parse(await load(key, url, shared))
}
