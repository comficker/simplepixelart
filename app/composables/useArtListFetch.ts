import type {ResponseSharedPage} from '~/types'

export function useArtListFetch(opts: {
    limit?: number
    status?: string
    ordering?: string
    exact?: boolean
    originalsOnly?: boolean
    /** At most this many pieces per creator (Home's What's new). One artist
     *  posting a batch of variants filled the whole strip, so the list is
     *  over-fetched and thinned: photos are dropped (looksLikePhoto), low-effort pieces (see isLowEffort) go
     *  behind the rest and each creator keeps only their newest few. */
    perCreator?: number
} = {}) {
    const route = useRoute()
    // Route identity, not URL building: on /ja/arts/size-16x16 the raw
    // route.path matches none of the patterns below and the gallery falls back
    // to listing everything.
    const path = useRoutePathNoLocale()
    const limit = opts.limit ?? 20
    const status = opts.status ?? 'public'
    const ordering = opts.ordering ?? ''
    const exact = opts.exact ?? false
    // From the URL like every other filter: the page and its item-list share
    // this request's key, so a value only one of them held never reached it.
    const search = computed(() => route.query.search?.toString() || undefined)

    const {pageSize, current: resultsCols} = useResultsCols()

    const effectiveLimit = computed(() => (exact ? limit : pageSize(limit)))

    const isNewView = computed(() => path.value === '/arts/new')
    const isDetailView = computed(() => path.value.startsWith('/art/'))
    const relatedId = computed(() => isDetailView.value ? route.params.id_string?.toString() : undefined)

    const sizeSlugMatch = computed(() => path.value.match(/^\/arts\/size-(\d+)x(\d+)$/i))

    const currentSize = computed(() => {
        if (sizeSlugMatch.value) {
            return {width: parseInt(sizeSlugMatch.value[1]!), height: parseInt(sizeSlugMatch.value[2]!)}
        }
        const w = route.query.width
        const h = route.query.height
        if (w && h) {
            const wn = parseInt(w.toString())
            const hn = parseInt(h.toString())
            if (!Number.isNaN(wn) && !Number.isNaN(hn)) return {width: wn, height: hn}
        }
        return null
    })

    const isoActive = computed(() =>
        route.query.is_iso === '1' || route.query.is_iso === 'true',
    )

    // Pieces their artists let others use elsewhere (CC BY or CC0).
    const openLicense = computed(() => route.query.license === 'open')
    const animOnly = computed(() => route.query.is_anim === '1')
    // Hand-pixelled (no AI) or AI-made only, from ?made=hand|ai.
    const made = computed<'hand' | 'ai' | ''>(() => route.query.made === 'hand' || route.query.made === 'ai' ? route.query.made : '')
    // The gallery's sorts. Popular is the default on /arts and its tag and
    // size pages; Newest has its own path; the other two ride on ?sort=.
    const isGallery = computed(() => path.value === '/arts' || (path.value.startsWith('/arts/') && !isNewView.value))
    const sort = computed<'popular' | 'trending' | 'following' | 'liked' | 'new'>(() => {
        if (isNewView.value) return 'new'
        const q = route.query.sort
        return q === 'trending' || q === 'following' || q === 'liked' ? q : 'popular'
    })

    const params = computed(() => ({
        status: isNewView.value ? 'public,pending' : status,
        slug: isNewView.value ? '/arts' : path.value,
        page: route.query.page ? Number.parseInt(route.query.page.toString()) : 1,
        // Four times the page to choose from; up to 300, so even 12 columns
        // (a 144-piece page) has enough left once each creator is capped.
        page_size: opts.perCreator ? Math.min(300, effectiveLimit.value * 4) : effectiveLimit.value,
        search: search.value,
        ordering: ordering || (isNewView.value ? '-updated'
            : isGallery.value && sort.value === 'popular' ? '-score,-id' : undefined),
        trending: isGallery.value && sort.value === 'trending' ? 'true' : undefined,
        following: isGallery.value && sort.value === 'following' ? 'true' : undefined,
        liked: isGallery.value && sort.value === 'liked' ? 'true' : undefined,
        is_anim: animOnly.value ? 'true' : undefined,
        is_ai: made.value === 'hand' ? 'false' : made.value === 'ai' ? 'true' : undefined,
        related: relatedId.value,
        width: !sizeSlugMatch.value && route.query.width ? route.query.width : undefined,
        height: !sizeSlugMatch.value && route.query.height ? route.query.height : undefined,
        is_iso: isoActive.value ? '1' : undefined,
        license: openLicense.value ? 'open' : undefined,
        template__isnull: opts.originalsOnly ? 'true' : undefined,
    }))

    const fetch = useAuthFetch<ResponseSharedPage>(`/coloring/shared-pages/`, {
        query: params,
        key: `item-list:${encodeURIComponent(route.fullPath)}:${ordering || 'default'}:${limit}${opts.originalsOnly ? ':orig' : ''}${opts.perCreator ? `:pc${opts.perCreator}` : ''}`,
        // Thinned here rather than in the template so the server payload
        // carries 24 pieces, not the 96 fetched to choose from.
        ...(opts.perCreator ? {transform: (res: ResponseSharedPage) => thinByCreator(
            res, effectiveLimit.value, opts.perCreator!,
            resultsCols.value === 'auto' ? 0 : resultsCols.value,
        )} : {}),
        // A page may start this list early and render item-list after (home,
        // art page). By default Nuxt's second call aborts the first request and
        // sends its own, and on the server it never reuses one that has
        // landed: every such page fetched its list twice. On the server, join
        // the one in flight or take what it brought. The browser keeps the
        // defaults, where a filter change must win over a request in flight.
        ...(import.meta.server ? {
            dedupe: 'defer' as const,
            getCachedData: (key: string, nuxtApp: any) => nuxtApp.payload.data[key],
        } : {}),
    })

    return {fetch, isNewView, sizeSlugMatch, currentSize, isoActive, openLicense, animOnly, made, sort, search, effectiveLimit}
}

