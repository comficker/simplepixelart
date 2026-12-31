import type {InjectionKey, Ref} from 'vue'

/* K3 "pixel windows": the editor's panels float on a desk (the canvas area)
   and can be dragged by their title bar and folded to a small chip. Ported
   from the mobile app's K3 editor (editor_screen.dart: _Place, _lift, _drag,
   _fold):
   - each window has a pin (top-left on the desk) and a z; the one touched
     last sits on top. Windows may overlap.
   - dragging keeps at least 64px of the window and its whole title band on
     the desk.
   - folding/opening keeps the top-left corner, then pushes the whole window
     inside the desk, with a 140ms scale-and-fade from the top-left.
   - a window resizes from the grip in its bottom-right corner (the web has
     room for it; the app has no window resize yet).
   - a dragged window snaps (within SNAP px) to the desk's margins and
     centre and to the other windows' edges and centres, lined up or side by
     side; the lines it snapped to show while dragging (guides).
   - the layout is remembered per browser (localStorage), one for wide and
     one for narrow screens; resetLayout() forgets it and puts every window
     back on the default layout (editor settings menu).
   Web addition: the desk resizes far more than a tablet screen (window size,
   the docs rail), so a window the visitor hasn't dragged yet follows the
   default layout on every resize; once dragged, it keeps its pin. */

export interface K3Place {
  x: number
  y: number
  z: number
  folded: boolean
  placed: boolean
  moved: boolean // dragged by the visitor: no longer follows the default layout
  foldSet: boolean // folded/opened by the visitor: the default no longer decides
  w: number | null // set width (layout default or the visitor's); null = its own
  h: number | null
  sized: boolean // resized by the visitor: the default width no longer applies
}

export interface K3Default {
  x: number
  y: number
  folded?: boolean
  w?: number // a default size (until the visitor resizes the window)
  h?: number
}

export type K3Layout = (
  desk: { w: number, h: number },
  sizes: Record<string, { w: number, h: number }>,
) => Record<string, K3Default>

/* Resize stops for a window: width and height move in steps of x / y px from
   where the drag started (one tool cell, one swatch, one layer row), so the
   content inside always lands on a whole cell. `square` keeps the body
   square (the preview). Asked at the start of each resize, so it can measure. */
export interface K3Snap {
  x: number
  y: number
  square?: boolean
  minW?: number // the window's own smallest useful width (default MIN_W)
  autoH?: boolean // height follows the content (it wraps to the width)
}

export type K3SnapFor = (id: string, el: HTMLElement) => K3Snap | null | undefined

export interface K3Guide {
  axis: 'x' | 'y'
  at: number // desk px
}

export interface K3Desk {
  places: Record<string, K3Place>
  guides: Ref<K3Guide[]>
  register: (id: string, el: HTMLElement) => void
  unregister: (id: string) => void
  lift: (id: string) => void
  startDrag: (id: string, e: PointerEvent, onTap?: () => void) => void
  startResize: (id: string, e: PointerEvent) => void
  toggleFold: (id: string) => void
  resetLayout: () => void
  reflow: () => void // lay the unmoved windows out again
}

export const K3_DESK: InjectionKey<K3Desk> = Symbol('k3-desk')

const KEEP = 64 // px of a window that must stay on the desk while dragging
const BAND = 24 // its title band, kept whole
const TAP = 4 // px of travel below which a press on a chip is a tap
const MIN_W = 160 // the K3 widget minimum (k3-design-system.md)
const MIN_H = 76
const SNAP = 8 // px within which a dragged edge snaps to a line
const GAP = 8 // the desk margin, and the gap between windows set side by side
const STORE_KEY = 'k3_windows'
const SAVED_FIELDS = ['x', 'y', 'folded', 'moved', 'foldSet', 'w', 'h', 'sized'] as const

