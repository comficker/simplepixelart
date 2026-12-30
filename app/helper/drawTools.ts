import {hexToRgb, rgbToHex} from '~/helper/color'
import {cellsBetween} from '~/helper/tileBrush'

/* Geometry and colour maths behind the drawing tools: shapes, selections,
   turning and scaling pixels, light and shade. No state: the store and the
   editor hand in cells and pixel maps and get new ones back. */

export type Pt = { x: number; y: number }
export type Pixels = { [key: string]: number }
export type ShapeKind = 'line' | 'rect' | 'ellipse'

const keyPt = (key: string): Pt => {
    const i = key.indexOf('_')
    return {x: +key.slice(0, i), y: +key.slice(i + 1)}
}

/** Shift held: a square or circle, or a line at a multiple of 45 degrees. */
export function constrainShape(kind: ShapeKind, a: Pt, b: Pt): Pt {
    const dx = b.x - a.x, dy = b.y - a.y
    const ax = Math.abs(dx), ay = Math.abs(dy)
    if (kind === 'line') {
        if (ax > 2 * ay) return {x: b.x, y: a.y}
        if (ay > 2 * ax) return {x: a.x, y: b.y}
    }
    const n = Math.max(ax, ay)
    return {x: a.x + (dx < 0 ? -n : n), y: a.y + (dy < 0 ? -n : n)}
}

/** The cells of a shape dragged from `a` to `b`, both included. */
export function shapeCells(kind: ShapeKind, a: Pt, b: Pt, filled: boolean): Pt[] {
    if (kind === 'line') return cellsBetween(a.x, a.y, b.x, b.y).map(({c, r}) => ({x: c, y: r}))
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x)
    const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    // Three cells across is a plus, not a full square: a touch less radius.
    const rx = w / 2 - (w === 3 ? 0.1 : 0), ry = h / 2 - (h === 3 ? 0.1 : 0)
    const inside = kind === 'rect'
        ? (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h
        : (x: number, y: number) => ((x + 0.5 - w / 2) / rx) ** 2 + ((y + 0.5 - h / 2) / ry) ** 2 <= 1
    const out: Pt[] = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!inside(x, y)) continue
        if (filled || !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) {
            out.push({x: x0 + x, y: y0 + y})
        }
    }
    return out
}

/** A line in even steps (2:1 and the like), as isometric edges are drawn. */
export function isoLineCells(a: Pt, b: Pt): Pt[] {
    const dx = b.x - a.x, dy = b.y - a.y
    const sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1
    const steep = Math.abs(dy) > Math.abs(dx)
    const long = Math.max(Math.abs(dx), Math.abs(dy)), short = Math.min(Math.abs(dx), Math.abs(dy))
    const out: Pt[] = []
    const put = (u: number, v: number) => out.push(steep ? {x: a.x + sx * v, y: a.y + sy * u} : {x: a.x + sx * u, y: a.y + sy * v})
    if (long === short) {
        for (let i = 0; i <= long; i++) put(i, i)
        return out
    }
    const runs = short + 1, total = long + runs
    const base = Math.floor(total / runs), extra = total % runs
    for (let i = 0, u = 0; i < runs; i++) {
        const len = base + (i >= runs - extra ? 1 : 0)
        for (let j = 0; j < len; j++) put(u + j, i)
        u += len - 1
    }
    return out
}

/** `p` is the corner of an L between `a` and `b`: dropping it leaves a clean
 *  diagonal, one pixel wide. */
export function isCorner(a: Pt, p: Pt, b: Pt): boolean {
    return a.x !== b.x && a.y !== b.y
        && (p.x === a.x || p.y === a.y) && (p.x === b.x || p.y === b.y)
        && Math.abs(a.x - b.x) === 1 && Math.abs(a.y - b.y) === 1
}

/** The cells a freehand loop encloses, its own line included. */
export function lassoCells(points: Pt[], width: number, height: number): Set<string> {
    const line = new Set<string>()
    for (let i = 0; i < points.length; i++) {
        const a = points[i]!, b = points[(i + 1) % points.length]!
        for (const {c, r} of cellsBetween(a.x, a.y, b.x, b.y)) line.add(`${c}_${r}`)
    }
    // Everything the outside can't reach is in.
    const outside = new Set<string>(['-1_-1'])
    const stack: Pt[] = [{x: -1, y: -1}]
    while (stack.length) {
        const {x, y} = stack.pop()!
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
            if (nx < -1 || ny < -1 || nx > width || ny > height) continue
            const k = `${nx}_${ny}`
            if (outside.has(k) || line.has(k)) continue
            outside.add(k)
            stack.push({x: nx, y: ny})
        }
    }
    const out = new Set<string>()
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if (!outside.has(`${x}_${y}`)) out.add(`${x}_${y}`)
    }
    return out
}

