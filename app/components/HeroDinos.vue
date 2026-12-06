<script setup lang="ts">
import useStatefulCookie from '~/composables/useStatefulCookie'

/* Four dinosaurs wandering along the bottom of a page hero. They walk,
   sneak and stop on their own, and duck under the hero's buttons when they
   pass beneath them. A touch (or hover) makes one stand idle for a moment,
   a double click sends it away for a day, and a switch hides them all.
   Sprites: "Dino Characters" by Arks (@ArksDigital), CC BY 4.0, one 24x24
   strip per dino in /images/dinos/. Client-only, no requests beyond the
   four small sheets. */

const FRAME = 24
const SCALE = 2
const FPS = 10
const SIZE = FRAME * SCALE

// Frame ranges in each strip.
const ANIM = {
  idle: [0, 4],
  move: [4, 10],
  crouch: [17, 18],
  sneak: [18, 24],
} as const
type Anim = keyof typeof ANIM
type State = 'idle' | 'move' | 'sneak'
// Blank rows under the feet in each 24px frame: the lane sits this much
// below the hero's edge so they walk on it.
const FEET_GAP = 3 * SCALE

interface Dino {
  name: string
  x: number
  dir: 1 | -1
  state: State
  frame: number
  until: number // when the current state ends (ms)
  held: boolean // touched: idle until let go
  shown: Anim // what is drawn: the state, or ducked under the buttons
}

const NAMES = ['doux', 'mort', 'tard', 'vita']
const SPEED: Record<State, number> = {idle: 0, move: 34, sneak: 16} // px/s

const lane = ref<HTMLElement | null>(null)
let buttons: HTMLElement | null = null
const dinos = ref<Dino[]>([])

function rand(a: number, b: number) {
  return a + Math.random() * (b - a)
}

function pick(d: Dino, now: number) {
  const r = Math.random()
  d.state = r < 0.55 ? 'move' : r < 0.75 ? 'sneak' : 'idle'
  d.frame = 0
  d.until = now + (d.state === 'idle' ? rand(1500, 3500) : rand(2500, 6000))
  if (d.state !== 'idle' && Math.random() < 0.3) d.dir = (d.dir * -1) as 1 | -1
}

function style(d: Dino) {
  const i = ANIM[d.shown][0] + d.frame
  return {
    transform: `translateX(${Math.round(d.x)}px) scaleX(${d.dir})`,
    backgroundImage: `url(/images/dinos/${d.name}.png)`,
    backgroundPosition: `${-i * SIZE}px 0`,
  }
}

function hold(d: Dino, on: boolean) {
  d.held = on
  d.frame = 0
  if (!on) d.until = performance.now() + rand(800, 1600)
}

// A tap holds it for a moment; there is no "leave" on a touch screen.
function tap(d: Dino) {
  hold(d, true)
  setTimeout(() => hold(d, false), 2000)
}

let raf = 0
let last = 0
let tick = 0
// Lane width and the buttons' span, measured on start and on resize. Read
// every frame they forced a layout 60 times a second on the home page,
// which Lighthouse flagged as forced reflow and blocking time.
let laneW = 0
let span: [number, number] | null = null

// The buttons' span across the lane, when they come down low enough to
// meet a standing dino; null when they are clear of it.
function measure() {
  const l = lane.value?.getBoundingClientRect()
  const b = buttons?.getBoundingClientRect()
  laneW = l?.width || 0
  span = !l || !b || b.bottom <= l.bottom - SIZE + FEET_GAP ? null : [b.left - l.left, b.right - l.left]
}

// The sprites step at FPS, so the state (and Vue's render) only changes
// that often; the frames in between do nothing.
function loop(now: number) {
  raf = requestAnimationFrame(loop)
  tick += Math.min(0.1, (now - last) / 1000)
  last = now
  // Not laid out yet (width 0): stepping now would pin them all to the edge.
  if (tick < 1 / FPS || !laneW) return
  const dt = tick
  tick = 0
  for (const d of dinos.value) {
    const st: State = d.held ? 'idle' : d.state
    const under = !!span && d.x + SIZE > span[0] && d.x < span[1]
    const shown: Anim = under ? (st === 'idle' ? 'crouch' : 'sneak') : st
    if (shown !== d.shown) { d.shown = shown; d.frame = 0 }
    const [a, b] = ANIM[shown]
    d.frame = (d.frame + 1) % (b - a)
    if (d.held) continue
    d.x += SPEED[shown === 'sneak' ? 'sneak' : st] * dt * d.dir
    if (d.x < 0) { d.x = 0; d.dir = 1 }
    if (d.x > laneW - SIZE) { d.x = Math.max(0, laneW - SIZE); d.dir = -1 }
    if (now > d.until) pick(d, now)
  }
}

function run() {
  if (raf || !dinos.value.length) return
  last = performance.now()
  raf = requestAnimationFrame(loop)
}

