import {ref} from 'vue'
import type {EditorData} from '~/types'
import {cloneDeep, generateUUID} from '~/helper/utils'
import {layers2MapNumbers} from '~/helper/canvas'
import {DEFAULT_EDITOR_DATA} from '~/helper/constants'
import {terrainsOfMeta} from '~/helper/autotile'
import {type TileIds, remapTilesetMeta} from '~/helper/tileset-remap'

const KEY = 'sp_local_tilesets'
// Where each uploaded tileset went, so a map painted with it as a guest can
// follow its tiles to the account.
const MOVED_KEY = 'sp_local_tilesets_moved'
// Tiles kept in this browser are numbered from here: above any id the server
// gives an artwork, below the bits a map cell keeps for flips (TILE_MASK).
const LOCAL_TID = 60_000_000

export interface LocalTile {
  key: string
  tid: number
  name: string
  thumb: string
  ed: EditorData
}

export interface LocalTileset {
  id: string
  name: string
  tiles: LocalTile[]
  created: number
  meta?: {
    registry?: Record<string, string>
    groups?: any[]
    solid?: number[]
    cell?: { w: number; h: number }
    iso?: boolean
    board?: any
    pends?: any
  }
  /** An upload that stopped halfway: what already made it to the account. */
  cloud?: { pages: Record<string, { id: number; id_string: string }> }
}

export interface MovedTileset { id_string: string; ids: TileIds; slugs: Record<string, string> }

const list = ref<LocalTileset[]>([])
let loaded = false
let syncing: Promise<number> | null = null

function read(): LocalTileset[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** False when the browser refused it (storage full, or blocked). */
function write(): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    localStorage.setItem(KEY, JSON.stringify(list.value))
    return true
  } catch {
    return false
  }
}

function readMoved(): Record<string, MovedTileset> {
  try { return JSON.parse(localStorage.getItem(MOVED_KEY) || '{}') || {} } catch { return {} }
}

function ensureLoaded() {
  if (loaded || typeof localStorage === 'undefined') return
  const data = read()
  let changed = false
  for (const ts of data) {
    let next = Math.max(0, ...ts.tiles.map((t: any) => t.tid || 0))
    for (const t of ts.tiles) {
      if (t.tid == null) { t.tid = ++next; changed = true }
    }
  }
  list.value = data
  loaded = true
  if (changed) write()
  // Another tab changed them (the slicer sent a tile): this one writes the
  // whole list, so an old copy here would put the change back.
  window.addEventListener('storage', (e) => { if (e.key === KEY) list.value = read() })
}

function edToThumb(ed: EditorData): string {
  if (typeof document === 'undefined') return ''
  const cv = document.createElement('canvas')
  cv.width = ed.width
  cv.height = ed.height
  const ctx = cv.getContext('2d')
  if (!ctx) return ''
  for (const layer of ed.layers || []) {
    for (const [k, idx] of Object.entries(layer.pixels || {})) {
      const [x, y] = k.split('_').map(Number)
      ctx.fillStyle = ed.colors[idx as number] || '#000'
      ctx.fillRect(x!, y!, 1, 1)
    }
  }
  return cv.toDataURL('image/png')
}