const DEFAULT_NAME = /^(untitled|board \d+|art \d+)?$/i
// Slugs the backend makes when nothing better was given: untitled-12812,
// board-1-14381, art-1000250471.
const DEFAULT_SLUG = /^(untitled|board-\d+|art)-\d+$/i

/** A sloppy title on a default slug: "Untitled", "Board 2", or a name with
 *  under two letters ("6", "..", "x") on untitled-12812. A real title on a
 *  default slug ("Lugar nevado" on untitled-14716, renamed later) is fine,
 *  and so is a short name the slug backs up. */
function isLowEffort(item: {name?: string, id_string?: string}): boolean {
    const name = (item.name || '').trim()
    const sloppyName = DEFAULT_NAME.test(name) || (name.match(/\p{L}/gu)?.length || 0) < 2
    return sloppyName && DEFAULT_SLUG.test(item.id_string || '')
}

// A photo or a downloaded picture run through the converter and published
// as is, told by its file name: "Images (82)", "Download (57)", "IMG_2041",
// "Screenshot 2026 12 08", a long hex hash, "... Pinterest". Home's What's
// new is for pixel art people drew; these keep their own pages. Size is no
// sign: hand-drawn scenes and sprite sheets run past 128px too.
const FILE_NAME = /^(images?|download|img|dsc|pxl|photo|unnamed|maxresdefault)([\s_-]*(\(\d+\)|\d+))*$|^(screenshot|whatsapp)\b|^[0-9a-f]{16,}$|pinterest/i

// A photo can carry an ordinary name ("Ian"), so its colors decide too:
// the converter caps a picture at 64, and pieces at that cap are converted
// pictures, not drawings. color_count comes from the list API; an older
// API without it leaves this to the name alone.
const PHOTO_COLORS = 64

function looksLikePhoto(item: {name?: string, color_count?: number | null}): boolean {
    return FILE_NAME.test((item.name || '').trim()) || (item.color_count ?? 0) >= PHOTO_COLORS
}

/** Pick `limit` pieces, newest first within each tier: named pieces, then
 *  low-effort ones, at most `cap` per creator. When that leaves the page
 *  short, the cap rises a step at a time rather than the page coming up
 *  short -- a visitor who set eight columns wants whole rows -- so the fill
 *  is still spread across creators. With a set column count (`row`), the
 *  result is cut to whole rows. */
function thinByCreator(res: ResponseSharedPage, limit: number, cap: number, row = 0): ResponseSharedPage {
    if (!res?.results) return res
    const perUser = new Map<string, number>()
    const out: typeof res.results = []
    const picked = new Set<number>()
    const take = (list: typeof res.results, max: number) => {
        for (const item of list) {
            if (out.length >= limit) return
            if (picked.has(item.id)) continue
            const who = (item as any).creator?.username || `#${item.id}`
            const n = perUser.get(who) || 0
            if (n >= max) continue
            perUser.set(who, n + 1)
            picked.add(item.id)
            out.push(item)
        }
    }
    const art = res.results.filter(i => !looksLikePhoto(i as any))
    const named = art.filter(i => !isLowEffort(i))
    const lowEffort = art.filter(i => isLowEffort(i))
    take(named, cap)
    // A slow week: fill up with the low-effort ones, newest first.
    take(lowEffort, cap)
    // Still short: one more per creator each round, named pieces first. These
    // go last, after the low-effort ones -- variety first, then fill.
    for (let max = cap + 1; out.length < limit && picked.size < art.length; max++) {
        take(named, max)
        take(lowEffort, max)
    }
    const whole = row > 0 && out.length >= row ? out.length - (out.length % row) : out.length
    return {...res, results: out.slice(0, whole)}
}
