import useStatefulCookie from '~/composables/useStatefulCookie'

export const RESULTS_COLS = [4, 6, 8, 10, 12] as const

export const RESULTS_ROWS = 4
// The most rows one page asks for (12 columns × 12 rows = 144 pieces).
const MAX_ROWS = 12
// Height over width of the grid's screen area when the browser has not
// measured it yet: a typical laptop window beside the sidebar.
const DEFAULT_RATIO = 0.75

export type ResultsCols = typeof RESULTS_COLS[number] | 'auto'

export const useResultsCols = () => {
    const cookie = useStatefulCookie('results_cols')
    // The screen's shape, measured in the browser (see app.vue) and kept in a
    // cookie so the server render asks the API for the same page size.
    const ratioCookie = useStatefulCookie('results_ratio')

    const current = computed<ResultsCols>(() => {
        const n = Number(cookie.value)
        return (RESULTS_COLS as readonly number[]).includes(n) ? (n as ResultsCols) : 'auto'
    })

    const ratio = computed(() => {
        const r = Number(ratioCookie.value)
        return Number.isFinite(r) && r > 0.2 && r < 4 ? r : DEFAULT_RATIO
    })

    // Square cells, so a screen holds about cols × (height / width) rows.
    // One more row than that, so the page reaches past the fold instead of
    // stopping short of it with empty space under the last row.
    const rowsToFill = (cols: number, min: number) =>
        Math.min(MAX_ROWS, Math.max(min, Math.ceil(cols * ratio.value) + 1))

    return {
        current,
        options: RESULTS_COLS,

        style: computed(() => (current.value === 'auto' ? '' : `--results-cols: ${current.value}`)),

        // A page of whole rows that fills the screen: with many columns the
        // cells are small, and a fixed four rows left the bottom half empty.
        pageSize: (fallback: number, rows = RESULTS_ROWS) =>
            current.value === 'auto' ? fallback : (current.value as number) * rowsToFill(current.value as number, rows),

        rowSize: (fallback: number, reserve = 0) =>
            current.value === 'auto' ? fallback : Math.max(1, (current.value as number) - reserve),

        setResultsCols(v: ResultsCols) {
            cookie.value = v === 'auto' ? null : String(v)
        },

        /** Store the grid area's height/width (rounded, so small resizes do not
         *  change the page size). Called from the browser only. */
        measure(width: number, height: number) {
            if (!width || !height) return
            const r = Math.round((height / width) * 20) / 20
            if (String(r) !== String(ratioCookie.value)) ratioCookie.value = String(r)
        },
    }
}
