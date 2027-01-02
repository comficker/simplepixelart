import type {TilemapConfig} from '~/helper/tilemap'
import {flagsOf, tileOf} from '~/helper/tilemap'

/** Old tile id -> new tile id. */
export type TileIds = Record<string, number>

const swap = (ids: TileIds, id: unknown) => ids[String(id)] ?? Number(id)

function swapKeys<T>(ids: TileIds, o: Record<string, T> | undefined) {
  return o && Object.fromEntries(Object.entries(o).map(([id, v]) => [String(swap(ids, id)), v]))
}

/** A tileset's meta with its tiles renumbered: the registry, and everything
 * that points into it -- groups, pins, weights, terrain slots, the tile a
 * terrain was built from, solid tiles. */
export function remapTilesetMeta(meta: any, ids: TileIds, slugs: Record<string, string>) {
  const registry = Object.fromEntries(Object.entries<string>(meta.registry || {})
      .map(([id, slug]) => [String(swap(ids, id)), slugs[slug] || slug]))
  const one = (v: any) => (v == null ? v : swap(ids, v))
  const groups = (meta.groups || []).map((g: any) => {
    const out = {...g, tiles: (g.tiles || []).map((id: number) => swap(ids, id))}
    if (g.pos) out.pos = swapKeys(ids, g.pos)
    if (g.weights) out.weights = swapKeys(ids, g.weights)
    if (g.map) out.map = Object.fromEntries(Object.entries(g.map).map(([m, id]) => [m, swap(ids, id)]))
    if (g.builder) {
      // `pages` held this browser's own tile keys; on the account the built
      // pieces are the ones now sitting in the slots.
      const {pages, ...b} = g.builder
      out.builder = {
        ...b, base: one(b.base), edge: one(b.edge), corner: one(b.corner), under: one(b.under), inner: one(b.inner),
        ...(b.sides ? {sides: Object.fromEntries(Object.entries(b.sides).map(([k, v]) => [k, one(v)]))} : {}),
        ...(b.vars ? {vars: b.vars.map(one)} : {}),
        ...(pages ? {pages: Object.fromEntries(Object.keys(pages).filter(m => out.map?.[m]).map(m => [m, out.map[m]]))} : {}),
      }
      delete out.builder.baseUpdated
    }
    return out
  })
  return {...meta, registry, groups, ...(meta.solid ? {solid: meta.solid.map((id: number) => swap(ids, id))} : {})}
}

/** Renumber the tiles placed on a map, keeping how each one is turned. */
export function remapMap(config: TilemapConfig, ids: TileIds) {
  for (const l of config.layers) {
    for (const [k, v] of Object.entries(l.cells)) {
      const to = ids[String(tileOf(v))]
      if (to) l.cells[k] = to | flagsOf(v)
    }
  }
}
