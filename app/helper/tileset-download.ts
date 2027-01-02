// The whole of a tileset that declares a licence, in one zip: the sheet, the
// Godot and Tiled tilesets, its maps as samples for both, a JSON of every
// tile, the palette and the licence papers. Every engine file comes from the
// builders the editors export with (world-export.ts, engine-export.ts).

import {buildGodotTileSet, buildTiledTileset} from '~/helper/engine-export'
import {buildGodotMap, buildTiledMapShared} from '~/helper/map-export'
import {canvasBytes, tilesetSidecar} from '~/helper/tileset-pack'
import {exportSlug, mapExportInput, packSharedTileset, type WorldExportSource} from '~/helper/world-export'
import type {TilemapConfig} from '~/helper/tilemap'
import {LICENSE_TEXT, type TilesetAbout, tilesetCredit, tilesetLicense} from '~/helper/tileset-license'
import {createZip} from '~/helper/zip'

/** Every opaque colour of an image, most used first, as rrggbb. */
export function paletteOf(data: Uint8ClampedArray): string[] {
  const counts = new Map<string, number>()
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const c = [data[i]!, data[i + 1]!, data[i + 2]!].map(v => v.toString(16).padStart(2, '0')).join('')
    counts.set(c, (counts.get(c) || 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

export function gimpPalette(name: string, colors: string[]): string {
  const rows = colors.map(c => `${[0, 2, 4].map(i => String(parseInt(c.slice(i, i + 2), 16)).padStart(3)).join(' ')}\t#${c}`)
  return `GIMP Palette\nName: ${name}\nColumns: 8\n#\n${rows.join('\n')}\n`
}

export interface TilesetDownload {
  name: string
  idString: string
  username?: string
  /** The set's meta: cell, groups, solid tiles and about. */
  meta: any
  /** Its maps, the one to show first at the front. */
  maps: { name: string; config: TilemapConfig }[]
  slugs: Record<number, string>
  images: Map<number, HTMLImageElement>
  loadAnims: WorldExportSource['loadAnims']
  ensureImages: WorldExportSource['ensureImages']
}

export async function exportTilesetDownload(src: TilesetDownload): Promise<{ blob: Blob; filename: string; missing: number }> {
  const slug = exportSlug(src.idString)
  const about: TilesetAbout = src.meta.about || {}
  const cell = {w: Number(src.meta.cell?.w) || 32, h: Number(src.meta.cell?.h) || Number(src.meta.cell?.w) || 32}
  // The samples share the set's own atlas, so they need its grid.
  const maps = src.maps.filter(m => m.config.mode === 'grid' && m.config.cellW === cell.w && m.config.cellH === cell.h)
  const shared = await packSharedTileset(
      {...src, tilesetName: src.name, tilesetMeta: src.meta}, maps.map(m => m.config), cell,
      {tilesetBase: slug, tilesetImage: `${slug}.png`})
  const {pack} = shared
  // A tile whose picture failed to load would be a hole in the sheet.
  const lost = pack.sheet.blocks.filter(b => b.slug && ![...src.images].some(([id, img]) => src.slugs[id] === b.slug && img.naturalWidth)).length
  if (lost || !pack.sheet.blocks.length) throw new Error('tiles did not load')

  const enc = new TextEncoder()
  const files: { name: string; data: Uint8Array }[] = []
  const add = (name: string, data: string | Uint8Array) =>
    files.push({name: `${slug}/${name}`, data: typeof data === 'string' ? enc.encode(data) : data})

  add(`${slug}.png`, await canvasBytes(pack.canvas))
  if (pack.animCanvas) add(`${slug}_anim.png`, await canvasBytes(pack.animCanvas))
  add(`${slug}.tres`, buildGodotTileSet(pack.engine).text)
  add(`${slug}.tsx`, buildTiledTileset(pack.engine))
  let missing = 0
  for (const [i, m] of maps.entries()) {
    const base = `sample-map-${i + 1}`
    const input = mapExportInput(shared, m.config, m.name, base, src.images)
    const godot = buildGodotMap({...input, slugOf: id => src.slugs[id] || `tile_${id}`})
    missing += godot.missing
    add(`${base}.tscn`, godot.tscn)
    add(`${base}.tmj`, buildTiledMapShared(input).tmj)
    if (input.sprites.rect.size) add(`${base}_sprites.png`, await canvasBytes(input.sprites.canvas))
  }
  add(`${slug}.json`, JSON.stringify(tilesetSidecar(pack.sheet, shared.groups, {
    name: src.name, id_string: src.idString, image: `${slug}.png`, cell,
  }), null, 1))
  const colors = paletteOf(pack.canvas.getContext('2d')!.getImageData(0, 0, pack.canvas.width, pack.canvas.height).data)
  add('palette.hex', `${colors.join('\n')}\n`)
  add('palette.gpl', gimpPalette(src.name, colors))

  const license = tilesetLicense(about)
  const paper = LICENSE_TEXT[about.license || '']
  const credit = tilesetCredit(about, src.name, src.username)
  if (license && paper) add('LICENSE.txt', `${src.name}\n\n${paper.name}\n${license.url}\n\n${paper.terms}\n`)
  add('CREDITS.txt', `Paste this line where your project lists its credits:\n\n${credit}\n\nIf you changed the tiles, add "modified".\n`)

  const short = (s: string | null) => (s || '').replace(new RegExp(`^${slug}-`), '')
  const {sheet} = pack
  const listing = shared.groups.map((g) => {
    const terrain = sheet.terrains.find(x => x.id === g.id)
    if (g.kind === 'terrain') return terrain ? `- ${g.name}: ${Object.keys(terrain.slots).length} tiles, joins itself up` : ''
    return `- ${g.name}: ${sheet.tiles.filter(x => x.group === g.id).map(x => short(x.id_string)).join(', ')}`
  }).filter(Boolean)
  const count = new Set([...sheet.tiles.map(x => x.id), ...sheet.terrains.flatMap(x => Object.values(x.slots).map(s => s.id))]).size
  const samples = (ext: string) => maps.map((_, i) => `sample-map-${i + 1}.${ext}`).join(', ')
  add('README.txt', [
    src.name, '='.repeat(src.name.length), '',
    `${cell.w}x${cell.h} tileset: ${count} tiles, ${colors.length} colours, ${sheet.terrains.length} self-joining terrains, ${maps.length} sample maps.`, '',
    'Files', '-----',
    `${slug}.png: the sheet, on a ${cell.w}x${cell.h} grid`,
    `${slug}.tres: Godot 4 TileSet`,
    ...(maps.length ? [`${samples('tscn')}: the sample maps as Godot scenes`] : []),
    `${slug}.tsx: Tiled tileset`,
    ...(maps.length ? [`${samples('tmj')}: the sample maps for Tiled`] : []),
    ...(pack.animCanvas ? [`${slug}_anim.png: the animated tiles' frames, used by the Godot files`] : []),
    `${slug}.json: every tile by name, with its place in the sheet`,
    'palette.hex, palette.gpl: the colours, for Aseprite, GIMP or Krita', '',
    `Godot 4.3 or newer: copy this folder into your project${maps.length ? ' and open a sample map,' : ''}`,
    `${maps.length ? 'or ' : 'and '}give the .tres to a TileMapLayer.${sheet.terrains.length ? ' Paint the terrains from the Terrains tab.' : ''}`,
    'Set the texture filter to Nearest to keep the pixels sharp.', '',
    `Tiled: ${maps.length ? 'open a .tmj, or ' : ''}add the .tsx to your map.${sheet.terrains.length ? ' Paint the terrains with the Terrain Brush.' : ''}`, '',
    shared.solid.size ? 'Solid tiles carry a collision box.' : 'No collision shapes are included.', '',
    'Tiles', '-----', ...listing, '',
    `${paper ? `Licence: ${paper.short}, see LICENSE.txt. ` : ''}Credit line: see CREDITS.txt.`,
    'Draw your own: https://simplepixelart.com/tilesets/editor', '',
  ].join('\n'))

  return {blob: createZip(files), filename: `${slug}.zip`, missing}
}