export function useLocalTilesets() {
  ensureLoaded()
  const auth = useAuthStore()

  function reload() { list.value = read() }
  function get(id: string) { return list.value.find(t => t.id === id) }

  function create(name: string, cell?: { w: number; h: number }): LocalTileset {
    const ts: LocalTileset = {
      id: `local:${generateUUID()}`,
      name: name.trim() || 'Untitled',
      tiles: [],
      created: Date.now(),
      ...(cell ? {meta: {cell}} : {}),
    }
    list.value = [ts, ...list.value]
    write()
    return ts
  }

  function remove(id: string) {
    list.value = list.value.filter(t => t.id !== id)
    write()
  }

  /** Adds new tiles in one write; none of them when they do not all fit. */
  function addTiles(tilesetId: string, tiles: {name?: string; ed: EditorData; thumb?: string}[]): boolean {
    const ts = get(tilesetId)
    if (!ts) return false
    const before = ts.tiles.length
    const registry = ts.meta?.registry
    for (const tile of tiles) putTile(ts, tile)
    const ok = write()
    if (!ok) {
      ts.tiles.length = before
      if (ts.meta) ts.meta.registry = registry
    }
    list.value = [...list.value]
    return ok
  }

  function putTile(ts: LocalTileset, tile: {name?: string; ed: EditorData; thumb?: string}) {
    const ed = cloneDeep(tile.ed)
    // Counted across every tileset: a map can hold tiles from several.
    const tid = list.value.reduce((m, s) => s.tiles.reduce((n, t) => Math.max(n, t.tid || 0), m), LOCAL_TID) + 1
    const put: LocalTile = {key: generateUUID(), tid, name: tile.name || ed.name || 'Tile', thumb: tile.thumb || edToThumb(ed), ed}
    ts.tiles.push(put)
    // A set the editor has saved lists its tiles itself: without this a tile
    // sent from the slicer or the pixel editor never showed up in it.
    if (ts.meta?.registry) ts.meta.registry = {...ts.meta.registry, [String(tid)]: String(ed.id)}
    return put
  }

  function addTile(tilesetId: string, tile: {name?: string; ed: EditorData; thumb?: string}): LocalTile | null {
    const ts = get(tilesetId)
    if (!ts) return null
    const registryBefore = ts.meta?.registry
    const existing = tile.ed.id != null ? ts.tiles.find(t => t.ed.id === tile.ed.id) : undefined
    let result: LocalTile
    if (existing) {
      existing.ed = cloneDeep(tile.ed)
      existing.thumb = tile.thumb || edToThumb(existing.ed)
      existing.name = tile.name || existing.ed.name || 'Tile'
      result = existing
    } else {
      result = putTile(ts, tile)
    }
    list.value = [...list.value]
    if (!write() && !existing) {
      // No room left in this browser: a tile that is gone after a reload must
      // not be reported as added.
      ts.tiles.pop()
      if (ts.meta) ts.meta.registry = registryBefore
      list.value = [...list.value]
      return null
    }
    return result
  }

  function editorModel(id: string) {
    const ts = get(id)
    if (!ts) return null
    const thumbs: Record<string, string> = {}
    for (const t of ts.tiles) thumbs[t.ed.id] = t.thumb
    const registry: Record<string, string> = ts.meta?.registry
      ? {...ts.meta.registry}
      : Object.fromEntries(ts.tiles.filter(t => t.tid != null).map(t => [String(t.tid), t.ed.id]))
    const groups = Array.isArray(ts.meta?.groups) && ts.meta!.groups!.length
      ? cloneDeep(ts.meta!.groups)
      : [{id: 'g0', name: 'Tiles', kind: 'group', tiles: ts.tiles.map(t => t.tid).filter(v => v != null)}]
    const cell = ts.meta?.cell || {w: 16, h: 16}
    return {id: ts.id, name: ts.name, registry, groups, solid: ts.meta?.solid || [], cell, iso: !!ts.meta?.iso, thumbs, board: ts.meta?.board, pends: ts.meta?.pends}
  }

  function saveEditorModel(id: string, patch: {name?: string; registry?: Record<string, string>; groups?: any[]; solid?: number[]; cell?: {w: number; h: number}; iso?: boolean; board?: any; pends?: any}): boolean {
    const ts = get(id)
    if (!ts) return false
    if (typeof patch.name === 'string' && patch.name.trim()) ts.name = patch.name.trim()
    ts.meta = {
      registry: patch.registry ? {...patch.registry} : ts.meta?.registry,
      groups: Array.isArray(patch.groups) ? cloneDeep(patch.groups) : ts.meta?.groups,
      solid: Array.isArray(patch.solid) ? [...patch.solid] : ts.meta?.solid,
      cell: patch.cell || ts.meta?.cell,
      iso: patch.iso !== undefined ? patch.iso : ts.meta?.iso,
      board: patch.board !== undefined ? patch.board : ts.meta?.board,
      pends: patch.pends !== undefined ? patch.pends : ts.meta?.pends,
    }
    list.value = [...list.value]
    return write()
  }

  function removeTile(tilesetId: string, key: string) {
    const ts = get(tilesetId)
    if (!ts) return
    ts.tiles = ts.tiles.filter(t => t.key !== key)
    list.value = [...list.value]
    write()
  }

  function syncEditedArt(ed: EditorData, thumb?: string): boolean {
    if (!ed?.id) return false
    ensureLoaded()
    let changed = false
    for (const ts of list.value) {
      const tile = ts.tiles.find(t => t.ed.id === ed.id)
      if (!tile) continue
      tile.ed = cloneDeep(ed)
      tile.thumb = thumb || edToThumb(ed)
      if (ed.name) tile.name = ed.name
      changed = true
    }
    if (changed) { list.value = [...list.value]; write() }
    return changed
  }

  function findTileEd(id: string): EditorData | null {
    for (const ts of list.value) {
      const t = ts.tiles.find(x => String(x.ed.id) === String(id))
      if (t) return cloneDeep(t.ed)
    }
    return null
  }

  function stageForEditor(tile: LocalTile): string {
    if (typeof localStorage !== 'undefined') {
      try {
        const ws = JSON.parse(localStorage.getItem('workspaces') || '{}')
        ws[tile.ed.id] = tile.ed
        localStorage.setItem('workspaces', JSON.stringify(ws))
      } catch {  }
    }
    return tile.ed.id
  }

  /** Borders built but not saved yet become tiles of their own, as the
   * editor's Save does, so they are uploaded with the rest. */
  function settlePends(ts: LocalTileset) {
    const pends = ts.meta?.pends || {}
    for (const [gid, p] of Object.entries<any>(pends)) {
      const g = ts.meta!.groups?.find((x: any) => x.id === gid)
      if (!g) continue
      const map = g.map || (g.map = {})
      const pages: Record<string, string> = {}
      for (const [mask, v] of Object.entries<any>(p.variants || {})) {
        const ed = {
          ...cloneDeep(DEFAULT_EDITOR_DATA), id: generateUUID(), name: `${g.name} ${mask}`,
          width: ts.meta!.cell?.w || 16, height: ts.meta!.cell?.h || 16,
          colors: v.colors, layers: [{name: 'Layer 1', x: 0, y: 0, pixels: v.map}],
        } as any
        const tile = addTile(ts.id, {name: ed.name, ed})
        if (!tile) continue
        pages[mask] = ed.id
        map[mask] = tile.tid
        ts.meta!.registry = {...ts.meta!.registry, [String(tile.tid)]: ed.id}
      }
      g.builder = {...p.recipe, pages}
    }
    if (ts.meta) ts.meta.pends = {}
  }

  async function uploadTileset(ts: LocalTileset) {
    settlePends(ts)
    const model = editorModel(ts.id)!
    // Tiles first, the tileset last: stopped halfway, an account held an empty
    // tileset that looked like the work was gone.
    const pages = (ts.cloud ||= {pages: {}}).pages
    // Tiles taken out of the set stay in this browser for undo only.
    const used = new Set(Object.values(model.registry))
    for (const tile of ts.tiles) {
      const key = String(tile.ed.id)
      if (pages[key] || !used.has(key)) continue
      const page = await useNativeFetch<any>('/coloring/shared-pages/', {
        method: 'POST',
        body: {
          name: tile.ed.name || 'Tile', desc: '', tags: [],
          width: tile.ed.width, height: tile.ed.height,
          colors: tile.ed.colors, layers: tile.ed.layers,
          map_numbers: layers2MapNumbers(tile.ed),
          is_template: true, is_public: false, is_tile: true, meta: {},
        },
      })
      pages[key] = {id: page.id, id_string: page.id_string}
      write()
    }
    // The server keeps a registry entry only while its key is the id of a
    // live artwork, so the tiles take the ids they were just given.
    const ids: TileIds = {}
    const slugs: Record<string, string> = {}
    for (const [tid, slug] of Object.entries(model.registry)) {
      const page = pages[slug]
      if (!page) continue
      ids[tid] = page.id
      slugs[slug] = page.id_string
    }
    const {registry, groups, solid} = remapTilesetMeta(model, ids, slugs)
    const terrains = terrainsOfMeta({groups})
    const {id_string} = await useNativeFetch<any>('/coloring/tilesets/', {
      method: 'POST',
      body: {
        name: ts.name,
        meta: {
          registry, groups, terrains, solid, cell: model.cell, iso: model.iso,
          ...(model.board !== undefined ? {board: model.board} : {}),
        },
      },
    })
    try {
      const all = Object.entries({...readMoved(), [ts.id]: {id_string, ids, slugs}})
      localStorage.setItem(MOVED_KEY, JSON.stringify(Object.fromEntries(all.slice(-20))))
    } catch { /* storage full: only a guest map's link to its tiles is lost */ }
    remove(ts.id)
  }

  /** Uploads every tileset kept in this browser. One that fails stays here
   * and carries on from where it stopped next time. */
  function syncToCloud(): Promise<number> {
    if (syncing) return syncing
    if (!auth.isLogged) return Promise.resolve(0)
    ensureLoaded()
    syncing = (async () => {
      let done = 0
      for (const ts of [...list.value]) {
        try {
          await uploadTileset(ts)
          done++
        } catch { /* kept, tried again next time */ }
      }
      return done
    })().finally(() => { syncing = null })
    return syncing
  }

  /** Every tileset uploaded from this browser. */
  const allMoved = () => (typeof localStorage === 'undefined' ? [] : Object.values(readMoved()))

  /** The account tileset a local one was uploaded as, if it was. */
  function movedTo(localId: string): MovedTileset | null {
    return typeof localStorage === 'undefined' ? null : readMoved()[localId] || null
  }

  return {list, reload, get, create, remove, addTile, addTiles, removeTile, syncEditedArt, stageForEditor, findTileEd, syncToCloud, movedTo, allMoved, edToThumb, editorModel, saveEditorModel}
}