/** The cells of one colour (or empty ones): those touching the start, or
 *  every one on the canvas. */
export function colorCells(pixels: Pixels, start: Pt, width: number, height: number, connected: boolean): Set<string> {
    const at = (x: number, y: number) => pixels[`${x}_${y}`] ?? -1
    const want = at(start.x, start.y)
    const out = new Set<string>()
    if (!connected) {
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (at(x, y) === want) out.add(`${x}_${y}`)
        return out
    }
    const stack: Pt[] = [start]
    while (stack.length) {
        const {x, y} = stack.pop()!
        const k = `${x}_${y}`
        if (x < 0 || y < 0 || x >= width || y >= height || out.has(k) || at(x, y) !== want) continue
        out.add(k)
        stack.push({x: x + 1, y}, {x: x - 1, y}, {x, y: y + 1}, {x, y: y - 1})
    }
    return out
}

/** One cell more (`by` 1) or less (-1) all round. */
export function growCells(cells: Set<string>, by: 1 | -1): Set<string> {
    const out = new Set(by > 0 ? cells : [])
    cells.forEach(key => {
        const {x, y} = keyPt(key)
        const near = [`${x + 1}_${y}`, `${x - 1}_${y}`, `${x}_${y + 1}`, `${x}_${y - 1}`]
        if (by > 0) near.forEach(k => out.add(k))
        else if (near.every(k => cells.has(k))) out.add(key)
    })
    return out
}

/** The empty cells right beside `from`, corners left out. */
export function outlineCells(pixels: Pixels, from: string[], width: number, height: number): Set<string> {
    const out = new Set<string>()
    for (const key of from) {
        const {x, y} = keyPt(key)
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
            if (nx >= 0 && ny >= 0 && nx < width && ny < height && (pixels[`${nx}_${ny}`] ?? -1) < 0) out.add(`${nx}_${ny}`)
        }
    }
    return out
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
/** Whether a gradient from `a` to `b` has gone over to its second colour at
 *  (x, y): two colours mixed by an ordered 4x4 pattern, so no new ones. */
export function ditherPast(a: Pt, b: Pt, x: number, y: number): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy
    if (!len) return false
    const t = ((x - a.x) * dx + (y - a.y) * dy) / len
    return t > (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16
}

export type Box = { x: number; y: number; w: number; h: number }
export type Remap = { box: Box; map: <T>(cells: Map<string, T>) => Map<string, T> }

/** Mirrored inside `box`. */
export function flipBox(box: Box, axis: 'x' | 'y'): Remap {
    return {
        box,
        map: cells => {
            const out: Map<string, any> = new Map()
            cells.forEach((v, key) => {
                const {x, y} = keyPt(key)
                out.set(axis === 'x' ? `${2 * box.x + box.w - 1 - x}_${y}` : `${x}_${2 * box.y + box.h - 1 - y}`, v)
            })
            return out
        },
    }
}

/** A quarter turn clockwise about the middle of `box`. Rounded towards the
 *  old corner, so four turns come back to where they began. */
export function turnBox(box: Box): Remap {
    const nx = box.x + Math.trunc((box.w - box.h) / 2), ny = box.y + Math.trunc((box.h - box.w) / 2)
    return {
        box: {x: nx, y: ny, w: box.h, h: box.w},
        map: cells => {
            const out: Map<string, any> = new Map()
            cells.forEach((v, key) => {
                const {x, y} = keyPt(key)
                out.set(`${nx + box.h - 1 - (y - box.y)}_${ny + (x - box.x)}`, v)
            })
            return out
        },
    }
}

/** Twice or half the size, about the middle of `box` but kept on the canvas
 *  where it fits. Every new pixel takes the nearest old one. */