export function provideK3Desk(desk: Ref<HTMLElement | null>, layout: K3Layout, snapFor?: K3SnapFor): K3Desk {
  const places = reactive<Record<string, K3Place>>({})
  const els = new Map<string, HTMLElement>()
  const guides = ref<K3Guide[]>([])
  let top = 1
  let queued = false
  let resizing = false

  // Remembered layout: one per screen class, so a phone and a desktop
  // don't fight over the same pins.
  const storeKey = () => `${STORE_KEY}_${typeof window !== 'undefined' && window.innerWidth >= 840 ? 'wide' : 'narrow'}`
  function loadSaved(): Record<string, Partial<K3Place>> {
    try {
      const v = JSON.parse(localStorage.getItem(storeKey()) || '{}')
      return v && typeof v === 'object' ? v : {}
    } catch { return {} }
  }
  const saved = typeof window !== 'undefined' ? loadSaved() : {}
  // Stacking order is kept for every window, touched or not, so the one the
  // visitor last brought forward is still on top after a reload.
  // Renumbered 1..n on load so the numbers don't creep up visit after visit.
  const rawZ = (saved as any)._z && typeof (saved as any)._z === 'object' ? (saved as any)._z : {}
  delete (saved as any)._z
  // The heights the layout was arranged around (see settle).
  const roomH = new Map<string, number>(Object.entries((saved as any)._h ?? {}).filter((e): e is [string, number] => Number.isFinite(e[1])))
  delete (saved as any)._h
  const savedZ: Record<string, number> = {}
  for (const [id] of Object.entries(rawZ).filter(([, z]) => Number.isFinite(z)).sort((a: any, b: any) => a[1] - b[1])) savedZ[id] = top++
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  function persist() {
    if (typeof window === 'undefined') return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      const out: Record<string, Partial<K3Place>> = {}
      for (const [id, p] of Object.entries(places)) {
        if (!p.placed || !(p.moved || p.sized || p.foldSet)) continue
        const e: Record<string, unknown> = {}
        for (const f of SAVED_FIELDS) e[f] = p[f]
        out[id] = e as Partial<K3Place>
      }
      const zs: Record<string, number> = {}
      for (const [id, p] of Object.entries(places)) zs[id] = p.z
      ;(out as any)._z = zs
      ;(out as any)._h = Object.fromEntries(roomH)
      try { localStorage.setItem(storeKey(), JSON.stringify(out)) } catch { /* private mode */ }
    }, 300)
  }

  const deskSize = () => ({w: desk.value?.clientWidth || 0, h: desk.value?.clientHeight || 0})
  const sizeOf = (id: string) => ({w: els.get(id)?.offsetWidth || 0, h: els.get(id)?.offsetHeight || 0})

  // Placement waits a task so every window has registered and has a size.
  // A task, not a frame: a page opened in a background tab gets no frames
  // and its windows would stay hidden until it is shown. Windows coming or
  // going (the art-brush window follows the stamp tool) reflow the ones the
  // visitor hasn't moved, so they make room / close the gap.
  function schedule() {
    if (queued || typeof window === 'undefined') return
    queued = true
    setTimeout(() => {
      queued = false
      placeNew(true)
      settle()
    }, 0)
  }

  // Unmoved windows follow the default pin; windows the visitor hasn't
  // folded or opened follow the default fold too. A fold that changes a
  // window's size takes a second pass so the others stack on its new size.
  function placeNew(reflow = false, again = true) {
    const d = deskSize()
    const todo = [...els.keys()].filter(id => !places[id]?.placed || (reflow && !places[id].moved))
    // A desk with no size yet (hidden, not laid out) waits for the
    // ResizeObserver below rather than polling.
    if (!todo.length || !d.w || !d.h) return
    const sizes: Record<string, { w: number, h: number }> = {}
    for (const id of els.keys()) sizes[id] = sizeOf(id)
    const res = layout(d, sizes)
    let refold = false
    for (const id of todo) {
      const r = res[id] || {x: 8, y: 8}
      const p = places[id]
      if (!p.foldSet && p.folded !== !!r.folded) {
        p.folded = !!r.folded
        refold = true
      }
      if (!p.sized && r.w != null && p.w !== Math.round(r.w)) {
        p.w = Math.round(r.w)
        refold = true // its height may follow the width: lay out again
      }
      if (!p.sized && r.h != null && p.h !== Math.round(r.h)) {
        p.h = Math.round(r.h)
        refold = true
      }
      p.x = Math.round(r.x)
      p.y = Math.round(r.y)
      p.placed = true
      clampTight(id)
    }
    if (refold && again) nextTick(() => placeNew(true, false))
  }

  // While dragging: keep KEEP px across and the whole title band.
  function clampLoose(id: string) {
    const p = places[id]
    const d = deskSize()
    const s = sizeOf(id)
    p.x = Math.round(Math.min(Math.max(p.x, KEEP - s.w), d.w - KEEP))
    p.y = Math.round(Math.min(Math.max(p.y, 0), Math.max(0, d.h - BAND)))
  }

  // After a fold/open: the whole window inside the desk.
  function clampTight(id: string) {
    const p = places[id]
    const d = deskSize()
    const s = sizeOf(id)
    p.x = Math.round(Math.max(0, Math.min(p.x, d.w - s.w)))
    p.y = Math.round(Math.max(0, Math.min(p.y, d.h - s.h)))
  }

  /* A window that grows (Tools, with more options for the tool in hand) would
     cover the one the visitor set right below it: that one steps down, and
     back up when there is room again. Only windows that started below the old
     bottom edge move: an overlap the visitor made is left alone. */
  const pushed = new Map<string, { by: string, home: number, at: number }>()
  function makeRoom(id: string, wasBottom: number, depth = 0) {
    const a = places[id]
    const s = sizeOf(id)
    const bottom = a.y + s.h
    if (depth > 8) return
    for (const q of els.keys()) {
      const p = places[q]
      const o = sizeOf(q)
      if (q === id || !p?.placed || !p.moved || !o.h || p.x >= a.x + s.w || p.x + o.w <= a.x) continue
      const held = pushed.get(q)
      const mine = held?.by === id && held.at === p.y
      if (!mine && (p.y < wasBottom || p.y >= bottom)) continue
      const home = mine ? held!.home : p.y
      // As far as the desk goes; never up past where it was.
      const y = home >= bottom ? home : Math.max(home, Math.min(bottom + GAP, deskSize().h - o.h))
      if (y === home) pushed.delete(q)
      else pushed.set(q, {by: id, home, at: y})
      if (y === p.y) continue
      const was = p.y + o.h
      p.y = y
      makeRoom(q, was, depth + 1)
    }
  }
  function settle() {
    let changed = false
    for (const id of els.keys()) {
      const p = places[id]
      const h = sizeOf(id).h
      if (!p?.placed || p.folded || !h || roomH.get(id) === h) continue
      // A layout saved before heights were: what starts in the lower half of
      // a window was set below it when it was shorter.
      const was = roomH.get(id) ?? h / 2
      roomH.set(id, h)
      changed = true
      if (!resizing) makeRoom(id, p.y + was)
    }
    if (changed && Object.values(places).some(p => p.moved)) persist()
  }

  // A window whose content grew (the timeline, at its first added frame) kept
  // its pin and ran off the desk's bottom. Unmoved windows are laid out again,
  // as on a desk resize; folding and the visitor's own resizing are not this.
  const seen = new Map<string, { h: number, folded: boolean }>()
  const winRo = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    let grew = false
    for (const [id, el] of els) {
      const p = places[id]
      if (!p) continue
      const was = seen.get(id)
      const now = {h: el.offsetHeight, folded: p.folded}
      seen.set(id, now)
      if (was?.h && now.h && was.h !== now.h && !was.folded && !now.folded && p.placed && !p.moved) grew = true
    }
    if (grew && !resizing) schedule()
    settle()
  })
  onBeforeUnmount(() => winRo?.disconnect())

  function register(id: string, el: HTMLElement) {
    els.set(id, el)
    winRo?.observe(el)
    if (!places[id]) {
      const z0 = Number.isFinite(savedZ[id]) ? savedZ[id] : top++
      places[id] = {x: 0, y: 0, z: z0, folded: false, placed: false, moved: false, foldSet: false, w: null, h: null, sized: false}
      // A remembered window comes back where the visitor left it (the
      // default layout still decides whatever they never touched).
      const s = saved[id]
      if (s) {
        const p = places[id]
        for (const f of SAVED_FIELDS) if (s[f] !== undefined) (p as any)[f] = s[f]
        if (p.moved) p.placed = true
      }
    }
    schedule()
  }

  function unregister(id: string) {
    const el = els.get(id)
    if (el) winRo?.unobserve(el)
    seen.delete(id)
    els.delete(id)
    schedule()
  }

  function lift(id: string) {
    const p = places[id]
    if (p && p.z !== top - 1) {
      p.z = top++
      persist()
    }
  }

  // Only a real change reaches the guides: every desk that draws them
  // re-renders when the ref changes, and a fresh array on every pointer move
  // re-rendered the whole editor once per event while a window was dragged.
  function setGuides(g: K3Guide[]) {
    const cur = guides.value
    if (g.length === cur.length && g.every((v, i) => v.axis === cur[i]!.axis && v.at === cur[i]!.at)) return
    guides.value = g
  }

  // The pointer stays with the handle that took it until it is let go, so a
  // drag that passes over an iframe, the canvas or another window keeps
  // going instead of dropping. Moves are applied once a frame.
  function follow(e: PointerEvent, move: (ev: PointerEvent) => void, end: () => void) {
    const el = e.currentTarget as HTMLElement | null
    const pid = e.pointerId
    try { el?.setPointerCapture(pid) } catch { /* pointer already gone */ }
    let last: PointerEvent | null = null
    let raf = 0
    const flush = () => {
      raf = 0
      if (last) { const ev = last; last = null; move(ev) }
    }
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return
      last = ev
      if (!raf) raf = requestAnimationFrame(flush)
    }
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      if (raf) cancelAnimationFrame(raf)
      // The last position counts, even when it came in after the last frame.
      if (last && ev.type === 'pointerup') move(last)
      last = null
      try { el?.releasePointerCapture(pid) } catch { /* already released */ }
      end()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  function startDrag(id: string, e: PointerEvent, onTap?: () => void) {
    const p = places[id]
    if (!p || e.button > 0) return
    const target = e.target as HTMLElement
    // Controls in a title band keep their own click.
    if (!onTap && target.closest('button, a, input, select, textarea, .dropdown')) return
    e.preventDefault()
    lift(id)
    const sx = e.clientX
    const sy = e.clientY
    const ox = p.x
    const oy = p.y
    // Sizes are read once: reading them on every move, right after writing
    // the pin, forced a layout per pointer event.
    const d = deskSize()
    const s = sizeOf(id)
    // Lines to snap to, from the desk margins and centre and every other
    // open window: for each axis, where this window's left (top) edge may
    // sit (at) and the line drawn when it snaps there. The window's near
    // edge, far edge and centre are all tried against each line: edges
    // lined up, centres lined up, or set side by side a gap apart.
    const xs: { at: number, line: number }[] = [
      {at: GAP, line: GAP},
      {at: d.w - GAP - s.w, line: d.w - GAP},
      {at: (d.w - s.w) / 2, line: d.w / 2},
    ]
    const ys: { at: number, line: number }[] = [
      {at: GAP, line: GAP},
      {at: d.h - GAP - s.h, line: d.h - GAP},
      {at: (d.h - s.h) / 2, line: d.h / 2},
    ]
    for (const [oid, q] of Object.entries(places)) {
      if (oid === id || !q.placed || !els.has(oid)) continue
      const o = sizeOf(oid)
      if (!o.w || !o.h) continue
      xs.push(
        {at: q.x, line: q.x}, // left edges lined up
        {at: q.x + o.w - s.w, line: q.x + o.w}, // right edges lined up
        {at: q.x + (o.w - s.w) / 2, line: q.x + o.w / 2}, // centres lined up
        {at: q.x + o.w + GAP, line: q.x + o.w + GAP}, // to its right
        {at: q.x - GAP - s.w, line: q.x - GAP}, // to its left
      )
      ys.push(
        {at: q.y, line: q.y},
        {at: q.y + o.h - s.h, line: q.y + o.h},
        {at: q.y + (o.h - s.h) / 2, line: q.y + o.h / 2},
        {at: q.y + o.h + GAP, line: q.y + o.h + GAP},
        {at: q.y - GAP - s.h, line: q.y - GAP},
      )
    }
    const snap = (v: number, opts: { at: number, line: number }[]) => {
      let best: { at: number, line: number } | null = null
      for (const o of opts) if (Math.abs(o.at - v) <= SNAP && (!best || Math.abs(o.at - v) < Math.abs(best.at - v))) best = o
      return best
    }
    const minX = KEEP - s.w
    const maxX = d.w - KEEP
    const maxY = Math.max(0, d.h - BAND)
    let moved = false
    follow(e, (ev) => {
      const dx = ev.clientX - sx
      const dy = ev.clientY - sy
      if (!moved && Math.hypot(dx, dy) < TAP) return
      moved = true
      p.moved = true
      let nx = ox + dx
      let ny = oy + dy
      const g: K3Guide[] = []
      // Alt drags freely, no snapping. A line the clamp would pull the
      // window off is not drawn.
      if (!ev.altKey) {
        const bx = snap(nx, xs)
        const by = snap(ny, ys)
        if (bx && bx.at >= minX && bx.at <= maxX) { nx = bx.at; g.push({axis: 'x', at: Math.round(bx.line)}) }
        if (by && by.at >= 0 && by.at <= maxY) { ny = by.at; g.push({axis: 'y', at: Math.round(by.line)}) }
      }
      setGuides(g)
      p.x = Math.round(Math.min(Math.max(nx, minX), maxX))
      p.y = Math.round(Math.min(Math.max(ny, 0), maxY))
    }, () => {
      setGuides([])
      if (moved) persist()
      if (!moved && onTap) onTap()
    })
  }

  // Drag the corner grip: width and height follow the pointer in the
  // window's steps, never below a usable minimum and never past the desk's
  // right or bottom edge.
  function startResize(id: string, e: PointerEvent) {
    const p = places[id]
    const el = els.get(id)
    if (!p || !el || e.button > 0) return
    e.preventDefault()
    e.stopPropagation()
    lift(id)
    p.sized = true
    resizing = true
    const sx = e.clientX
    const sy = e.clientY
    const ow = el.offsetWidth
    const oh = el.offsetHeight
    const snap = snapFor?.(id, el) || {x: 1, y: 1}
    const sxs = Math.max(1, snap.x)
    const sys = Math.max(1, snap.y)
    // Whole steps from the start size, kept inside [lo, hi].
    const fit = (o: number, delta: number, step: number, lo: number, hi: number) => {
      let n = Math.round(delta / step)
      while (o + n * step < lo) n++
      while (n > 0 && o + n * step > hi) n--
      return o + n * step
    }
    const d = deskSize()
    follow(e, (ev) => {
      p.w = Math.round(fit(ow, ev.clientX - sx, sxs, snap.minW ?? MIN_W, d.w - p.x))
      p.h = snap.autoH
        ? null
        : snap.square
        ? Math.round(p.w + (oh - ow))
        : Math.round(fit(oh, ev.clientY - sy, sys, MIN_H, d.h - p.y))
    }, () => {
      // After the last size has been observed.
      setTimeout(() => { resizing = false }, 100)
      persist()
    })
  }

  // Forget every drag, resize and fold: back to the default layout.
  function resetLayout() {
    for (const id of els.keys()) {
      Object.assign(places[id], {moved: false, sized: false, foldSet: false, w: null, h: null})
    }
    try { localStorage.removeItem(storeKey()) } catch { /* private mode */ }
    nextTick(() => placeNew(true))
  }

  function toggleFold(id: string) {
    const p = places[id]
    if (!p) return
    p.folded = !p.folded
    p.foldSet = true
    lift(id)
    persist()
    nextTick(() => {
      clampTight(id)
      els.get(id)?.animate?.(
        [{transform: 'scale(0.85)', opacity: 0}, {transform: 'scale(1)', opacity: 1}],
        {duration: 140, easing: 'ease-out'},
      )
    })
  }

  // The desk shrinking (window resize, docs rail dragged wider) never strands
  // a window off its edge. Watched, not read once on mount: the tilemap and
  // tileset editors render their desk only once they have loaded, and a desk
  // that arrived after mount was never observed -- windows that registered
  // before it had a size stayed hidden for good.
  let ro: ResizeObserver | null = null
  watch(desk, (el) => {
    ro?.disconnect()
    ro = null
    if (!el || typeof ResizeObserver === 'undefined') return
    ro = new ResizeObserver(() => {
      placeNew(true)
      for (const id of els.keys()) if (places[id]?.moved) clampLoose(id)
    })
    ro.observe(el)
  }, {immediate: true, flush: 'post'})
  onBeforeUnmount(() => ro?.disconnect())

  const api: K3Desk = {places, guides, register, unregister, lift, startDrag, startResize, toggleFold, resetLayout, reflow: schedule}
  provide(K3_DESK, api)
  return api
}
