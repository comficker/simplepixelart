/**
 * An isometric tileset for Godot 4.
 *
 * Isometric art is not cut on the cell grid: a 32x32 block stands on a 32x16
 * diamond. So instead of one atlas on the cell grid, tiles of one size share
 * an atlas, each hanging from the bottom of its diamond, the way the board
 * draws it. Turned tiles are drawn turned: Godot would turn them about the
 * middle of the cell, not in place.
 */
import {
    CORNER_BL, CORNER_BR, CORNER_TL, CORNER_TR,
    MASK_E, MASK_N, MASK_NE, MASK_NW, MASK_S, MASK_SE, MASK_SW, MASK_W,
} from '~/helper/autotile'
import {esc, godotTerrains, num} from '~/helper/engine-export'
import type {SheetGroup} from '~/helper/sheet-layout'
import type {TileAnim} from '~/helper/tile-anim'
import {drawOriented} from '~/helper/tilemap'

export interface IsoCell { source: number; ax: number; ay: number }

export interface IsoTileset {
  tres: string
  images: { name: string; canvas: HTMLCanvasElement }[]
  /** Where a tile placed on the map sits, as painted: turned, or by a terrain. */
  cellOf: (id: number, flags: number, terrain?: string) => IsoCell | null
}

export interface IsoOptions {
  name: string
  /** Start of every image's file name. */
  base: string
  /** The diamond: a cell's width and height. */
  cell: { w: number; h: number }
  groups: SheetGroup[]
  /** Tiles maps use turned. */
  turned?: { id: number; flags: number }[]
  imageOf: (id: number) => HTMLImageElement | null | undefined
  solid?: Set<number>
  anims?: Map<number, TileAnim>
}

// A diamond's sides face the diagonals: the cell one column on is down-right.
const SIDES: [number, string][] = [
  [MASK_E, 'bottom_right_side'], [MASK_S, 'bottom_left_side'],
  [MASK_W, 'top_left_side'], [MASK_N, 'top_right_side'],
  [MASK_SE, 'bottom_corner'], [MASK_SW, 'left_corner'],
  [MASK_NW, 'top_corner'], [MASK_NE, 'right_corner'],
]
const CORNERS: [number, string][] = [
  [CORNER_BR, 'bottom_corner'], [CORNER_BL, 'left_corner'],
  [CORNER_TL, 'top_corner'], [CORNER_TR, 'right_corner'],
]

const MAX_WIDTH = 1024

interface Entry {
  key: string
  id: number
  flags: number
  prob?: number
  slot?: { terrain: number; mask: number }
}

