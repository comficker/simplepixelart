/* Reads .aseprite / .ase files, from the file layout Aseprite documents
   (docs/ase-file-specs.md in its repository): every frame and layer, linked
   cels, tilemaps, tags, and the three colour modes. Blend modes and partial
   transparency have no counterpart here: a pixel under half opaque is empty,
   any other keeps its colour. */

export type AseLayer = { name: string; hidden: boolean }
export type AseSprite = {
    width: number
    height: number
    layers: AseLayer[]
    // Per frame: its length in ms, and per layer its pixels ("x_y" -> "#RRGGBB").
    // `order` lists the layers bottom to top where a frame restacks them.
    frames: { duration: number; cels: Record<string, string>[]; order: number[] | null }[]
    tags: { name: string; from: number; to: number; direction: 'forward' | 'reverse' | 'pingpong' }[]
    // The colours of an indexed sprite's palette, in order.
    palette: string[]
}

type Image = { x: number; y: number; w: number; h: number; colors: (string | null)[]; z: number }
type Tileset = { w: number; h: number; tiles: (string | null)[][]; emptyZero: boolean }

const MAX_BYTES = 64 * 1024 * 1024

export const isAsepriteFile = (file: File) => /\.(aseprite|ase)$/i.test(file.name)

async function inflate(data: Uint8Array, size: number): Promise<Uint8Array> {
    if (size > MAX_BYTES) throw new Error('ASE_TOO_LARGE')
    const out = new Uint8Array(size)
    const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    let at = 0
    while (at < size) {
        const {done, value} = await reader.read()
        if (done) break
        out.set(value.subarray(0, size - at), at)
        at += value.length
    }
    reader.cancel().catch(() => {})
    return out
}