export function scaleBox(box: Box, factor: number, width: number, height: number): Remap {
    const w = Math.max(1, Math.round(box.w * factor)), h = Math.max(1, Math.round(box.h * factor))
    const keep = (at: number, size: number, room: number) => size > room ? at : Math.min(room - size, Math.max(0, at))
    const {box: to, at} = fitBox(box, {
        x: keep(Math.round(box.x + (box.w - w) / 2), w, width),
        y: keep(Math.round(box.y + (box.h - h) / 2), h, height),
        w, h,
    })
    return {
        box: to,
        map: cells => {
            const out: Map<string, any> = new Map()
            for (let y = to.y; y < to.y + h; y++) for (let x = to.x; x < to.x + w; x++) {
                const i = at(x, y), from = `${box.x + i % box.w}_${box.y + Math.floor(i / box.w)}`
                if (cells.has(from)) out.set(`${x}_${y}`, cells.get(from))
            }
            return out
        },
    }
}

/** What a box becomes, and for every new pixel the old one it takes: its place
 *  in `box`, row by row, or -1 for none. */
export type Pull = { box: Box; at: (x: number, y: number) => number }

/** Stretched or squeezed to fill `to`; every new pixel takes the nearest old one. */
export function fitBox(box: Box, to: Box): Pull {
    return {
        box: to,
        at: (x, y) => Math.floor((y - to.y + 0.5) * box.h / to.h) * box.w + Math.floor((x - to.x + 0.5) * box.w / to.w),
    }
}

/** Turned clockwise by any angle about the middle of `box`. Quarter turns are
 *  exact; in between every new pixel takes the old one its middle falls in. */
export function spinBox(box: Box, degrees: number): Pull {
    const deg = ((degrees % 360) + 360) % 360, {w, h} = box
    if (deg === 0) return fitBox(box, box)
    if (deg === 180) return {box, at: (x, y) => w * h - 1 - ((y - box.y) * w + x - box.x)}
    if (deg % 90 === 0) {
        const to = turnBox(box).box
        return {
            box: to,
            at: deg === 90
                ? (x, y) => (h - 1 - (x - to.x)) * w + y - to.y
                : (x, y) => (x - to.x) * w + w - 1 - (y - to.y),
        }
    }
    const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a)
    const cx = box.x + w / 2, cy = box.y + h / 2
    const hw = (Math.abs(cos) * w + Math.abs(sin) * h) / 2, hh = (Math.abs(sin) * w + Math.abs(cos) * h) / 2
    const x0 = Math.floor(cx - hw), y0 = Math.floor(cy - hh)
    return {
        box: {x: x0, y: y0, w: Math.ceil(cx + hw) - x0, h: Math.ceil(cy + hh) - y0},
        at: (x, y) => {
            const dx = x + 0.5 - cx, dy = y + 0.5 - cy
            const sx = Math.floor(w / 2 + dx * cos + dy * sin), sy = Math.floor(h / 2 - dx * sin + dy * cos)
            return sx < 0 || sy < 0 || sx >= w || sy >= h ? -1 : sy * w + sx
        },
    }
}

/* Light and shade. OKLab, where a step in L looks like the same step of
   brightness in any hue. */
type Lab = [number, number, number]
function toLab(hex: string): Lab {
    const [r, g, b] = hexToRgb(hex).map(v => {
        const c = v / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as Lab
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
}
function toHex([L, a, b]: Lab): string {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    const [r, g, bl] = [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map(c => {
        const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
        return Math.round(Math.min(1, Math.max(0, v)) * 255)
    }) as Lab
    return rgbToHex(r, g, bl).toUpperCase()
}

/** The next colour of the palette a step lighter (`dir` 1) or darker (-1)
 *  than `hex` and close to it in hue. `add` when the palette has none: a
 *  colour to append. Null at white or black. */
export function shadeStep(colors: string[], hex: string, dir: 1 | -1): { index: number } | { add: string } | null {
    const from = toLab(hex)
    let best = -1, bestD = Infinity
    colors.forEach((c, i) => {
        const to = toLab(c)
        const dl = (to[0] - from[0]) * dir
        const dc = Math.hypot(to[1] - from[1], to[2] - from[2])
        if (dl < 0.03 || dl > 0.25 || dc > 0.09) return
        const d = dl + dc
        if (d < bestD) { bestD = d; best = i }
    })
    if (best >= 0) return {index: best}
    // Near black a plain step can't be seen: the first lighter one is bigger.
    const L = dir > 0 ? Math.max(0.2, from[0] + 0.09) : from[0] - 0.09
    if (L > 1.02 || L < 0.04) return null
    const add = toHex([Math.min(1, L), from[1], from[2]])
    return add === hex.toUpperCase() ? null : {add}
}
