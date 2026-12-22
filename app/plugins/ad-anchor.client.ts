/* AdSense's anchor ad is a fixed bar at the bottom of the screen. On the
   readme screens the page is pinned to the viewport (100vh) with its own
   scrolling panes, so the bar sat over the last rows of the grid, the readme
   and the app footer, out of reach. While a bar shows, its height goes in
   --ad-anchor-h on <html>, and main.css ends the page above it. Watching
   only <body>'s direct children: that is where AdSense puts the bar. */
export default defineNuxtPlugin(() => {
    const root = document.documentElement
    const watched = new WeakSet<Element>()
    let current: HTMLElement | null = null
    const ro = new ResizeObserver(() => update())

    function update() {
        const el = current
        const shown = !!el && el.getAttribute('data-anchor-status') === 'displayed'
            && getComputedStyle(el).display !== 'none'
        const h = shown ? Math.round(el!.getBoundingClientRect().height) : 0
        if (h > 0) root.style.setProperty('--ad-anchor-h', `${h}px`)
        else root.style.removeProperty('--ad-anchor-h')
    }

    function track(el: Element) {
        if (watched.has(el) || !el.matches('ins.adsbygoogle')) return
        watched.add(el)
        new MutationObserver(() => {
            if (el.hasAttribute('data-anchor-status')) {
                current = el as HTMLElement
                ro.observe(el)
            }
            update()
        }).observe(el, {attributes: true, attributeFilter: ['data-anchor-status', 'style']})
    }

    new MutationObserver(muts => {
        for (const m of muts) m.addedNodes.forEach(n => { if (n instanceof Element) track(n) })
    }).observe(document.body, {childList: true})
    document.querySelectorAll('body > ins.adsbygoogle').forEach(track)
})