function pause() {
  cancelAnimationFrame(raf)
  raf = 0
}

// The visitor can send them away; the choice sticks (cookie, so the
// server renders the right state and they never flash in).
const off = useStatefulCookie('hero_dinos_off')

// A double click sends one dino away for a day (per browser).
const GONE_KEY = 'hero_dinos_gone'
const DAY = 24 * 60 * 60 * 1000

function goneMap(): Record<string, number> {
  try {
    const m = JSON.parse(localStorage.getItem(GONE_KEY) || '{}')
    return m && typeof m === 'object' ? m : {}
  } catch { return {} }
}

function dismiss(d: Dino) {
  const m = goneMap()
  m[d.name] = Date.now() + DAY
  try { localStorage.setItem(GONE_KEY, JSON.stringify(m)) } catch { /* private mode: gone until reload */ }
  dinos.value = dinos.value.filter(x => x !== d)
}

function start() {
  buttons = lane.value?.parentElement?.querySelector('.page-hero-cta') || null
  measure()
  const w = laneW || 600
  const now = performance.now()
  const gone = goneMap()
  dinos.value = NAMES.filter(name => !(gone[name] > Date.now())).map((name, i) => {
    const d: Dino = {name, x: ((i + 0.5) / NAMES.length) * (w - SIZE), dir: i % 2 ? -1 : 1, state: 'idle', frame: 0, until: 0, held: false, shown: 'idle'}
    pick(d, now)
    return d
  })
  // Reduced motion: they stand still, nothing animates.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const d of dinos.value) d.state = 'idle'
    return
  }
  if (onScreen) run()
}

function stop() {
  pause()
  dinos.value = []
}

function toggle() {
  off.value = off.value ? null : '1'
  if (off.value) stop()
  else nextTick(start)
}

// Off screen they stop; on screen again they go on.
let onScreen = true
let io: IntersectionObserver | null = null
let ro: ResizeObserver | null = null

onMounted(() => {
  ro = new ResizeObserver(measure)
  ro.observe(lane.value!)
  io = new IntersectionObserver(([e]) => {
    onScreen = !!e?.isIntersecting
    if (onScreen) run()
    else pause()
  })
  io.observe(lane.value!)
  if (off.value) return
  // After the page has loaded and gone idle: they are decoration, and
  // starting them with the page added to its blocking time.
  const idle = (window as any).requestIdleCallback as ((cb: () => void, o?: object) => number) | undefined
  idle ? idle(start, {timeout: 3000}) : setTimeout(start, 1500)
})
onBeforeUnmount(() => {
  pause()
  io?.disconnect()
  ro?.disconnect()
})
</script>

<template>
  <div ref="lane" class="hero-dinos">
    <template v-if="!off">
      <span
          v-for="d in dinos"
          :key="d.name"
          class="hero-dino"
          aria-hidden="true"
          :style="style(d)"
          @pointerenter="hold(d, true)"
          @pointerleave="hold(d, false)"
          @touchstart.passive="tap(d)"
          @dblclick="dismiss(d)"
      />
    </template>
    <div class="hero-dinos-foot">
      <NuxtLinkLocale v-if="!off" to="/collections/arks-dino-characters" class="hero-dinos-credit" tabindex="-1">
        Dinos by Arks · CC BY 4.0
      </NuxtLinkLocale>
      <button
          type="button"
          class="hero-dinos-toggle"
          :title="off ? $t('c_HeroDinos.show') : $t('c_HeroDinos.hide')"
          :aria-label="off ? $t('c_HeroDinos.show') : $t('c_HeroDinos.hide')"
          :aria-pressed="!off"
          @click="toggle"
      >
        <span class="icon" :class="off ? 'icon-eye' : 'icon-eye-cross'" aria-hidden="true"/>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* A lane along the hero's bottom edge, over the copy: the dinos walk in
   front of the buttons. Only the dinos and the credit take the pointer. */
.hero-dinos {
  position: absolute;
  right: 0;
  bottom: -6px; /* FEET_GAP: feet on the hero's edge */
  left: 0;
  height: 48px;
  pointer-events: none;
  z-index: 2;
}

.hero-dino {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 48px;
  height: 48px;
  background-repeat: no-repeat;
  background-size: auto 48px;
  image-rendering: pixelated;
  pointer-events: auto;
  cursor: pointer;
  will-change: transform;
}

/* Credit and the show/hide switch, bottom-right of the lane. */
.hero-dinos-foot {
  position: absolute;
  right: var(--space-2);
  bottom: var(--space-1);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  pointer-events: auto;
}

.hero-dinos-credit {
  font-size: var(--text-2xs);
  color: var(--muted);
}

.hero-dinos-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.hero-dinos-toggle:hover {
  background: var(--surface-2);
  color: var(--foreground);
}

.hero-dinos-toggle .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}
</style>
