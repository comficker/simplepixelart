// Facts a topic or size gallery can print about its own grids: what a
// W×H piece comes to as fuse beads or cross-stitch. Measured, not written,
// so every page gets numbers no other page has.

/** Tags whose gallery gets the full topic guide (featured pieces, sizes
 *  table, how-to, FAQ). Size pages always get it. */
export const TOPIC_TAGS = ['christmas']

/** A large square Perler/Hama pegboard is 29×29 pegs. */
const BOARD = 29

export type GridSpec = {
  width: number
  height: number
  cells: number
  /** Standard 5 mm beads, finished size in cm. */
  beadCm: [number, number]
  boards: number
  /** 2.6 mm mini beads, finished size in cm. */
  miniCm: [number, number]
  /** 14- and 18-count Aida, in inches. */
  aida14: [number, number]
  aida18: [number, number]
}

const r1 = (n: number) => Math.round(n * 10) / 10

export function gridSpec(width: number, height: number): GridSpec {
  return {
    width,
    height,
    cells: width * height,
    beadCm: [r1(width * 0.5), r1(height * 0.5)],
    boards: Math.ceil(width / BOARD) * Math.ceil(height / BOARD),
    miniCm: [r1(width * 0.26), r1(height * 0.26)],
    aida14: [r1(width / 14), r1(height / 14)],
    aida18: [r1(width / 18), r1(height / 18)],
  }
}

/** The distinct grids among some pieces, most common first. */
export function gridsOf(items: { width: number, height: number }[]): GridSpec[] {
  const seen = new Map<string, { w: number, h: number, n: number }>()
  for (const it of items) {
    if (!it.width || !it.height) continue
    const k = `${it.width}x${it.height}`
    const e = seen.get(k)
    if (e) e.n++
    else seen.set(k, {w: it.width, h: it.height, n: 1})
  }
  return [...seen.values()].sort((a, b) => b.n - a.n).map(e => gridSpec(e.w, e.h))
}

type T = (key: string, args?: Record<string, unknown>) => string

/** The how-to, from seo.topic.step1..5 (name + text). Shared by the guide
 *  and the page's HowTo schema, so both say the same thing. */
export function topicSteps(t: T, tag: string) {
  return [1, 2, 3, 4, 5].map(i => ({
    name: t(`seo.topic.step${i}Name`, {tag}),
    text: t(`seo.topic.step${i}Text`, {tag}),
  }))
}

/** The FAQ, from seo.topic.q1..4 / a1..4; `grid` is the most common size. */
export function topicFaq(t: T, tag: string, grid: string) {
  return [1, 2, 3, 4].map(i => ({
    q: t(`seo.topic.q${i}`, {tag, grid}),
    a: t(`seo.topic.a${i}`, {tag, grid}),
  }))
}

/** Answers carry links; schema text must be plain. */
export const stripTags = (html: string) => html.replace(/<[^>]+>/g, '')
