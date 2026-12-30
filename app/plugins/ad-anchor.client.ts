/* AdSense's anchor ad is a fixed bar at the top or the bottom of the screen,
   above everything else on the page. The bar is never touched.

   Bottom: it lies over the page, which keeps its full height. How much it
   covers goes in --ad-bottom (with .ad-bottom on <html>) and useAdBottom(),
   for the dialogs and the editor's own windows and dock to keep clear of it.

   Top: the bar covered the editor's toolbar and dialogs. How far down it
   reaches (with its collapse tab, which hangs below the frame) goes in
   --ad-top, with .ad-top on <html>, and main.css starts everything under it.

   AdSense hangs the bar on <html> itself, beside <body>, or in <body>: only
   the direct children of those two are watched. */
const BAR = 'html > ins.adsbygoogle, body > ins.adsbygoogle'

export default defineNuxtPlugin(() => {
    const root = document.documentElement
    const bars = new Set<HTMLElement>()
    const ro = new ResizeObserver(() => update())
    const adBottom = useAdBottom()
    let topShown = 0
    let timers: ReturnType<typeof setTimeout>[] = []

    // The frame and everything drawn in it, as far as it is on screen.
    function reach(bar: HTMLElement) {
        let top = Infinity
        let bottom = -Infinity
        for (const el of [bar, ...bar.querySelectorAll<HTMLElement>('*')]) {
            const r = el.getBoundingClientRect()
            if (r.width < 1 || r.height < 1 || getComputedStyle(el).visibility === 'hidden') continue
            top = Math.min(top, r.top)
            bottom = Math.max(bottom, r.bottom)
        }
        return {top, bottom}
    }

    function measure() {
        let above = 0
        let below = 0
        for (const bar of bars) {
            if (!bar.isConnected || getComputedStyle(bar).display === 'none') continue
            const {top, bottom} = reach(bar)
            if (bottom <= 0 || top >= innerHeight) continue
            // A collapsed top bar still shows its tab, over the page's corner.
            if ((top + bottom) / 2 < innerHeight / 2) above = Math.max(above, Math.ceil(bottom))
            // The frame, not the collapse tab over its middle.
            else if (bar.getAttribute('data-anchor-status') === 'displayed') {
                below = Math.max(below, Math.ceil(innerHeight - Math.max(top, bar.getBoundingClientRect().top)))
            }
        }
        adBottom.value = below
        if (below > 0) root.style.setProperty('--ad-bottom', `${below}px`)
        else root.style.removeProperty('--ad-bottom')
        root.classList.toggle('ad-bottom', below > 0)
        if (above > 0) root.style.setProperty('--ad-top', `${above}px`)
        else root.style.removeProperty('--ad-top')
        root.classList.toggle('ad-top', above > 0)
        // The bar pushes the page down as it arrives, and the browser scrolls
        // by the same amount to hold its place, which leaves the header and
        // the toolbar under the bar. Someone still at the top stays there.
        if (above > topShown && scrollY > 0 && scrollY <= above + 1) scrollTo(0, 0)
        topShown = above
    }

    // Now, and again once its slide-in or collapse has finished.
    function update() {
        measure()
        timers.forEach(clearTimeout)
        timers = [400, 1200].map(ms => setTimeout(measure, ms))
    }

    const mo = new MutationObserver(muts => {
        for (const m of muts) {
            const bar = (m.target as Element).closest(BAR) as HTMLElement | null
            if (bar?.hasAttribute('data-anchor-status') && !bars.has(bar)) {
                bars.add(bar)
                ro.observe(bar)
            }
        }
        if (bars.size) update()
    })

    const watched = new WeakSet<Element>()
    function track(el: Element) {
        if (watched.has(el) || !el.matches(BAR)) return
        watched.add(el)
        mo.observe(el, {attributes: true, childList: true, subtree: true, attributeFilter: ['data-anchor-status', 'style', 'class']})
        if (el.hasAttribute('data-anchor-status')) {
            bars.add(el as HTMLElement)
            ro.observe(el)
        }
        if (bars.size) update()
    }

    const added = new MutationObserver(muts => {
        let gone = false
        for (const m of muts) {
            m.addedNodes.forEach(n => { if (n instanceof Element) track(n) })
            m.removedNodes.forEach(n => { if (bars.delete(n as HTMLElement)) gone = true })
        }
        if (gone) update()
    })
    added.observe(root, {childList: true})
    added.observe(document.body, {childList: true})
    document.querySelectorAll(BAR).forEach(track)
    addEventListener('resize', () => { if (bars.size) update() })
})