export function packIsoTileset(o: IsoOptions): IsoTileset {
  const {w: W, h: H} = o.cell
  const terrainGroups = o.groups.filter(g => g.kind === 'terrain')
  const terrains = godotTerrains(terrainGroups.map(g => ({name: g.name, type: g.type || 'wang16'})))

  const entries: Entry[] = []
  const have = new Set<string>()
  const add = (e: Entry) => {
    if (have.has(e.key) && !e.slot) return
    have.add(e.key)
    entries.push(e)
  }
  for (const g of o.groups) {
    if (g.kind === 'terrain') {
      const terrain = terrainGroups.indexOf(g)
      for (const [mask, id] of Object.entries(g.map || {})) {
        add({key: `${id}:0:${g.id}`, id: Number(id), flags: 0, slot: {terrain, mask: Number(mask)}})
      }
      continue
    }
    for (const id of g.tiles) {
      const prob = g.random ? g.weights?.[String(id)] : undefined
      add({key: `${id}:0:`, id, flags: 0, ...(prob != null && prob !== 1 ? {prob} : {})})
    }
  }
  for (const t of o.turned || []) add({key: `${t.id}:${t.flags}:`, ...t})

  // One atlas per size; animated tiles in their own, a row each, since Godot
  // plays a tile's frames from the cells to its right.
  type Placed = { e: Entry; w: number; h: number; pad: number; span: number; frames: CanvasImageSource[]; anim?: TileAnim }
  const atlases = new Map<string, Placed[]>()
  for (const e of entries) {
    const img = o.imageOf(e.id)
    if (!img?.naturalWidth) continue
    const span = Math.max(1, Math.round(img.naturalWidth / W))
    const w = W * span
    const art = Math.max(1, Math.round(img.naturalHeight * (w / img.naturalWidth)))
    // Godot moves a tile by whole pixels from its middle, so the height has
    // to be even or odd along with the cell's.
    const pad = Math.abs(art - H) % 2
    const anim = e.slot ? undefined : o.anims?.get(e.id)
    const key = `${anim ? 'anim_' : ''}${w}x${art + pad}`
    if (!atlases.has(key)) atlases.set(key, [])
    atlases.get(key)!.push({e, w, h: art + pad, pad, span, frames: anim ? anim.frames : [img], anim})
  }

  const at = new Map<string, IsoCell>()
  const images: IsoTileset['images'] = []
  const subs: string[] = []
  let anySolid = false
  let source = 0
  for (const [key, list] of atlases) {
    const {w, h} = list[0]!
    const cols = list[0]!.anim
        ? Math.max(...list.map(p => p.frames.length))
        : Math.min(list.length, Math.max(1, Math.floor(MAX_WIDTH / w)))
    const rows = list[0]!.anim ? list.length : Math.ceil(list.length / cols)
    const canvas = document.createElement('canvas')
    canvas.width = cols * w
    canvas.height = rows * h
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    const body: string[] = []
    list.forEach((p, i) => {
      const ax = p.anim ? 0 : i % cols, ay = p.anim ? i : Math.floor(i / cols)
      p.frames.forEach((f, n) => drawOriented(ctx, f, (ax + n) * w, ay * h + p.pad, w, h - p.pad, p.e.flags))
      if (!at.has(p.e.key)) at.set(p.e.key, {source, ax, ay})
      const cell = `${ax}:${ay}`
      if (p.anim) {
        const {starts, total} = p.anim
        body.push(`${cell}/animation_columns = ${p.frames.length}`)
        starts.forEach((s, n) => body.push(
            `${cell}/animation_frame_${n}/duration = ${num(Math.max(0.01, ((starts[n + 1] ?? total) - s) / 1000))}`))
      }
      body.push(`${cell}/0 = 0`)
      if (h !== H) body.push(`${cell}/0/texture_origin = Vector2i(0, ${(h - H) / 2})`)
      if (p.e.prob != null) body.push(`${cell}/0/probability = ${num(p.e.prob)}`)
      if (o.solid?.has(p.e.id)) {
        anySolid = true
        // The diamond it stands on, measured from the middle of the cell.
        const dx = W * p.span / 2, top = H / 2 - H * p.span, mid = (H - H * p.span) / 2
        body.push(`${cell}/0/physics_layer_0/polygon_0/points = PackedVector2Array(0.0, ${num(top)}, ${num(dx)}, ${num(mid)}, 0.0, ${num(H / 2)}, ${num(-dx)}, ${num(mid)})`)
      }
      if (p.e.slot) {
        const t = terrains.placed[p.e.slot.terrain]!
        body.push(`${cell}/0/terrain_set = ${t.set}`, `${cell}/0/terrain = ${t.index}`)
        for (const [bit, side] of t.type === 'corner16' ? CORNERS : SIDES) {
          if (p.e.slot.mask & bit) body.push(`${cell}/0/terrains_peering_bit/${side} = ${t.index}`)
        }
      }
    })
    images.push({name: `${o.base}_${key}.png`, canvas})
    subs.push(
        `[sub_resource type="TileSetAtlasSource" id="TileSetAtlasSource_${source}"]`,
        `texture = ExtResource("${source + 1}_img")`,
        `texture_region_size = Vector2i(${w}, ${h})`, ...body, '')
    source++
  }

  const tres = [
    '[gd_resource type="TileSet" format=3]',
    '',
    ...images.map((im, i) => `[ext_resource type="Texture2D" path="${im.name}" id="${i + 1}_img"]`),
    '',
    ...subs,
    '[resource]',
    `resource_name = "${esc(o.name)}"`,
    // Isometric, "Diamond Down": columns run down-right, rows down-left.
    'tile_shape = 1',
    'tile_layout = 5',
    `tile_size = Vector2i(${W}, ${H})`,
    ...(anySolid ? ['physics_layer_0/collision_layer = 1'] : []),
    ...terrains.lines,
    ...images.map((_, i) => `sources/${i} = SubResource("TileSetAtlasSource_${i}")`),
    '',
  ].join('\n')

  return {
    tres, images,
    cellOf: (id, flags, terrain) =>
        (terrain && !flags && at.get(`${id}:0:${terrain}`)) || at.get(`${id}:${flags}:`)
        || [...at].find(([k]) => !flags && k.startsWith(`${id}:0:`))?.[1] || null,
  }
}