export async function readAseprite(buffer: ArrayBuffer, maxFrames: number): Promise<AseSprite> {
    const v = new DataView(buffer), bytes = new Uint8Array(buffer)
    const u16 = (o: number) => v.getUint16(o, true), i16 = (o: number) => v.getInt16(o, true)
    const u32 = (o: number) => v.getUint32(o, true)
    const text = (o: number) => new TextDecoder().decode(bytes.subarray(o + 2, o + 2 + u16(o)))
    const hex = (r: number, g: number, b: number) => '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0').toUpperCase()

    if (buffer.byteLength < 128 || u16(4) !== 0xA5E0) throw new Error('ASE_INVALID')
    const frameCount = Math.min(u16(6), maxFrames)
    const width = u16(8), height = u16(10), depth = u16(12), clear = bytes[28]!
    const bpp = depth / 8
    if (![1, 2, 4].includes(bpp)) throw new Error('ASE_INVALID')

    const palette: string[] = []
    const alpha: number[] = []
    const layers: (AseLayer & { type: number; background: boolean; tileset: number })[] = []
    const parents: boolean[] = [] // hidden, per nesting level
    const tilesets = new Map<number, Tileset>()
    const tags: AseSprite['tags'] = []
    const cels: Map<number, Image>[] = []
    const durations: number[] = []

    const readPixels = (raw: Uint8Array, from: number, count: number, background: boolean): (string | null)[] => {
        const out = new Array<string | null>(count).fill(null)
        for (let i = 0; i < count; i++) {
            const o = from + i * bpp
            if (bpp === 4) {
                if (raw[o + 3]! >= 128) out[i] = hex(raw[o]!, raw[o + 1]!, raw[o + 2]!)
            } else if (bpp === 2) {
                if (raw[o + 1]! >= 128) out[i] = hex(raw[o]!, raw[o]!, raw[o]!)
            } else {
                const c = raw[o]!
                if ((c !== clear || background) && (alpha[c] ?? 255) >= 128) out[i] = palette[c] ?? null
            }
        }
        return out
    }

    let at = 128, newPalette = false
    for (let f = 0; f < frameCount && at + 16 <= buffer.byteLength; f++) {
        const end = Math.min(buffer.byteLength, at + u32(at))
        if (u16(at + 4) !== 0xF1FA) throw new Error('ASE_INVALID')
        durations.push(u16(at + 8) || 100)
        const here = new Map<number, Image>()
        cels.push(here)
        for (let o = at + 16; o + 6 <= end;) {
            const size = u32(o), type = u16(o + 4), d = o + 6
            if (size < 6 || o + size > end) break
            if ((type === 0x0004 || type === 0x0011) && !newPalette) {
                let p = d + 2, i = 0
                for (let n = u16(d); n > 0; n--) {
                    i += bytes[p]!
                    const count = bytes[p + 1]! || 256
                    p += 2
                    for (let k = 0; k < count; k++, i++, p += 3) {
                        const s = type === 0x0011 ? 255 / 63 : 1
                        palette[i] = hex(Math.round(bytes[p]! * s), Math.round(bytes[p + 1]! * s), Math.round(bytes[p + 2]! * s))
                    }
                }
            } else if (type === 0x2019) {
                newPalette = true
                let p = d + 20
                for (let i = u32(d + 4); i <= u32(d + 8) && p + 6 <= o + size; i++) {
                    palette[i] = hex(bytes[p + 2]!, bytes[p + 3]!, bytes[p + 4]!)
                    alpha[i] = bytes[p + 5]!
                    p += 6 + (u16(p) & 1 ? 2 + u16(p + 6) : 0)
                }
            } else if (type === 0x2004) {
                const flags = u16(d), kind = u16(d + 2), level = u16(d + 4)
                const hidden = !(flags & 1) || (level > 0 && !!parents[level - 1])
                parents[level] = hidden
                layers.push({
                    // A reference layer is for tracing: it comes in hidden.
                    name: text(d + 16), hidden: hidden || !!(flags & 64), type: kind, background: !!(flags & 8),
                    tileset: kind === 2 ? u32(d + 18 + u16(d + 16)) : -1,
                })
            } else if (type === 0x2018) {
                let p = d + 10
                for (let n = u16(d); n > 0; n--) {
                    const dir = bytes[p + 4]!
                    tags.push({
                        name: text(p + 17), from: u16(p), to: u16(p + 2),
                        direction: dir === 1 ? 'reverse' : dir >= 2 ? 'pingpong' : 'forward',
                    })
                    p += 19 + u16(p + 17)
                }
            } else if (type === 0x2023 && u32(d + 4) & 2) {
                const count = u32(d + 8), w = u16(d + 12), h = u16(d + 14)
                let p = d + 32
                p += 2 + u16(p)
                if (u32(d + 4) & 1) p += 8
                const raw = await inflate(bytes.subarray(p + 4, p + 4 + u32(p)), w * h * count * bpp)
                const tiles = Array.from({length: count}, (_, i) => readPixels(raw, i * w * h * bpp, w * h, false))
                tilesets.set(u32(d), {w, h, tiles, emptyZero: !!(u32(d + 4) & 4)})
            } else if (type === 0x2005) {
                const li = u16(d), x = i16(d + 2), y = i16(d + 4), kind = u16(d + 7), z = i16(d + 9)
                const layer = layers[li]
                if (kind === 1) {
                    const link = cels[u16(d + 16)]?.get(li)
                    if (link) here.set(li, {...link, z})
                } else if (layer && (kind === 0 || kind === 2)) {
                    const w = u16(d + 16), h = u16(d + 18)
                    const data = bytes.subarray(d + 20, o + size)
                    const raw = kind === 2 ? await inflate(data, w * h * bpp) : data
                    here.set(li, {x, y, w, h, z, colors: readPixels(raw, 0, w * h, layer.background)})
                } else if (layer && kind === 3) {
                    const cols = u16(d + 16), rows = u16(d + 18), set = tilesets.get(layer.tileset)
                    if (set && u16(d + 20) === 32) {
                        const raw = await inflate(bytes.subarray(d + 48, o + size), cols * rows * 4)
                        const t = new DataView(raw.buffer)
                        const [idMask, xMask, yMask, dMask] = [u32(d + 22), u32(d + 26), u32(d + 30), u32(d + 34)]
                        const w = cols * set.w, h = rows * set.h
                        if (w * h * 4 > MAX_BYTES) throw new Error('ASE_TOO_LARGE')
                        const colors = new Array<string | null>(w * h).fill(null)
                        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
                            const ref = t.getUint32((r * cols + c) * 4, true)
                            const id = (ref & idMask) >>> 0
                            const tile = set.emptyZero && id === 0 ? null : set.tiles[id]
                            if (!tile) continue
                            for (let ty = 0; ty < set.h; ty++) for (let tx = 0; tx < set.w; tx++) {
                                let sx = ref & xMask ? set.w - 1 - tx : tx
                                let sy = ref & yMask ? set.h - 1 - ty : ty
                                if (ref & dMask) [sx, sy] = [sy, sx]
                                colors[(r * set.h + ty) * w + c * set.w + tx] = tile[sy * set.w + sx] ?? null
                            }
                        }
                        here.set(li, {x, y, w, h, z, colors})
                    }
                }
            }
            o += size
        }
        at = end
    }
    if (!cels.length) throw new Error('ASE_INVALID')

    // Groups hold no pixels: only their hidden state reaches the layers in them.
    const drawn = layers.map((l, i) => ({...l, i})).filter(l => l.type !== 1)
    return {
        width, height, palette: bpp === 1 ? palette.filter((c, i) => c && i !== clear) : [],
        layers: drawn.map(({name, hidden}) => ({name, hidden})),
        frames: cels.map((map, f) => ({
            duration: durations[f]!,
            order: [...map.values()].some(c => c.z) ? drawn.map((l, n) => ({n, at: l.i + (map.get(l.i)?.z ?? 0), z: map.get(l.i)?.z ?? 0}))
                .sort((a, b) => a.at - b.at || a.z - b.z).map(o => o.n) : null,
            cels: drawn.map(l => {
                const cel = map.get(l.i), out: Record<string, string> = {}
                if (!cel) return out
                for (let i = 0; i < cel.colors.length; i++) {
                    const c = cel.colors[i]
                    if (!c) continue
                    const x = cel.x + i % cel.w, y = cel.y + Math.floor(i / cel.w)
                    if (x >= 0 && y >= 0 && x < width && y < height) out[`${x}_${y}`] = c
                }
                return out
            }),
        })),
        tags: tags.filter(t => t.from < cels.length).map(t => ({...t, to: Math.min(t.to, cels.length - 1)})),
    }
}
