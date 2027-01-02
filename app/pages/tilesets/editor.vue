<script setup lang="ts">
// The K3 skin, imported rather than <style src>: three pages sharing one
// <style src> file made the build scope it to one of them, so its rules
// matched nothing on the other two.
import '~/assets/css/k3-editor.css'
const {t} = useI18n()
const localePath = useLocalePath()
import {toast} from 'vue-sonner'
import type {EditorData, SharedPage} from '~/types'
import {tileImageUrl} from '~/helper/tilemap'
import {forgetSheet, loadSheet, sheetTileImages, sheetWindowStyle, sheets} from '~/helper/tileSheet'
import {exampleTile} from '~/helper/tileset-example'
import {type Terrain, type TerrainRelations, type TerrainType, cornerSides, slotSides, terrainMask} from '~/helper/autotile'
import {type SheetSource, buildSheet, layoutGroup, sheetColumns, terrainGridNOf, terrainSlotsOf, tileCells as cellsOf} from '~/helper/sheet-layout'
import {buildGodotTileSet, buildTiledTileset} from '~/helper/engine-export'
import {canvasBytes, packTileset, tilesetSidecar} from '~/helper/tileset-pack'
import {packIsoTileset} from '~/helper/iso-export'
import {createZip} from '~/helper/zip'
import {cloneDeep, debounce, downloadBlob, generateUUID, pruneStorageKeys} from '~/helper/utils'
import {layers2MapNumbers} from '~/helper/canvas'
import {DEFAULT_EDITOR_DATA} from '~/helper/constants'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const apiBase = useRuntimeConfig().public.api as string
const {confirm} = useConfirm()

useCustomSeoMeta({
  title: () => t('p_tilesets_editor.seoTitle'),
  description: () => t('p_tilesets_editor.seoDescription'),
  keywords: 'tileset editor, tileset maker, autotile generator, wang tiles, blob tileset, terrain tileset, pixel art tileset builder, godot tileset export, tiled tsx export, tileset png export, 2d game tileset tool, auto tiling',
  canonical: 'https://simplepixelart.com/tilesets/editor',
  robots: () => route.query.id ? 'noindex, follow' : 'index, follow',
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            name: 'Tileset Editor',
            description: 'Free browser tool to build pixel-art tilesets: curate tiles into groups, auto-generate Wang 16 / blob 47 terrain sets, and export a ready-to-use Godot 4 TileSet or Tiled tileset.',
            url: 'https://simplepixelart.com/tilesets/editor',
            applicationCategory: 'GraphicsApplication',
            operatingSystem: 'Any (browser-based)',
            offers: {'@type': 'Offer', price: '0', priceCurrency: 'USD'},
            featureList: [
              'Curate any public pixel art or your own drawings into a tileset',
              'Groups for characters, props and decor on a free infinite board',
              'Wang 16 and blob 47 auto-tile terrains',
              'Build Borders: generate every edge and corner variant from one base tile',
              'Terrain relations — seamless merges, transitions and priorities',
              'Random variant groups with per-tile weights',
              'Export a Godot 4 TileSet (.tres) with the terrain sets already wired up',
              'Export a Tiled tileset (.tsx) with terrains as Wang sets',
              'Export as packed PNG sheet + JSON for any other engine',
              'Paint worlds with your tileset in the tilemap editor',
            ],
            publisher: {'@type': 'Organization', name: 'SimplePixelArt.com', url: 'https://simplepixelart.com/'},
          },
          {
            '@type': 'HowTo',
            name: 'How to build a pixel-art tileset with auto-tile terrains',
            description: 'Assemble a game-ready tileset online in three steps — no install needed.',
            totalTime: 'PT5M',
            tool: [{'@type': 'HowToTool', name: 'Tileset Editor (web browser)'}],
            step: [
              {'@type': 'HowToStep', name: 'Collect tiles', text: 'Add tiles from your own pixel art or search any public art on SimplePixelArt, set the base cell size, and arrange tiles into groups on the board.'},
              {'@type': 'HowToStep', name: 'Generate terrains', text: 'Add a terrain, drop a base tile on the center slot or open Build Borders — the editor composes all 16 (or 47) edge and corner variants automatically.'},
              {'@type': 'HowToStep', name: 'Save and use it', text: 'Save the tileset, download it as a PNG sheet + JSON, or open the tilemap editor and paint worlds with terrain-aware brushes.'},
            ],
          },
          {
            '@type': 'FAQPage',
            mainEntity: [
              {'@type': 'Question', name: 'Is the Tileset Editor free?', acceptedAnswer: {'@type': 'Answer', text: 'Yes. It is completely free and runs in your browser. You can start building right away; sign in only when you want to save the tileset to your account.'}},
              {'@type': 'Question', name: 'What is auto-tiling (Wang 16 / blob 47)?', acceptedAnswer: {'@type': 'Answer', text: 'Auto-tiling picks the right edge or corner tile for you while painting. Wang 16 covers the 16 edge combinations and suits top-down maps; blob 47 adds corner awareness for the 47 canonical shapes, ideal for platformers.'}},
              {'@type': 'Question', name: 'Do I have to draw all 47 border tiles myself?', acceptedAnswer: {'@type': 'Answer', text: 'No. Build Borders generates every variant from a single base tile — either auto-shaded, or composed from your own edge and corner art, with optional per-side overrides and variations.'}},
              {'@type': 'Question', name: 'How do terrains connect to each other?', acceptedAnswer: {'@type': 'Answer', text: 'Each terrain can declare which terrains it connects to and a priority. Connected terrains at equal priority merge seamlessly; a higher-priority terrain draws its transition edge over the lower one; unrelated terrains keep a hard boundary.'}},
              {'@type': 'Question', name: 'Can I export the tileset to my game engine?', acceptedAnswer: {'@type': 'Answer', text: 'Yes. Export a Godot 4 TileSet (.tres) with the atlas and terrain sets already filled in, or a Tiled tileset (.tsx) with each terrain as a Wang set — both ship with the packed PNG, ready to drop into your project. A plain PNG + JSON export covers Unity, Phaser and custom engines.'}},
              {'@type': 'Question', name: 'Where do the tiles come from?', acceptedAnswer: {'@type': 'Answer', text: 'From any public pixel art on SimplePixelArt or your own drawings made in the pixel art editor. Each tile stays a live link to its art — edit the art and the tileset updates.'}},
            ],
          },
        ],
      }),
    },
  ],
})

interface TileGroup {
  id: string
  name: string
  kind: 'group' | 'terrain'
  tiles: number[]
  pos?: Record<string, { x: number; y: number }>
  random?: boolean
  weights?: Record<string, number>
  map?: Record<string, number>
  type?: TerrainType
  builder?: any
  relations?: TerrainRelations
  x?: number
  y?: number
}

function terrainSlots(g: TileGroup) {
  return terrainSlotsOf(g.type)
}

function terrainGridN(g: TileGroup) {
  return terrainGridNOf(g.type)
}

interface TilesetRow {
  id: number
  id_string: string
  name: string
  status: string
  registry: Record<string, string>
  groups: TileGroup[]
  // Tiles that block movement (full-tile collision), by tile id. Exported as
  // a physics layer for Godot and a collision box per tile for Tiled.
  solid: number[]
  cell: { w: number; h: number }
  iso: boolean
  worlds: { id_string: string; name: string; status: string }[]
  // The world the tileset's page shows off; '' = the latest one.
  preview: string
  // Licence, credit and description, set outside the editor. Carried through
  // a save untouched: the save replaces the whole meta.
  about?: Record<string, any>
  localId?: string
}

function cleanMap(raw: any, registry: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [m, id] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    if (registry[String(id)]) out[m] = Number(id)
  }
  return out
}

function normGroups(rawGroups: any, rawTerrains: any, registry: Record<string, string>): TileGroup[] {
  const seen = new Set<number>()
  const groups: TileGroup[] = (Array.isArray(rawGroups) ? rawGroups : []).map((g: any, i: number) => {
    const kind = g?.kind === 'terrain' ? 'terrain' as const : 'group' as const
    return {
      id: String(g?.id || `g${i}`),
      name: String(g?.name || (kind === 'terrain' ? t('p_tilesets_editor.terrainName') : t('p_tilesets_editor.group'))),
      kind,
      tiles: kind === 'group'
          ? (Array.isArray(g?.tiles) ? g.tiles : [])
              .map(Number)
              .filter((id: number) => registry[String(id)] && !seen.has(id) && (seen.add(id), true))
          : [],
      ...(kind === 'terrain'
          ? {
            map: cleanMap(g?.map, registry),
            type: (g?.type === 'blob47' || g?.type === 'corner16' ? g.type : 'wang16') as TerrainType,
            ...(g?.builder ? {builder: g.builder} : {}),
            ...(g?.relations && (Array.isArray(g.relations.connects) || g.relations.priority)
                ? {
                  relations: {
                    connects: (Array.isArray(g.relations.connects) ? g.relations.connects : []).map(String),
                    priority: Number(g.relations.priority) || 0,
                  },
                }
                : {}),
          }
          : {}),
      ...(kind === 'group' && g?.random ? {random: true} : {}),
      ...(kind === 'group' && g?.weights && typeof g.weights === 'object'
          ? {
            weights: Object.fromEntries(Object.entries(g.weights)
                .filter(([id, w]: [string, any]) => registry[id] && Number(w) > 1)
                .map(([id, w]: [string, any]) => [id, Math.min(9, Math.round(Number(w)))])),
          }
          : {}),
      ...(g?.pos && typeof g.pos === 'object'
          ? {
            pos: Object.fromEntries(Object.entries(g.pos)
                .filter(([id, p]: [string, any]) => registry[id] && Number.isFinite(+p?.x) && Number.isFinite(+p?.y))
                .map(([id, p]: [string, any]) => [id, {x: +p.x, y: +p.y}])),
          }
          : {}),
      ...(Number.isFinite(+g?.x) && Number.isFinite(+g?.y) ? {x: +g.x, y: +g.y} : {}),
    }
  })
  for (const tr of (Array.isArray(rawTerrains) ? rawTerrains : [])) {
    if (tr?.id && !groups.some(g => g.id === String(tr.id))) {
      groups.push({id: String(tr.id), name: String(tr.name || t('p_tilesets_editor.terrainName')), kind: 'terrain', tiles: [], map: cleanMap(tr.map, registry)})
    }
  }
  if (!groups.some(g => g.kind === 'group')) {
    groups.unshift({id: 'g0', name: t('common.tiles'), kind: 'group', tiles: []})
  }
  const inTerrain = new Set<number>()
  for (const g of groups) {
    if (g.kind === 'terrain') for (const id of Object.values(g.map || {})) inTerrain.add(Number(id))
  }
  const first = groups.find(g => g.kind === 'group')!
  first.tiles.push(...Object.keys(registry).map(Number).filter(id => !seen.has(id) && !inTerrain.has(id)))
  const terrainIds = new Set(groups.filter(g => g.kind === 'terrain').map(g => g.id))
  for (const g of groups) {
    if (!g.relations) continue
    g.relations.connects = g.relations.connects.filter(id => terrainIds.has(id) && id !== g.id)
    if (!g.relations.connects.length && !g.relations.priority) delete g.relations
  }
  return groups
}

const CELL_CHOICES = [8, 16, 24, 32, 48, 64]

const tileset = ref<TilesetRow | null>(blankTileset())
const myTilesets = ref<any[]>([])
const saving = ref(false)
const dirty = ref(false)
const showSettings = ref(false)

const BOARD_PRESETS = computed(() => [
  {name: t('p_tilesets_editor.presetCharcoal'), color: '#1b1b1f'},
  {name: t('p_tilesets_editor.presetSlate'), color: '#26272b'},
  {name: t('p_tilesets_editor.presetPaper'), color: '#f5f5f4'},
  {name: t('p_tilesets_editor.presetWhite'), color: '#ffffff'},
])
const BOARD_GRID_STEPS = [1, 2, 4]
const boardBg = ref('#1b1b1f')
const boardGrid = ref(true)
const boardGridStep = ref(1)
const boardGridStyle = ref<'solid' | 'dashed' | 'dots'>('solid')
const showBoardChrome = ref(true)
function toggleBoardChrome() {
  showBoardChrome.value = !showBoardChrome.value
  try { localStorage.setItem('tsx_board_chrome', showBoardChrome.value ? '1' : '0') } catch {  }
  scheduleDraw()
}
const showCanvasModal = ref(false)

function boardIsLight(): boolean {
  const h = boardBg.value.replace('#', '')
  if (h.length < 6) return false
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) > 140
}

function applyBoardMeta(board: any) {
  boardBg.value = typeof board?.bg === 'string' ? board.bg : '#1b1b1f'
  boardGrid.value = board?.grid !== false
  boardGridStep.value = BOARD_GRID_STEPS.includes(board?.gridStep) ? board.gridStep : 1
  boardGridStyle.value = ['solid', 'dashed', 'dots'].includes(board?.gridStyle) ? board.gridStyle : 'solid'
}

function onBoardChange() {
  dirty.value = true
  scheduleDraw()
}

const viewKey = () => `tsx_view:${tileset.value?.id_string || 'draft'}`

function saveViewState() {
  if (import.meta.server) return
  try {
    localStorage.setItem(viewKey(), JSON.stringify({
      t: Date.now(),
      zoom: zoom.value,
      cam: {x: cam.value.x, y: cam.value.y},
      board: {bg: boardBg.value, grid: boardGrid.value, gridStep: boardGridStep.value, gridStyle: boardGridStyle.value},
    }))
  } catch {  }
}
const saveViewSoon = debounce(saveViewState, 400)

function restoreViewState(): boolean {
  if (import.meta.server) return false
  try {
    const raw = localStorage.getItem(viewKey())
    if (!raw) return false
    const v = JSON.parse(raw)
    if (v?.board) applyBoardMeta(v.board)
    let ok = false
    if (typeof v?.zoom === 'number') { zoom.value = Math.max(ZMIN, Math.min(ZMAX, v.zoom)); ok = true }
    if (v?.cam && typeof v.cam.x === 'number' && typeof v.cam.y === 'number') { cam.value = {x: v.cam.x, y: v.cam.y}; ok = true }
    return ok
  } catch { return false }
}

const tiles = computed(() =>
    tileset.value
        ? Object.entries(tileset.value.registry).map(([id, id_string]) => ({id: Number(id), id_string}))
        : [],
)

const localTs = useLocalTilesets()
const localThumbs = new Map<string, string>()
const refreshToken = ref(0)

function tileSrc(idString: string) {
  const local = localThumbs.get(idString)
  if (local) return local
  const url = tileImageUrl(apiBase, idString)
  return refreshToken.value ? `${url}${url.includes('?') ? '&' : '?'}v=${refreshToken.value}` : url
}

function refreshArt() {
  refreshToken.value++
  const lid = tileset.value?.localId
  if (lid) {
    localTs.reload()
    const m = localTs.editorModel(lid)
    if (m) {
      localThumbs.clear()
      for (const [slug, thumb] of Object.entries(m.thumbs)) localThumbs.set(slug, thumb)
    }
  }
  imgCache.clear()
  const ts = tileset.value
  if (ts && !ts.localId && ts.id_string) { forgetSheet(ts.id_string); primeFromSheet(ts.id_string, ts.registry) }
  scheduleDraw()
  syncBuilders()
  toast.success(t('p_tilesets_editor.tilesRefreshed'))
}

async function fetchMyTilesets() {
  if (!auth.isLogged) return
  try {
    const res = await useNativeFetch<any>('/coloring/tilesets/', {params: {page_size: 100}})
    myTilesets.value = Array.isArray(res?.results) ? res.results : []
  } catch {
    myTilesets.value = []
  }
}

// Tiles this tab already knows in the open tileset. One it has not seen was
// sent from another tab (slicer, pixel editor) and joins the first group;
// saving this tab's own list over it used to drop it.
const seenTiles = new Set<string>()
function adoptTiles(found: [string, string][]) {
  const fresh = found.filter(([id]) => !seenTiles.has(id) && !tileset.value?.registry[id])
  if (!tileset.value || !fresh.length) return
  const join = (ts: any) => {
    const home = ts.groups.find((g: any) => g.kind === 'group')
    for (const [id, slug] of fresh) {
      ts.registry[id] = slug
      home?.tiles.push(Number(id))
    }
  }
  for (const [id] of fresh) seenTiles.add(id)
  join(tileset.value)
  // Undoing an older edit must not take them away again.
  for (const step of [...tsUndo, ...tsRedo]) {
    const old = JSON.parse(step.ts)
    join(old)
    step.ts = JSON.stringify(old)
  }
  placeUnplaced()
  scheduleDraw()
}
function adoptLocalTiles() {
  const lid = tileset.value?.localId
  const stored = lid ? localTs.get(lid) : null
  if (!stored) return
  for (const x of stored.tiles) localThumbs.set(x.ed.id as any, x.thumb)
  adoptTiles(stored.tiles.map(x => [String(x.tid), String(x.ed.id)]))
}
watch(localTs.list, () => adoptLocalTiles())

function loadLocalLibTileset(id: string): boolean {
  const m = localTs.editorModel(id)
  if (!m) return false
  localThumbs.clear()
  for (const [slug, thumb] of Object.entries(m.thumbs)) localThumbs.set(slug, thumb)
  imgCache.clear()
  tileset.value = {
    id: 0, id_string: id, name: m.name, status: 'draft',
    registry: {...m.registry},
    cell: {w: Number(m.cell?.w) || 16, h: Number(m.cell?.h) || 16},
    iso: !!m.iso,
    groups: normGroups(m.groups, [], m.registry),
    solid: (m.solid || []).map(Number).filter((n: number) => m.registry[String(n)]),
    worlds: [],
    preview: '',
    localId: id,
  }
  seenTiles.clear()
  for (const x of localTs.get(id)?.tiles || []) seenTiles.add(String(x.tid))
  applyBoardMeta(m.board)
  selectedTileId.value = null
  selectedGroupId.value = null
  pendingBuilds.clear()
  for (const [gid, p] of Object.entries<any>(m.pends || {})) {
    const variants = new Map<number, { colors: string[]; map: Record<string, number> }>(
        Object.entries(p.variants || {}).map(([mk, v]) => [Number(mk), v as any]))
    const canvases = new Map<number, HTMLCanvasElement>()
    for (const [mask, composed] of variants) canvases.set(mask, renderComposedCanvas(composed))
    pendingBuilds.set(gid, {recipe: p.recipe, variants, canvases})
  }
  tsUndo.length = 0
  tsRedo.length = 0
  syncHistory()
  const restored = restoreViewState()
  if (!restored) zoom.value = autoZoom(tileset.value.cell.w)
  placeUnplaced()
  dirty.value = false
  if (!restored) nextTick(fitView)
  router.replace({query: {id}})
  return true
}

async function loadTileset(slug: string) {
  if (slug.startsWith('local:')) {
    if (!loadLocalLibTileset(slug)) { toast.error(t('p_tilesets_editor.couldNotOpenTileset')); openBlank() }
    return
  }
  try {
    const row = await useNativeFetch<any>(`/coloring/tilesets/${slug}/`)
    const meta = row.meta || {}
    primeFromSheet(row.id_string, meta.registry || {})
    tileset.value = {
      id: row.id, id_string: row.id_string, name: row.name || t('common.untitled'),
      status: row.status,
      registry: {...(meta.registry || {})},
      cell: {
        w: Number(meta.cell?.w) || 32,
        h: Number(meta.cell?.h) || Number(meta.cell?.w) || 32,
      },
      iso: !!meta.iso,
      groups: normGroups(meta.groups, meta.terrains, meta.registry || {}),
      solid: (Array.isArray(meta.solid) ? meta.solid : []).map(Number).filter((n: number) => (meta.registry || {})[String(n)]),
      worlds: Array.isArray(row.worlds) ? row.worlds : [],
      preview: typeof meta.preview === 'string' ? meta.preview : '',
      ...(meta.about ? {about: meta.about} : {}),
    }
    seenTiles.clear()
    for (const id of Object.keys(tileset.value.registry)) seenTiles.add(id)
    applyBoardMeta(meta.board)
    // Sizes first: placing groups and framing the view both depend on them.
    await loadTileSizes(tileset.value.registry)
    selectedTileId.value = null
    selectedGroupId.value = null
    pendingBuilds.clear()
    tsUndo.length = 0
    tsRedo.length = 0
    syncHistory()
    const restored = restoreViewState()
    if (!restored) zoom.value = autoZoom(tileset.value.cell.w)
    placeUnplaced()
    dirty.value = false
    if (!restored) nextTick(initialView)
    syncBuilders()
    router.replace({query: {id: row.id_string}})
  } catch {
    toast.error(t('p_tilesets_editor.couldNotLoadTileset'))
    if (!tileset.value) openBlank()
  }
}

async function onTilesetSelect(v: string) {
  if (v === tileset.value?.id_string) return
  // Guest tilesets autosave to this browser; only unsaved cloud edits can be lost.
  if (unsavedCloud() && !(await confirmDiscard())) return
  keepLocalEdits()
  if (v === '__new__') {
    await createTileset()
    showSettings.value = true
  } else if (v) {
    loadTileset(v)
  }
}

const showLoad = ref(false)
const browseTilesets = computed(() => {
  if (auth.isLogged) {
    return myTilesets.value.map((ts: any) => ({
      id: ts.id_string, name: ts.name || t('common.untitled'), status: ts.status, updated: ts.updated,
      previewImgs: Object.values(ts.meta?.registry || {}).slice(0, 4).map(s => tileImageUrl(apiBase, s as string)),
    }))
  }
  return localTs.list.value.map(ts => ({
    id: ts.id, name: ts.name || t('common.untitled'), status: 'draft', updated: new Date(ts.created || 0).toISOString(),
    previewImgs: ts.tiles.slice(0, 4).map(x => x.thumb),
  }))
})

function openLoad() {
  if (auth.isLogged) fetchMyTilesets()
  showLoad.value = true
}

function pickLoad(idString: string) {
  showLoad.value = false
  onTilesetSelect(idString)
}

function blankTileset(): TilesetRow {
  return {
    id: 0,
    id_string: '',
    name: t('p_tilesets_editor.myTileset'),
    status: 'draft',
    registry: {},
    groups: [{id: 'g0', name: t('common.tiles'), kind: 'group', tiles: []}],
    solid: [],
    cell: {w: 32, h: 32},
    iso: false,
    worlds: [],
    preview: '',
  }
}

function openBlank() {
  tileset.value = blankTileset()
  applyBoardMeta(null)
  selectedTileIds.value = []
  selectedGroupId.value = null
  pendingBuilds.clear()
  tsUndo.length = 0
  tsRedo.length = 0
  syncHistory()
  const restored = restoreViewState()
  if (!restored) zoom.value = autoZoom(32)
  dirty.value = false
  if (!restored) nextTick(fitView)
  router.replace({query: {}})
}

function serializePends(): Record<string, any> {
  const pends: Record<string, any> = {}
  for (const [gid, p] of pendingBuilds) {
    pends[gid] = {recipe: p.recipe, variants: Object.fromEntries([...p.variants].map(([m, v]) => [String(m), v]))}
  }
  return pends
}

// Said once per visit: an autosave fails again on every edit.
let storageWarned = false
function saveLibState(): boolean {
  if (!tileset.value) return true
  let id = tileset.value.localId
  if (!id) {
    if (!Object.keys(tileset.value.registry).length) return true
    const entry = localTs.create(tileset.value.name || t('common.untitled'))
    id = entry.id
    tileset.value.localId = id
    tileset.value.id_string = id
    router.replace({query: {id}})
  }
  const kept = localTs.saveEditorModel(id, {
    name: tileset.value.name,
    registry: tileset.value.registry,
    groups: tileset.value.groups,
    solid: tileset.value.solid,
    cell: tileset.value.cell,
    iso: tileset.value.iso,
    board: {bg: boardBg.value, grid: boardGrid.value, gridStep: boardGridStep.value, gridStyle: boardGridStyle.value},
    pends: serializePends(),
  })
  if (!kept && !storageWarned) {
    storageWarned = true
    toast.error(t('c_PXEditor.storageFull'), {duration: 15000})
  }
  return kept
}
const debouncedLibSave = debounce(() => {
  // Built borders still have to be turned into tiles: that is Save's job.
  if (saveLibState() && !pendingBuilds.size) dirty.value = false
}, 600)
function autosaveLocal() { debouncedLibSave() }

function migrateLegacyDraft(): string | null {
  if (typeof localStorage === 'undefined') return null
  let saved: any = null
  try { saved = JSON.parse(localStorage.getItem('spa_tileset_draft_v1') || 'null') } catch {  }
  try { localStorage.removeItem('spa_tileset_draft_v1') } catch {  }
  const reg = saved?.tileset?.registry
  if (!reg || !Object.keys(reg).length) return null
  const entry = localTs.create(saved.tileset.name || t('p_tilesets_editor.myTileset'))
  localTs.saveEditorModel(entry.id, {
    registry: reg,
    groups: Array.isArray(saved.tileset.groups) ? saved.tileset.groups : undefined,
    cell: saved.tileset.cell,
    board: saved.board,
    pends: saved.pends,
  })
  return entry.id
}

function openGuestTileset() {
  const migrated = migrateLegacyDraft()
  if (migrated) { loadLocalLibTileset(migrated); return }
  if (localTs.list.value.length) { loadLocalLibTileset(localTs.list.value[0]!.id); return }
  openBlank()
}

// Deep watch, not a JSON.stringify of the whole tileset on every change.
// Signed-in users get null here, so the tileset isn't walked for them at all.
watch(() => auth.isLogged ? null : tileset.value, () => {
  if (!auth.isLogged && dirty.value) autosaveLocal()
}, {deep: true})

async function createTileset() {
  if (!auth.isLogged) {
    const entry = localTs.create(t('p_tilesets_editor.myTileset'))
    loadLocalLibTileset(entry.id)
    return
  }
  try {
    const row = await useNativeFetch<any>('/coloring/tilesets/', {
      method: 'POST',
      body: {name: t('p_tilesets_editor.myTileset'), meta: {registry: {}, groups: [{id: 'g0', name: t('common.tiles'), kind: 'group', tiles: []}]}},
    })
    track('tileset_create', {placement: 'tileset_editor'})
    await loadTileset(row.id_string)
    fetchMyTilesets()
  } catch {
    toast.error(t('p_tilesets_editor.couldNotCreateTileset'))
  }
}

// A step keeps the tileset and the borders built but not saved yet; those
// live outside it and every undo used to throw them away.
interface HistoryStep { ts: string; pends: Map<string, PendingBuild> }
const tsUndo: HistoryStep[] = []
const tsRedo: HistoryStep[] = []
const historyStep = (): HistoryStep => ({ts: JSON.stringify(tileset.value), pends: new Map(pendingBuilds)})
const canUndo = ref(false)
const canRedo = ref(false)

function syncHistory() {
  canUndo.value = tsUndo.length > 0
  canRedo.value = tsRedo.length > 0
}

function commit() {
  if (!tileset.value) return
  tsUndo.push(historyStep())
  if (tsUndo.length > 60) tsUndo.shift()
  tsRedo.length = 0
  syncHistory()
}

function applyHistoryState(s: HistoryStep) {
  // What was edited goes back; which tileset this is, and who sees it, does
  // not: undoing past the first save lost its id, and saving again made a
  // second tileset.
  const {id, id_string, localId, status, worlds} = tileset.value!
  tileset.value = {...JSON.parse(s.ts), id, id_string, localId, status, worlds}
  pendingBuilds.clear()
  for (const [gid, p] of s.pends) pendingBuilds.set(gid, p)
  activeSlot.value = null
  if (selectedTileId.value != null && !tileset.value!.registry[String(selectedTileId.value)]) selectedTileId.value = null
  if (selectedGroupId.value && !tileset.value!.groups.some(g => g.id === selectedGroupId.value)) selectedGroupId.value = null
  dirty.value = true
  scheduleDraw()
}

function undoTs() {
  if (!tsUndo.length || !tileset.value) return
  tsRedo.push(historyStep())
  applyHistoryState(tsUndo.pop()!)
  syncHistory()
}

function redoTs() {
  if (!tsRedo.length || !tileset.value) return
  tsUndo.push(historyStep())
  applyHistoryState(tsRedo.pop()!)
  syncHistory()
}

async function save() {
  if (!tileset.value || saving.value) return
  if (tileset.value.localId || !auth.isLogged) {
    await materializePendingBuilds()
    storageWarned = false
    if (!saveLibState()) return
    dirty.value = false
    // Signed in, but the upload was cut off earlier: carry on with it.
    if (auth.isLogged && tileset.value.localId) {
      saving.value = true
      const moved = await uploadLocal(tileset.value.localId).finally(() => { saving.value = false })
      if (!moved) return
      await loadTileset(moved)
      toast.success(t('p_tilesets_editor.tilesetSaved'))
      return
    }
    toast.success(t('p_tilesets_editor.savedInBrowser'))
    return
  }
  saving.value = true
  try {
    if (!tileset.value.id_string) {
      const t = await useNativeFetch<any>('/coloring/tilesets/', {
        method: 'POST',
        body: {name: tileset.value.name, meta: {registry: {}, groups: []}},
      })
      track('tileset_create', {placement: 'tileset_editor'})
      tileset.value.id = t.id
      tileset.value.id_string = t.id_string
      router.replace({query: {id: t.id_string}})
      fetchMyTilesets()
    } else {
      const now = await useNativeFetch<any>(`/coloring/tilesets/${tileset.value.id_string}/`)
      adoptTiles(Object.entries(now.meta?.registry || {}) as [string, string][])
    }
    await materializePendingBuilds()
    await useNativeFetch(`/coloring/tilesets/${tileset.value.id_string}/`, {
      method: 'PATCH',
      body: {
        name: tileset.value.name,
        status: tileset.value.status,
        meta: {
          registry: tileset.value.registry,
          cell: tileset.value.cell,
          iso: tileset.value.iso,
          groups: tileset.value.groups,
          terrains: terrains.value,
          solid: tileset.value.solid,
          preview: tileset.value.preview,
          ...(tileset.value.about ? {about: tileset.value.about} : {}),
          board: {
            bg: boardBg.value,
            grid: boardGrid.value,
            gridStep: boardGridStep.value,
            gridStyle: boardGridStyle.value,
          },
        },
      },
    })
    for (const id of Object.keys(tileset.value.registry)) seenTiles.add(id)
    dirty.value = false
    toast.success(t('p_tilesets_editor.tilesetSaved'))
  } catch {
    toast.error(t('p_tilesets_editor.couldNotSaveTileset'))
  } finally {
    saving.value = false
  }
}

// On to the map with these tiles in hand: this tileset's own map if it has
// one, else whatever map is open there.
async function paintMap() {
  if (!tileset.value) return
  if (dirty.value || pendingBuilds.size || !tileset.value.id_string) {
    await save()
    if (dirty.value) return
  }
  track('tileset_use', {to: 'tilemap'})
  const map = tileset.value.worlds[0]?.id_string
  navigateTo(localePath({path: '/tilemaps/editor', query: map ? {world: map} : {tileset: tileset.value.id_string}}))
}

// Publish: the same form and title rule as the pixel editor. A guest signs
// in first; their browser tilesets move to the cloud on sign-in.
const loginModal = useLoginModal()
const showPublish = ref(false)
function openPublish() {
  if (!auth.isLogged) { loginModal.show(); return }
  showPublish.value = true
}
async function onPublish(v: { name: string, isPublic: boolean }) {
  if (!tileset.value) return
  tileset.value.name = v.name
  tileset.value.status = v.isPublic ? 'public' : 'private'
  dirty.value = true
  await save()
  if (!dirty.value) showPublish.value = false
}

const ZMIN = 0.25
const ZMAX = 8

function stepZoom(z: number, dir: 1 | -1) {
  if (dir > 0) return z >= 1 ? Math.floor(z) + 1 : 1 / (Math.round(1 / z) - 1)
  return z > 1 ? Math.ceil(z) - 1 : 1 / (Math.round(1 / z) + 1)
}
const zoom = ref(2)

function autoZoom(w: number) {
  return w <= 12 ? 4 : w <= 20 ? 3 : w <= 36 ? 2 : 1
}

function stageCenter() {
  const el = stageEl.value
  return el ? {x: el.clientWidth / 2, y: el.clientHeight / 2} : {x: 0, y: 0}
}

function zoomIn() {
  const c = stageCenter()
  setZoomAnchored(stepZoom(zoom.value, 1), c.x, c.y)
}

function zoomOut() {
  const c = stageCenter()
  setZoomAnchored(stepZoom(zoom.value, -1), c.x, c.y)
}

function contentBBox() {
  const ts = tileset.value
  if (!ts?.groups.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const g of ts.groups) {
    const s = groupSizeNative(g)
    minX = Math.min(minX, g.x ?? 0)
    minY = Math.min(minY, g.y ?? 0)
    maxX = Math.max(maxX, (g.x ?? 0) + s.w)
    maxY = Math.max(maxY, (g.y ?? 0) + s.h)
  }
  return {minX, minY, maxX, maxY}
}

/** Bring a group into view at a size you can work at. Picked from the list it
 * could be anywhere on a board of thirty-odd groups, and selecting it used to
 * only change its outline colour. Zoom stays on the editor's own steps
 * (whole numbers, or 1/n below 1) so pixels stay square, and never past 4x:
 * three tiles filling the board are no easier to work with. */
function focusGroup(gid: string) {
  const el = stageEl.value
  const g = tileset.value?.groups.find(x => x.id === gid)
  if (!el || !g) return
  const L = g.kind === 'group' ? layoutGroupTiles(g) : null
  const s = L ? {w: L.w, h: L.h} : groupSizeNative(g)
  const x0 = (g.x ?? 0) + (L?.minX ?? 0)
  const y0 = (g.y ?? 0) + (L?.minY ?? 0)
  const pad = 48
  const fit = Math.min((el.clientWidth - pad * 2) / s.w, (el.clientHeight - pad * 2 - HEAD_H) / s.h)
  const stepped = fit >= 1 ? Math.floor(fit) : 1 / Math.ceil(1 / fit)
  zoom.value = Math.max(ZMIN, Math.min(4, stepped))
  const z = zoom.value
  cam.value = {
    x: Math.round(el.clientWidth / 2 - (x0 + s.w / 2) * z),
    y: Math.round(el.clientHeight / 2 - (y0 + s.h / 2) * z + HEAD_H / 2),
  }
  scheduleDraw()
}

/** First view of a tileset nobody has looked at here before: the whole board
 * when it fits at a working zoom, else its first group — a whole big board at
 * a quarter scale is a field of specks, and no place to start. */
function initialView() {
  const el = stageEl.value
  const box = contentBBox()
  const g0 = tileset.value?.groups[0]
  if (!el || !box || !g0) return fitView()
  const z = zoom.value
  const fits = (box.maxX - box.minX) * z <= el.clientWidth && (box.maxY - box.minY) * z <= el.clientHeight
  if (fits) fitView()
  else focusGroup(g0.id)
}

function fitView() {
  const el = stageEl.value
  if (!el) return
  const box = contentBBox()
  if (!box) {
    cam.value = {x: 48, y: 56}
    return
  }
  const z = zoom.value
  cam.value = {
    x: Math.round(el.clientWidth / 2 - ((box.minX + box.maxX) / 2) * z),
    y: Math.round(el.clientHeight / 2 - ((box.minY + box.maxY) / 2) * z),
  }
}

function fitAll() {
  const el = stageEl.value
  const box = contentBBox()
  if (!el || !box) { fitView(); return }
  const wWorld = box.maxX - box.minX
  const hWorld = box.maxY - box.minY
  const pad = 64
  let z = Math.min((el.clientWidth - pad) / wWorld, (el.clientHeight - pad) / hWorld)
  z = z >= 1 ? Math.floor(z) : z
  z = Math.max(ZMIN, Math.min(ZMAX, z))
  if (!isFinite(z) || z <= 0) z = 1
  zoom.value = z
  const cx = (box.minX + box.maxX) / 2
  const cy = (box.minY + box.maxY) / 2
  cam.value = {
    x: Math.round(el.clientWidth / 2 - cx * z),
    y: Math.round(el.clientHeight / 2 - cy * z),
  }
}

const stageEl = ref<HTMLElement | null>(null)

// K3 "pixel windows", as the pixel editor: the board fills the desk and the
// groups list floats over it as a window that drags, folds to a chip and
// resizes (useK3Desk). Desks from 640px (as the tilemap editor) open it
// top-left; narrower ones fold it to a chip so the board keeps the screen.
const deskEl = ref<HTMLElement | null>(null)
const k3desk = provideK3Desk(deskEl, (desk) => {
  const G = 8
  const CHIP = 44
  return desk.w >= 640
      ? {'ts-groups': {x: G, y: G, w: 220}}
      : {'ts-groups': {x: desk.w - G - CHIP, y: G, folded: true}}
}, (id, el) => id === 'ts-groups'
    ? {x: 16, y: (el.querySelector('.tsx-group-row') as HTMLElement | null)?.offsetHeight || 32}
    : {x: 16, y: 16})

// Modals and menus take the K3 skin too (k3-editor.css).
onMounted(() => document.documentElement.classList.add('k3-editor'))
onBeforeUnmount(() => document.documentElement.classList.remove('k3-editor'))
let pan: { x: number; y: number; sl: number; st: number; id: number } | null = null
const panned = ref(false)

const cam = ref({x: 48, y: 56})

function stageDown(e: PointerEvent) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if ((e.target as HTMLElement).closest('button, a, input, select')) return
  const el = stageEl.value
  if (!el) return
  pan = {x: e.clientX, y: e.clientY, sl: cam.value.x, st: cam.value.y, id: e.pointerId}
  panned.value = false
}

function stageMove(e: PointerEvent) {
  const el = stageEl.value
  if (!pan || !el) return
  const dx = e.clientX - pan.x
  const dy = e.clientY - pan.y
  if (!panned.value && Math.hypot(dx, dy) > 4) {
    panned.value = true
    el.setPointerCapture?.(pan.id)
  }
  if (panned.value) {
    cam.value = {x: pan.sl + dx, y: pan.st + dy}
  }
}

function stageUp() {
  pan = null
}

function stageClickCapture(e: MouseEvent) {
  if (!panned.value) return
  e.stopPropagation()
  e.preventDefault()
  panned.value = false
}

function setZoomAnchored(nz: number, ax: number, ay: number) {
  nz = Math.max(ZMIN, Math.min(ZMAX, nz))
  if (nz === zoom.value) return
  const f = nz / zoom.value
  cam.value = {x: ax - (ax - cam.value.x) * f, y: ay - (ay - cam.value.y) * f}
  zoom.value = nz
}

// Two fingers on the desk pinch to zoom and drag to pan, the way the tilemap
// does; one finger keeps its jobs (pan the desk, drag a tile or a group).
// Seen in the capture phase so a press the board already started is
// dropped the moment the second finger lands.
const touches = new Map<number, { x: number; y: number }>()
let pinch: { dist: number; zoom: number; wx: number; wy: number; mx: number; my: number } | null = null

function touchMid() {
  const [a, b] = [...touches.values()]
  return {x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2, dist: Math.hypot(a!.x - b!.x, a!.y - b!.y)}
}

function stageLocal(x: number, y: number) {
  const r = stageEl.value!.getBoundingClientRect()
  return {x: x - r.left, y: y - r.top}
}

function pinchDown(e: PointerEvent) {
  if (e.pointerType !== 'touch' || !stageEl.value) return
  touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
  if (touches.size !== 2) return
  const m = touchMid()
  const p = stageLocal(m.x, m.y)
  pinch = {dist: m.dist || 1, zoom: zoom.value, wx: (p.x - cam.value.x) / zoom.value, wy: (p.y - cam.value.y) / zoom.value, mx: p.x, my: p.y}
  pan = null
  press = null
  boardDrag.value = null
  panned.value = true
  e.stopPropagation()
}

function pinchMove(e: PointerEvent) {
  if (!touches.has(e.pointerId)) return
  touches.set(e.pointerId, {x: e.clientX, y: e.clientY})
  if (!pinch || touches.size < 2) return
  e.stopPropagation()
  const m = touchMid()
  const p = stageLocal(m.x, m.y)
  const nz = Math.max(ZMIN, Math.min(ZMAX, pinch.zoom * (m.dist / pinch.dist)))
  zoom.value = nz
  cam.value = {x: p.x - pinch.wx * nz, y: p.y - pinch.wy * nz}
  pinch.mx = p.x
  pinch.my = p.y
}

function pinchUp(e: PointerEvent) {
  if (!touches.delete(e.pointerId) || !pinch || touches.size >= 2) return
  // Land on a step the zoom buttons use, so pixels stay whole -- about
  // where the fingers were, so the snap does not jump.
  const z = zoom.value
  setZoomAnchored(z >= 1 ? Math.round(z) : 1 / Math.round(1 / z), pinch.mx, pinch.my)
  pinch = null
  e.stopPropagation()
}

let wheelAcc = 0
function onStageWheel(e: WheelEvent) {
  const el = stageEl.value
  if (!el) return
  e.preventDefault()
  if (e.ctrlKey || e.metaKey) {
    wheelAcc += e.deltaY
    if (Math.abs(wheelAcc) < 24) return
    const dir = wheelAcc < 0 ? 1 : -1
    wheelAcc = 0
    const rect = el.getBoundingClientRect()
    setZoomAnchored(stepZoom(zoom.value, dir as 1 | -1), e.clientX - rect.left, e.clientY - rect.top)
  } else {
    cam.value = {x: cam.value.x - e.deltaX, y: cam.value.y - e.deltaY}
  }
}

const cellPx = computed(() => ({
  w: (tileset.value?.cell.w || 32) * zoom.value,
  h: (tileset.value?.cell.h || 32) * zoom.value,
}))

const plainGroups = computed(() => tileset.value?.groups.filter(g => g.kind === 'group') ?? [])
const terrainGroups = computed(() => tileset.value?.groups.filter(g => g.kind === 'terrain') ?? [])

const terrains = computed<Terrain[]>(() =>
    terrainGroups.value.map(g => ({
      id: g.id, name: g.name, type: g.type || 'wang16', map: {...(g.map || {})},
      ...(g.relations ? {relations: {connects: [...g.relations.connects], priority: g.relations.priority}} : {}),
    })),
)

const sheetCols = computed(() => sheetColumns(plainGroups.value))

// Every tile's size, read from the API when the tileset opens. The layout
// used to learn sizes from the images as they arrived, so a big tileset was
// laid out with every tile one cell wide and then grew into its neighbours
// as the art came in; and it needed every image just to know where things
// go. Plain Map, outside Vue: it is read per tile, per frame.
const tileSizes = new Map<string, { w: number; h: number }>()

async function loadTileSizes(registry: Record<string, string>) {
  const ids = Object.keys(registry).map(Number).filter(id => !tileSizes.has(registry[String(id)]!))
  const CHUNK = 400
  const ask = async (chunk: number[], user?: string) => {
    const seen = new Set<number>()
    try {
      const res = await useNativeFetch<{ results: any[] }>('/coloring/shared-pages/', {
        params: {ids: chunk.join(','), page_size: chunk.length, ...(user ? {user} : {})},
      })
      for (const p of res?.results || []) {
        const w = Number(p.width), h = Number(p.height)
        if (p.id_string && w > 0 && h > 0) tileSizes.set(String(p.id_string), {w, h})
        seen.add(Number(p.id))
      }
    } catch { /* sizes then come from the images, as before */ }
    return seen
  }
  const me = auth.logged?.username
  const work: Promise<void>[] = []
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK)
    work.push((async () => {
      // Tiles are mostly the owner's drafts, which list only when the owner
      // asks for their own; public art from others lists for anyone.
      const seen = me ? await ask(chunk, me) : new Set<number>()
      const rest = chunk.filter(id => !seen.has(id))
      if (rest.length) await ask(rest)
    })())
  }
  await Promise.all(work)
}

const sheetSource = computed<SheetSource>(() => ({
  cell: tileset.value?.cell || {w: 32, h: 32},
  // Raw, not the reactive proxy: this runs for every tile on every frame.
  slugOf: (id: number) => (tileset.value ? toRaw(tileset.value).registry[String(id)] : null) || null,
  sizeOf: (slug: string | null) => {
    if (!slug) return null
    const img = imgCache.get(slug)
    return img ? {w: img.naturalWidth, h: img.naturalHeight} : (tileSizes.get(slug) || null)
  },
}))

function layoutGroupTiles(g: TileGroup) {
  return layoutGroup(g, sheetCols.value, sheetSource.value)
}

const exporting = ref(false)

// What exported files are called. A guest's set has no slug of its own, only
// `local:<uuid>`, and a colon is not allowed in a Windows file name or a
// Godot resource path.
const exportBase = computed(() => {
  const ts = tileset.value
  if (ts?.id_string && !ts.id_string.startsWith('local:')) return ts.id_string
  return (ts?.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tileset'
})

const exportGroups = computed(() => {
  const ts = tileset.value
  if (!ts) return []
  return activeGroup.value ? [activeGroup.value] : ts.groups
})

const exportSuffix = computed(() =>
    activeGroup.value ? `_${activeGroup.value.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || activeGroup.value.id}` : '',
)

async function buildExport(groups: TileGroup[]) {
  const ts = tileset.value!
  const slugs = [...new Set(Object.values(ts.registry))]
  await Promise.all(slugs.map(s => new Promise<void>((resolve) => {
    if (imgCache.get(s)) return resolve()
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      imgCache.set(s, img)
      resolve()
    }
    img.onerror = () => resolve()
    img.src = tileSrc(s)
  })))
  return buildSheet(groups, sheetSource.value)
}

async function renderSheet(L: Awaited<ReturnType<typeof buildExport>>) {
  const cv = document.createElement('canvas')
  cv.width = L.w
  cv.height = L.h
  const ctx = cv.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  for (const b of L.blocks) {
    const img = b.slug ? imgCache.get(b.slug) : null
    if (!img) continue
    const scale = Math.min(b.w / img.naturalWidth, b.h / img.naturalHeight, 1)
    const dw = Math.max(1, Math.round(img.naturalWidth * scale))
    const dh = Math.max(1, Math.round(img.naturalHeight * scale))
    ctx.drawImage(img, b.x + Math.floor((b.w - dw) / 2), b.y + Math.floor((b.h - dh) / 2), dw, dh)
  }
  return await new Promise<Blob | null>(r => cv.toBlob(r, 'image/png'))
}

async function exportPNG() {
  const ts = tileset.value
  if (!ts || !tiles.value.length || exporting.value) return
  exporting.value = true
  try {
    const {w, h} = ts.cell
    const L = await buildExport(exportGroups.value)
    if (!L.blocks.length) {
      toast.error(t('p_tilesets_editor.nothingToExportGroup'))
      return
    }
    const blob = await renderSheet(L)
    if (!blob) throw new Error('no blob')
    downloadBlob(blob, `${exportBase.value}${exportSuffix.value}_tileset_${w}x${h}.png`)
    track('tool_export', {placement: 'tileset_editor', format: 'png'})
  } catch {
    toast.error(t('p_tilesets_editor.couldNotExportTilesFailed'))
  } finally {
    exporting.value = false
  }
}

async function exportJSON() {
  const ts = tileset.value
  if (!ts || !tiles.value.length || exporting.value) return
  exporting.value = true
  try {
    const {w, h} = ts.cell
    const groups = exportGroups.value
    const L = await buildExport(groups)
    const sidecar = tilesetSidecar(L, groups, {
      name: ts.name,
      id_string: ts.id_string,
      scope: activeGroup.value ? activeGroup.value.name : 'all',
      image: `${exportBase.value}${exportSuffix.value}_tileset_${w}x${h}.png`,
      cell: {w, h},
    })
    downloadBlob(
        new Blob([JSON.stringify(sidecar, null, 2)], {type: 'application/json'}),
        `${exportBase.value}${exportSuffix.value}_tileset.json`,
    )
    track('tool_export', {placement: 'tileset_editor', format: 'json'})
  } catch {
    toast.error(t('p_tilesets_editor.couldNotExport'))
  } finally {
    exporting.value = false
  }
}

function engineReadme(kind: 'godot' | 'tiled', name: string, base: string, image: string, iso = false) {
  const head = `${name} — tileset for ${kind === 'godot' ? 'Godot 4' : 'Tiled'}\nMade with SimplePixelArt — https://simplepixelart.com/tilesets/editor\n`
  return kind === 'godot'
      ? `${head}
1. Copy ${base}.tres and ${iso ? 'every PNG' : image} into your Godot 4 project, in the same folder.
2. Open ${base}.tres — the atlas and the terrain sets are already filled in.
3. Add a TileMapLayer node, assign this TileSet, then paint from the Terrains tab.

Terrains built as "wang16" use Match Sides; "blob47" ones use Match Corners and Sides;
"corner16" ones use Match Corners. Solid tiles carry a collision box on physics layer 0,
and animated tiles play from ${iso ? 'the PNGs with "anim" in their name' : `${base}_anim.png (atlas source 1)`}.
Move the files apart and Godot will ask you to re-point the texture.
`
      : `${head}
1. Keep ${base}.tsx and ${image} in the same folder.
2. In Tiled: Map > Add External Tileset… and pick ${base}.tsx
3. Each terrain is a Wang set — paint with the Terrain Brush (U).
Solid tiles carry a collision box. Animated tiles ship as stills here — the Godot
export plays them.
`
}

const {load: loadTileAnims} = useTileAnims()

async function exportEngine(kind: 'godot' | 'tiled') {
  const ts = tileset.value
  if (!ts || !tiles.value.length || exporting.value) return
  exporting.value = true
  try {
    const {w, h} = ts.cell
    const groups = exportGroups.value
    await buildExport(groups)                     // loads every tile's image
    const base = `${exportBase.value}${exportSuffix.value}_tileset`
    const image = `${base}_${w}x${h}.png`
    // Godot plays animated tiles from their own atlas; Tiled gets the stills.
    const ids = groups.flatMap(g => g.kind === 'group' ? g.tiles : Object.values(g.map || {}).map(Number))
    const anims = kind === 'godot' ? await loadTileAnims(ids) : new Map()
    if (kind === 'godot' && ts.iso) {
      const pack = packIsoTileset({
        name: ts.name, base, cell: ts.cell, groups, solid: new Set(ts.solid), anims,
        imageOf: id => imgCache.get(ts.registry[String(id)] || ''),
      })
      if (!pack.images.length) {
        toast.error(t('p_tilesets_editor.nothingToExportGroup'))
        return
      }
      const text = new TextEncoder()
      const out = [{name: `${base}.tres`, data: text.encode(pack.tres)}]
      for (const im of pack.images) out.push({name: im.name, data: await canvasBytes(im.canvas)})
      out.push({name: 'README.txt', data: text.encode(engineReadme(kind, ts.name, base, image, true))})
      downloadBlob(createZip(out), `${base}_${kind}.zip`)
      track('tool_export', {placement: 'tileset_editor', format: kind})
      return
    }
    const pack = packTileset({
      name: ts.name, image, animImage: `${base}_anim.png`, groups, src: sheetSource.value,
      imageOf: slug => imgCache.get(slug) || null, solid: new Set(ts.solid), anims,
    })
    if (!pack.sheet.blocks.length) {
      toast.error(t('p_tilesets_editor.nothingToExportGroup'))
      return
    }
    const enc = new TextEncoder()
    const files = [{name: image, data: await canvasBytes(pack.canvas)}]
    if (pack.animCanvas) files.push({name: `${base}_anim.png`, data: await canvasBytes(pack.animCanvas)})
    let skipped = 0
    if (kind === 'godot') {
      const out = buildGodotTileSet(pack.engine)
      skipped = out.skipped
      files.push({name: `${base}.tres`, data: enc.encode(out.text)})
    } else {
      files.push({name: `${base}.tsx`, data: enc.encode(buildTiledTileset(pack.engine))})
    }
    files.push({name: 'README.txt', data: enc.encode(engineReadme(kind, ts.name, base, image))})
    downloadBlob(createZip(files), `${base}_${kind}.zip`)
    track('tool_export', {placement: 'tileset_editor', format: kind})
    if (skipped) toast.warning(t('p_tilesets_editor.overlappingLeftOut', {count: skipped}, skipped))
  } catch {
    toast.error(t('p_tilesets_editor.couldNotExport'))
  } finally {
    exporting.value = false
  }
}

const selectedTileIds = ref<number[]>([])

const selectedTileId = computed<number | null>({
  get: () => selectedTileIds.value.length ? selectedTileIds.value[selectedTileIds.value.length - 1]! : null,
  set: (v) => { selectedTileIds.value = v == null ? [] : [v] },
})

const selectedTile = computed(() =>
    selectedTileId.value != null
        ? tiles.value.find(t => t.id === selectedTileId.value) || null
        : null,
)

// Collision: a tile is solid or it is not — the whole tile blocks. That is
// what a top-down map needs from a tileset; shaped collision stays a job for
// the engine.
const solidSet = computed(() => new Set(tileset.value?.solid || []))
const selectionSolid = computed(() =>
    selectedTileIds.value.length > 0 && selectedTileIds.value.every(id => solidSet.value.has(id)))

function toggleSolid() {
  const ts = tileset.value
  if (!ts || !selectedTileIds.value.length) return
  commit()
  const on = !selectionSolid.value
  const set = new Set(ts.solid)
  for (const id of selectedTileIds.value) on ? set.add(id) : set.delete(id)
  ts.solid = [...set]
  dirty.value = true
  scheduleDraw()
}

let hatchPattern: CanvasPattern | null = null
function hatch(ctx: CanvasRenderingContext2D) {
  if (hatchPattern) return hatchPattern
  const c = document.createElement('canvas')
  c.width = c.height = 6
  const x = c.getContext('2d')!
  x.strokeStyle = 'rgba(239, 68, 68, 0.75)'
  x.lineWidth = 1
  x.beginPath()
  x.moveTo(0, 6); x.lineTo(6, 0)
  x.stroke()
  hatchPattern = ctx.createPattern(c, 'repeat')
  return hatchPattern
}

/** Mark a solid tile on the board: red hatching and a red edge. */
function markSolid(ctx: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }) {
  const pat = hatch(ctx)
  if (pat) {
    ctx.fillStyle = pat
    ctx.fillRect(r.x, r.y, r.w, r.h)
  }
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)'
  ctx.lineWidth = 1
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1)
}

function isTileSelected(id: number) {
  return selectedTileIds.value.includes(id)
}

function selectTile(id: number, additive = false) {
  if (additive) {
    selectedTileIds.value = isTileSelected(id)
        ? selectedTileIds.value.filter(x => x !== id)
        : [...selectedTileIds.value, id]
    return
  }
  selectedTileIds.value = (selectedTileIds.value.length === 1 && selectedTileIds.value[0] === id) ? [] : [id]
}

function deleteSelectedTiles() {
  if (!selectedTileIds.value.length) return
  commit()
  const n = selectedTileIds.value.length
  for (const id of [...selectedTileIds.value]) removeTileById(id)
  selectedTileIds.value = []
  dirty.value = true
  toast.success(t('p_tilesets_editor.removedNTiles', {count: n}, n))
}

function onKeydown(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
  const mod = e.metaKey || e.ctrlKey
  const key = e.key.toLowerCase()
  if (mod && key === 's' && !e.shiftKey && !e.altKey) {
    e.preventDefault()
    if (dirty.value) save()
    return
  }
  if (mod && key === 'y' && !typing) {
    e.preventDefault()
    redoTs()
    return
  }
  if (mod && key === 'z') {
    if (typing) return
    e.preventDefault()
    e.shiftKey ? redoTs() : undoTs()
    return
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && !showAdd.value && !showBuild.value && !showSettings.value && !showRelations.value && !showPainter.value) {
    if (activeSlot.value) {
      e.preventDefault()
      clearActiveSlot()
    } else if (selectedTileIds.value.length) {
      e.preventDefault()
      deleteSelectedTiles()
    }
    return
  }
  if (e.key !== 'Escape') return
  if (showPainter.value) showPainter.value = false
  else if (showRelations.value) showRelations.value = false
  else if (showBuild.value) showBuild.value = false
  else if (showAdd.value) showAdd.value = false
  else if (activeSlot.value) activeSlot.value = null
  else {
    selectedTileIds.value = []
    selectedGroupId.value = null
  }
}

useSettledResize(stageEl, () => scheduleDraw())

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  if (rafId) cancelAnimationFrame(rafId)
})

function removeTileById(id: number) {
  if (!tileset.value) return
  delete tileset.value.registry[String(id)]
  tileset.value.solid = tileset.value.solid.filter(x => x !== id)
  for (const g of tileset.value.groups) {
    if (g.kind === 'group') {
      delete g.weights?.[String(id)]
      g.tiles = g.tiles.filter(t => t !== id)
      delete g.pos?.[String(id)]
    } else if (g.map) {
      for (const [m, tid] of Object.entries(g.map)) {
        if (tid === id) delete g.map[m]
      }
    }
  }
  if (selectedTileId.value === id) selectedTileId.value = null
}

function inTileset(id: number) {
  return !!tileset.value?.registry[String(id)]
}

function setCell(px: number) {
  if (!tileset.value) return
  commit()
  tileset.value.cell = {w: px, h: px}
  dirty.value = true
}

function setCellDim(field: 'w' | 'h', v: number) {
  if (!tileset.value) return
  commit()
  const n = Math.max(4, Math.min(256, Math.round(v) || 32))
  tileset.value.cell = {...tileset.value.cell, [field]: n}
  dirty.value = true
}

function addGroup(kind: 'group' | 'terrain') {
  const ts = tileset.value
  if (!ts) return
  commit()
  const id = `${kind === 'terrain' ? 't' : 'g'}${Date.now().toString(36)}`
  const n = ts.groups.filter(g => g.kind === kind).length + 1
  const bottom = ts.groups.length
      ? Math.max(...ts.groups.map(g => (g.y ?? 0) + groupSizeNative(g).h))
      : 0
  const pos = {x: 0, y: ts.groups.length ? bottom + GAP_N + Math.ceil(HEAD_H / zoom.value) : 0}
  ts.groups.push(kind === 'terrain'
      ? {id, name: t('p_tilesets_editor.terrainN', {n}), kind, tiles: [], map: {}, ...pos}
      : {id, name: t('p_tilesets_editor.groupN', {n}), kind, tiles: [], ...pos})
  selectedGroupId.value = id
  selectedTileId.value = null
  dirty.value = true
}

function removeGroup(gid: string) {
  const ts = tileset.value
  if (!ts) return
  const g = ts.groups.find(x => x.id === gid)
  if (!g) return
  const other = ts.groups.find(x => x.kind === 'group' && x.id !== gid)
  if (g.kind === 'group' && !other) return
  commit()
  if (g.kind === 'group' && other) {
    other.tiles.push(...g.tiles)
  }
  ts.groups = ts.groups.filter(x => x.id !== gid)
  for (const x of ts.groups) {
    if (x.relations?.connects.includes(gid)) {
      x.relations.connects = x.relations.connects.filter(id => id !== gid)
      tidyRelations(x)
    }
  }
  if (selectedGroupId.value === gid) selectedGroupId.value = null
  dirty.value = true
}

function toggleTerrainType(g: TileGroup) {
  if (g.kind !== 'terrain') return
  commit()
  // Cycles Wang 16 -> Blob 47 -> Corner 16. Slots that do not exist in the
  // new type go; the rest stay, so a mis-click is one more click to undo.
  g.type = g.type === 'wang16' || !g.type ? 'blob47' : g.type === 'blob47' ? 'corner16' : 'wang16'
  if (g.type !== 'blob47' && g.map) {
    for (const m of Object.keys(g.map)) {
      if (Number(m) > 15 || (g.type === 'corner16' && Number(m) === 0)) delete g.map[m]
    }
  }
  dirty.value = true
}

function toggleRandom(g: TileGroup) {
  if (g.kind !== 'group') return
  commit()
  g.random = !g.random
  dirty.value = true
}

const selectedWeight = computed(() => {
  const g = activeGroup.value
  const id = selectedTileId.value
  if (!g || g.kind !== 'group' || id == null) return 1
  return Math.max(1, Number(g.weights?.[String(id)]) || 1)
})

function bumpWeight(delta: number) {
  const g = activeGroup.value
  const id = selectedTileId.value
  if (!g || g.kind !== 'group' || id == null) return
  const next = Math.max(1, Math.min(9, selectedWeight.value + delta))
  if (next === selectedWeight.value) return
  commit()
  const w = g.weights || (g.weights = {})
  if (next <= 1) delete w[String(id)]
  else w[String(id)] = next
  dirty.value = true
  scheduleDraw()
}

const showRelations = ref(false)

const otherTerrains = computed(() =>
    terrainGroups.value.filter(g => g.id !== activeGroup.value?.id))

function isConnected(g: TileGroup, otherId: string) {
  return !!g.relations?.connects.includes(otherId)
}

function tidyRelations(g: TileGroup) {
  if (g.relations && !g.relations.connects.length && !g.relations.priority) delete g.relations
}

function toggleConnect(g: TileGroup, otherId: string) {
  if (g.kind !== 'terrain') return
  commit()
  const rel = g.relations || (g.relations = {connects: [], priority: 0})
  const i = rel.connects.indexOf(otherId)
  if (i >= 0) rel.connects.splice(i, 1)
  else rel.connects.push(otherId)
  tidyRelations(g)
  dirty.value = true
}

const groupPriority = (g: TileGroup) => Number(g.relations?.priority) || 0

function bumpPriority(g: TileGroup, delta: number) {
  if (g.kind !== 'terrain') return
  const next = Math.max(0, Math.min(9, groupPriority(g) + delta))
  if (next === groupPriority(g)) return
  commit()
  const rel = g.relations || (g.relations = {connects: [], priority: 0})
  rel.priority = next
  tidyRelations(g)
  dirty.value = true
}

function fillTerrainFromSelected(g: TileGroup) {
  if (g.kind !== 'terrain' || selectedTileId.value == null) return
  if (!terrainSlots(g).some(mask => !g.map?.[String(mask)])) return
  commit()
  const map = g.map || (g.map = {})
  let n = 0
  for (const mask of terrainSlots(g)) {
    if (!map[String(mask)]) {
      map[String(mask)] = selectedTileId.value
      n++
    }
  }
  if (n) {
    dirty.value = true
    toast.success(t('p_tilesets_editor.filledNSlots', {count: n}, n))
  }
}

const showBuild = ref(false)
const building = ref(false)
const buildProgress = ref('')
const buildStyle = ref<'auto' | 'edge' | 'fill'>('auto')
const buildAdvanced = ref(false)
const defaultBuildStyle = () => (tileset.value?.iso ? 'fill' : 'auto')
function toggleBuildAdvanced() {
  buildAdvanced.value = !buildAdvanced.value
  if (!buildAdvanced.value) buildStyle.value = defaultBuildStyle()
}
const buildDepth = ref(2)
const buildMode = ref<'darken' | 'lighten'>('darken')
const buildRounded = ref(true)
const buildDither = ref(true)
const buildBaseId = ref<number | null>(null)
const buildEdgeId = ref<number | null>(null)
const buildCornerId = ref<number | null>(null)
const buildUnderId = ref<number | null>(null)
const buildInnerId = ref<number | null>(null)
const buildCut = ref(0)
const BUILD_SIDES = ['n', 'e', 's', 'w'] as const
type BuildSide = typeof BUILD_SIDES[number]
const buildSideIds = reactive<Record<BuildSide, number | null>>({n: null, e: null, s: null, w: null})
const buildVarIds = ref<number[]>([])

interface ArtData { colors: string[]; grid: Record<string, number>; w: number; h: number; updated?: string }

const buildBase = ref<ArtData | null>(null)
const buildEdge = ref<ArtData | null>(null)
const buildCorner = ref<ArtData | null>(null)
const buildUnder = ref<ArtData | null>(null)
const buildInner = ref<ArtData | null>(null)
const buildSideArts = reactive<Record<BuildSide, ArtData | null>>({n: null, e: null, s: null, w: null})
const buildVarArts = ref<ArtData[]>([])

const buildTarget = ref<'base' | 'edge' | 'corner' | 'under' | 'inner' | 'vars' | `side-${BuildSide}`>('base')
const buildSlugs = reactive<Record<number, string>>({})
const buildQuery = ref('')
const buildResults = ref<SharedPage[]>([])
const buildSearching = ref(false)
const buildPage = ref(1)
const buildPages = ref(1)

function slugOf(id: number | null | undefined): string | null {
  if (id == null) return null
  return tileset.value?.registry[String(id)] || buildSlugs[id] || null
}

async function buildSearch(page = 1) {
  buildSearching.value = true
  try {
    const res = await useNativeFetch<any>('/coloring/shared-pages/', {
      params: {status: 'public', has_pages: 1, page_size: 18, page, search: buildQuery.value.trim() || undefined},
    })
    buildResults.value = Array.isArray(res.results) ? res.results.filter((r: any) => r?.id_string) : []
    buildPage.value = page
    buildPages.value = Math.max(1, Number(res.num_pages) || 1)
    for (const r of buildResults.value) buildSlugs[Number(r.id)] = r.id_string
  } catch {
    buildResults.value = []
  } finally {
    buildSearching.value = false
  }
}
const debouncedBuildSearch = debounce(() => buildSearch(1), 350)

const buildGridItems = computed(() => {
  const pub = buildResults.value.map(r => ({id: Number(r.id), id_string: r.id_string}))
  if (buildQuery.value.trim() || buildPage.value > 1) return pub
  const seen = new Set(tiles.value.map(t => t.id))
  return [...tiles.value, ...pub.filter(p => !seen.has(p.id))]
})

const BUILD_TARGET_REFS = {
  base: buildBaseId, edge: buildEdgeId, corner: buildCornerId,
  under: buildUnderId, inner: buildInnerId,
} as const

const buildSlotDefs = computed(() => {
  const defs: { key: string; label: string; id: number | null; title: string }[] = [
    {key: 'base', label: t('p_tilesets_editor.slotBase'), id: buildBaseId.value, title: t('p_tilesets_editor.slotBaseHint')},
  ]
  if (buildStyle.value === 'fill') return defs
  defs.push({key: 'under', label: t('p_tilesets_editor.slotUnder'), id: buildUnderId.value, title: t('p_tilesets_editor.slotUnderHint')})
  if (buildStyle.value === 'edge') {
    defs.push(
        {key: 'edge', label: t('p_tilesets_editor.slotEdge'), id: buildEdgeId.value, title: t('p_tilesets_editor.slotEdgeHint')},
        {key: 'corner', label: t('p_tilesets_editor.slotCorner'), id: buildCornerId.value, title: t('p_tilesets_editor.slotCornerHint')},
    )
    if (activeGroup.value?.type === 'blob47') {
      defs.push({key: 'inner', label: t('p_tilesets_editor.slotInner'), id: buildInnerId.value, title: t('p_tilesets_editor.slotInnerHint')})
    }
  }
  return defs
})

const buildSideDefs = computed(() => BUILD_SIDES.map(sd => ({
  key: `side-${sd}`,
  label: sd.toUpperCase(),
  id: buildSideIds[sd],
  title: t('p_tilesets_editor.sideEdgeOverride', {dir: ({n: t('p_tilesets_editor.dirNorth'), e: t('p_tilesets_editor.dirEast'), s: t('p_tilesets_editor.dirSouth'), w: t('p_tilesets_editor.dirWest')})[sd]}),
})))

const buildTargetLabel = computed(() => {
  const tg = buildTarget.value
  if (tg === 'vars') return t('p_tilesets_editor.variations')
  if (tg.startsWith('side-')) return t('p_tilesets_editor.sideEdge', {x: tg.slice(5).toUpperCase()})
  const slots: Record<string, string> = {
    base: t('p_tilesets_editor.slotBase'), under: t('p_tilesets_editor.slotUnder'), edge: t('p_tilesets_editor.slotEdge'),
    corner: t('p_tilesets_editor.slotCorner'), inner: t('p_tilesets_editor.slotInner'),
  }
  return slots[tg] || tg.charAt(0).toUpperCase() + tg.slice(1)
})

function assignBuildPick(id: number) {
  const t = buildTarget.value
  if (t === 'vars') {
    const i = buildVarIds.value.indexOf(id)
    if (i >= 0) buildVarIds.value.splice(i, 1)
    else buildVarIds.value.push(id)
    return
  }
  if (t.startsWith('side-')) {
    const side = t.slice(5) as BuildSide
    buildSideIds[side] = buildSideIds[side] === id ? null : id
    return
  }
  const r = BUILD_TARGET_REFS[t as keyof typeof BUILD_TARGET_REFS]
  r.value = (t !== 'base' && t !== 'edge' && r.value === id) ? null : id
}

function buildPickActive(id: number) {
  const t = buildTarget.value
  if (t === 'vars') return buildVarIds.value.includes(id)
  if (t.startsWith('side-')) return buildSideIds[t.slice(5) as BuildSide] === id
  return BUILD_TARGET_REFS[t as keyof typeof BUILD_TARGET_REFS].value === id
}

function seedBuildParams(r: any) {
  buildStyle.value = tileset.value?.iso
      ? (r?.style === 'auto' ? 'auto' : r?.style === 'edge' ? 'edge' : 'fill')
      : (r?.style === 'edge' ? 'edge' : 'auto')
  buildDepth.value = Number(r?.depth) || Math.max(1, Math.round((tileset.value?.cell.w || 16) / 8))
  buildMode.value = r?.mode === 'lighten' ? 'lighten' : 'darken'
  buildRounded.value = r?.rounded !== false
  buildDither.value = r?.dither !== false
  buildCut.value = Math.max(0, Number(r?.cut) || 0)
  buildEdgeId.value = r?.edge && slugOf(Number(r.edge)) ? Number(r.edge) : null
  buildCornerId.value = r?.corner && slugOf(Number(r.corner)) ? Number(r.corner) : null
  buildUnderId.value = r?.under && slugOf(Number(r.under)) ? Number(r.under) : null
  buildInnerId.value = r?.inner && slugOf(Number(r.inner)) ? Number(r.inner) : null
  for (const sd of BUILD_SIDES) {
    const id = Number(r?.sides?.[sd]) || 0
    buildSideIds[sd] = id && slugOf(id) ? id : null
  }
  buildVarIds.value = Array.isArray(r?.vars)
      ? r.vars.map(Number).filter((id: number) => !!slugOf(id))
      : []
}

function openBuild() {
  const g = activeGroup.value
  if (!g || g.kind !== 'terrain') return
  const r: any = g.builder
  seedBuildParams(r)
  buildAdvanced.value = buildStyle.value !== defaultBuildStyle()
  buildBaseId.value = (r?.base && slugOf(Number(r.base)) ? Number(r.base) : null)
      ?? selectedTileId.value
      ?? (tiles.value[0]?.id ?? null)
  buildTarget.value = 'base'
  buildQuery.value = ''
  buildSearch(1)
  showBuild.value = true
}

async function fetchBaseData(idString: string): Promise<ArtData | null> {
  const localEd = localTs.findTileEd(idString)
  if (localEd) {
    return {
      colors: Array.isArray(localEd.colors) ? localEd.colors.map(String) : [],
      grid: layers2MapNumbers(localEd),
      w: Number(localEd.width) || tileset.value?.cell.w || 16,
      h: Number(localEd.height) || tileset.value?.cell.h || 16,
      updated: String(localEd.updated || ''),
    }
  }
  try {
    const p = await useNativeFetch<any>(`/coloring/shared-pages/${idString}/`)
    const grid = (p.map_numbers && typeof p.map_numbers === 'object') ? p.map_numbers : {}
    return {
      colors: Array.isArray(p.colors) ? p.colors.map(String) : [],
      grid: grid as Record<string, number>,
      w: Number(p.width) || tileset.value?.cell.w || 16,
      h: Number(p.height) || tileset.value?.cell.h || 16,
      updated: String(p.updated || ''),
    }
  } catch {
    return null
  }
}

function shadeHex(hex: string, f: number): string {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1]!, 16)
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)))
  const out = (c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)
  return `#${out.toString(16).padStart(6, '0')}${m[2] || ''}`
}

function rotCoord(x: number, y: number, W: number, H: number, rot: 0 | 90 | 180 | 270): [number, number] {
  if (rot === 90) return [y, W - 1 - x]
  if (rot === 180) return [W - 1 - x, H - 1 - y]
  if (rot === 270) return [H - 1 - y, x]
  return [x, y]
}

function composeMaskIso(base: NonNullable<typeof buildBase.value>, mask: number) {
  const cell = tileset.value!.cell
  const W = cell.w
  const H = cell.h
  const s = slotSides(mask)
  const colors = [...base.colors]
  const map: Record<string, number> = {}

  const byHex = new Map<string, number>()
  colors.forEach((c, i) => { if (!byHex.has(c)) byHex.set(c, i) })
  const merge = (hex: string) => {
    if (!byHex.has(hex)) { byHex.set(hex, colors.length); colors.push(hex) }
    return byHex.get(hex)!
  }
  const f = buildMode.value === 'lighten' ? 1.3 : 0.68
  const shaded = new Map<number, number>()
  const shade = (ci: number) => {
    if (!shaded.has(ci)) { shaded.set(ci, colors.length); colors.push(shadeHex(colors[ci] ?? '#000000', f)) }
    return shaded.get(ci)!
  }
  const under = buildUnder.value
  const underAt = (x: number, y: number): number | null => {
    if (!under) return null
    const ci = under.grid[`${x % under.w}_${y % under.h}`]
    const hex = ci != null && ci !== -1 ? under.colors[ci] : null
    return hex ? merge(hex) : null
  }

  if (buildStyle.value === 'edge' && buildEdge.value) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const bi = base.grid[`${x % base.w}_${y % base.h}`]
      if (bi != null && bi !== -1) map[`${x}_${y}`] = bi
    }
    const stamp = (art: ArtData, dir: BuildSide) => {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const u = (dir === 'w' || dir === 's') ? W - 1 - x : x
        const v = (dir === 'e' || dir === 's') ? H - 1 - y : y
        const ci = art.grid[`${u % art.w}_${v % art.h}`]
        if (ci == null || ci === -1) continue
        map[`${x}_${y}`] = merge(art.colors[ci] ?? '#000000')
      }
    }
    const edge = buildEdge.value
    const sideStamp = (dir: BuildSide) => {
      const o = buildSideArts[dir]
      if (o) stamp(o, 'n')
      else stamp(edge, dir)
    }
    if (!s.n) sideStamp('n')
    if (!s.e) sideStamp('e')
    if (!s.s) sideStamp('s')
    if (!s.w) sideStamp('w')
    return {colors, map}
  }

  const a = W / 2, b = H / 2
  const d = Math.max(1, Math.min(Math.floor(Math.min(W, H) / 2), buildDepth.value))
  const band = Math.min(0.9, d / ((a + b) / 2))

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - a) / a
      const dy = (y + 0.5 - b) / b
      const u = Math.abs(dx) + Math.abs(dy)
      if (u > 1) continue
      const bi = base.grid[`${x % base.w}_${y % base.h}`]
      const ci = (bi != null && bi !== -1) ? bi : underAt(x, y)
      if (ci == null) continue
      const k = `${x}_${y}`
      map[k] = ci

      const open =
          (dx >= 0 && dy < 0 && !s.n) ||
          (dx >= 0 && dy >= 0 && !s.e) ||
          (dx < 0 && dy >= 0 && !s.s) ||
          (dx < 0 && dy < 0 && !s.w)
      if (!open || u < 1 - band) continue

      if (buildRounded.value) {
        const roundCorner =
            (!s.n && !s.e && dx > 0 && Math.abs(dy) < band) ||
            (!s.e && !s.s && dy > 0 && Math.abs(dx) < band) ||
            (!s.s && !s.w && dx < 0 && Math.abs(dy) < band) ||
            (!s.w && !s.n && dy < 0 && Math.abs(dx) < band)
        if (roundCorner) {
          const uu = underAt(x, y)
          if (uu != null) map[k] = uu
          else delete map[k]
          continue
        }
      }
      if (under && u >= 1 - band / 2) {
        const uu = underAt(x, y)
        if (uu != null) { map[k] = uu; continue }
      }
      map[k] = shade(ci)
    }
  }
  return {colors, map}
}

function composeMask(base: NonNullable<typeof buildBase.value>, mask: number, type: TerrainType) {
  if (buildStyle.value === 'fill') return {colors: [...base.colors], map: {...base.grid}}
  if (tileset.value?.iso) return composeMaskIso(base, mask)
  const cell = tileset.value!.cell
  const W = cell.w
  const H = cell.h
  const d = Math.max(1, Math.min(Math.floor(Math.min(W, H) / 2), buildDepth.value))
  const f = buildMode.value === 'lighten' ? 1.3 : 0.68
  const s = slotSides(mask)
  const colors = [...base.colors]
  const map: Record<string, number> = {}

  const byHex = new Map<string, number>()
  colors.forEach((c, i) => { if (!byHex.has(c)) byHex.set(c, i) })
  const merge = (hex: string) => {
    if (!byHex.has(hex)) {
      byHex.set(hex, colors.length)
      colors.push(hex)
    }
    return byHex.get(hex)!
  }

  const under = buildUnder.value
  const underAt = (x: number, y: number): number | null => {
    if (!under) return null
    const ci = under.grid[`${x % under.w}_${y % under.h}`]
    const hex = ci != null && ci !== -1 ? under.colors[ci] : null
    return hex ? merge(hex) : null
  }
  if (under) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const u = underAt(x, y)
        if (u != null) map[`${x}_${y}`] = u
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ci = base.grid[`${x % base.w}_${y % base.h}`]
      if (ci != null && ci !== -1) map[`${x}_${y}`] = ci
    }
  }

  if (buildStyle.value === 'edge' && buildEdge.value) {
    const cut = Math.max(0, Math.min(H, buildCut.value))
    const overlay = (art: ArtData, rot: 0 | 90 | 180 | 270) => {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const [u, v] = rotCoord(x, y, W, H, rot)
          if (cut > 0 && v >= cut) continue
          const ci = art.grid[`${u % art.w}_${v % art.h}`]
          if (ci == null || ci === -1) continue
          const hex = art.colors[ci]
          if (hex) map[`${x}_${y}`] = merge(hex)
        }
      }
    }
    const edge = buildEdge.value
    const edgeVariants = [edge, ...buildVarArts.value]
    const edgeFor = (side: BuildSide, rotIdx: number) =>
        buildSideArts[side]
        ?? (edgeVariants.length > 1 ? edgeVariants[(mask * 7 + rotIdx * 13) % edgeVariants.length]! : edge)
    if (!s.n) overlay(edgeFor('n', 0), 0)
    if (!s.e) overlay(edgeFor('e', 1), 90)
    if (!s.s) overlay(edgeFor('s', 2), 180)
    if (!s.w) overlay(edgeFor('w', 3), 270)
    const corner = buildCorner.value
    if (corner) {
      if (!s.n && !s.w) overlay(corner, 0)
      if (!s.n && !s.e) overlay(corner, 90)
      if (!s.s && !s.e) overlay(corner, 180)
      if (!s.s && !s.w) overlay(corner, 270)
    }
    const inner = buildInner.value
    if (inner && type === 'blob47') {
      if (s.n && s.w && !s.nw) overlay(inner, 0)
      if (s.n && s.e && !s.ne) overlay(inner, 90)
      if (s.s && s.e && !s.se) overlay(inner, 180)
      if (s.s && s.w && !s.sw) overlay(inner, 270)
    }
    return {colors, map}
  }

  const shaded = new Map<number, number>()
  const shade = (ci: number) => {
    if (!shaded.has(ci)) {
      shaded.set(ci, colors.length)
      colors.push(shadeHex(colors[ci] ?? '#000000', f))
    }
    return shaded.get(ci)!
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = `${x}_${y}`
      const ci = map[k]
      if (ci == null) continue
      const dn = y
      const ds = H - 1 - y
      const dw = x
      const de = W - 1 - x
      if (buildRounded.value) {
        if ((!s.n && !s.w && dn + dw < d) || (!s.n && !s.e && dn + de < d)
            || (!s.s && !s.w && ds + dw < d) || (!s.s && !s.e && ds + de < d)) {
          const u = underAt(x, y)
          if (u != null) map[k] = u
          else delete map[k]
          continue
        }
      }
      if (under) {
        const distOpen = Math.min(!s.n ? dn : 99, !s.s ? ds : 99, !s.w ? dw : 99, !s.e ? de : 99)
        if (distOpen < Math.ceil(d / 2)) {
          const u = underAt(x, y)
          if (u != null) {
            map[k] = u
            continue
          }
        }
      }
      let band = (!s.n && dn < d) || (!s.s && ds < d) || (!s.w && dw < d) || (!s.e && de < d)
      if (!band && type === 'blob47') {
        band = (s.n && s.e && !s.ne && dn < d && de < d)
            || (s.s && s.e && !s.se && ds < d && de < d)
            || (s.s && s.w && !s.sw && ds < d && dw < d)
            || (s.n && s.w && !s.nw && dn < d && dw < d)
      }
      if (band) {
        map[k] = shade(ci)
        continue
      }
      if (buildDither.value && (x + y) % 2 === 0) {
        const seam = (!s.n && dn === d) || (!s.s && ds === d) || (!s.w && dw === d) || (!s.e && de === d)
        if (seam) map[k] = shade(ci)
      }
    }
  }
  return {colors, map}
}

const buildDemoEl = ref<HTMLCanvasElement | null>(null)
const buildPreviewEl = ref<HTMLCanvasElement | null>(null)

const DEMO_PATTERN = ['XXXX.X', 'XXXX..', 'XXXX.X', '......', 'XX.X..']

function paintComposed(ctx: CanvasRenderingContext2D, composed: { colors: string[]; map: Record<string, number> }, ox: number, oy: number, pz: number) {
  for (const [k, ci] of Object.entries(composed.map)) {
    const [x, y] = k.split('_').map(Number)
    ctx.fillStyle = composed.colors[ci] || '#000'
    ctx.fillRect(ox + x! * pz, oy + y! * pz, pz, pz)
  }
}

function drawBuildPreview() {
  const g = activeGroup.value
  const base = buildBase.value
  const ts = tileset.value
  if (!g || g.kind !== 'terrain' || !ts) return
  const type = g.type || 'wang16'
  const {w: W, h: H} = ts.cell
  const composedCache = new Map<number, { colors: string[]; map: Record<string, number> }>()
  const composedFor = (mask: number) => {
    if (!composedCache.has(mask)) composedCache.set(mask, composeMask(base!, mask, type))
    return composedCache.get(mask)!
  }

  const demo = buildDemoEl.value
  if (demo) {
    const ctx = demo.getContext('2d')
    if (ctx) {
      const cols = DEMO_PATTERN[0]!.length
      const rows = DEMO_PATTERN.length
      const marks: Record<string, string> = {}
      DEMO_PATTERN.forEach((row, r) => row.split('').forEach((ch, c) => {
        if (ch === 'X') marks[`${c}_${r}`] = 't'
      }))
      const cells = Object.keys(marks).map(k => k.split('_').map(Number) as [number, number])
      if (ts.iso) {
        const hw = W / 2, hh = H / 2
        const pz = Math.max(1, Math.floor(220 / ((cols + rows) * hw)))
        const originX = rows * hw
        demo.width = Math.ceil(((cols + rows) * hw + hw) * pz)
        demo.height = Math.ceil(((cols + rows) * hh + H) * pz)
        ctx.clearRect(0, 0, demo.width, demo.height)
        if (base) {
          cells.sort((p, q) => (p[0] + p[1]) - (q[0] + q[1])).forEach(([c, r]) => {
            const mask = terrainMask(marks, c, r, 't', type)
            const cx = originX + (c - r) * hw
            const cy = (c + r) * hh + hh
            paintComposed(ctx, composedFor(mask), Math.round((cx - hw) * pz), Math.round((cy - hh) * pz), pz)
          })
        }
      } else {
        const pz = Math.max(2, Math.floor(220 / (cols * W)))
        demo.width = cols * W * pz
        demo.height = rows * H * pz
        ctx.clearRect(0, 0, demo.width, demo.height)
        if (base) {
          for (const [c, r] of cells) {
            const mask = terrainMask(marks, c, r, 't', type)
            paintComposed(ctx, composedFor(mask), c * W * pz, r * H * pz, pz)
          }
        }
      }
    }
  }

  const cv = buildPreviewEl.value
  if (cv) {
    const ctx = cv.getContext('2d')
    if (ctx) {
      const n = terrainGridN(g)
      const pz = Math.max(1, Math.floor(48 / Math.max(W, H)))
      const gap = 2
      cv.width = n * (W * pz + gap) - gap
      cv.height = n * (H * pz + gap) - gap
      ctx.clearRect(0, 0, cv.width, cv.height)
      if (base) {
        terrainSlots(g).forEach((mask, i) => {
          paintComposed(ctx, composedFor(mask), (i % n) * (W * pz + gap), Math.floor(i / n) * (H * pz + gap), pz)
        })
      }
    }
  }
}

async function fetchInto(target: typeof buildBase, id: number | null) {
  const slug = slugOf(id)
  target.value = slug ? await fetchBaseData(slug) : null
}

async function fetchBuildSources() {
  await Promise.all([
    fetchInto(buildBase, buildBaseId.value),
    fetchInto(buildEdge, buildEdgeId.value),
    fetchInto(buildCorner, buildCornerId.value),
    fetchInto(buildUnder, buildUnderId.value),
    fetchInto(buildInner, buildInnerId.value),
    ...BUILD_SIDES.map(async sd => {
      const slug = slugOf(buildSideIds[sd])
      buildSideArts[sd] = slug ? await fetchBaseData(slug) : null
    }),
    (async () => {
      const arts = await Promise.all(buildVarIds.value.map(id => {
        const slug = slugOf(id)
        return slug ? fetchBaseData(slug) : null
      }))
      buildVarArts.value = arts.filter(Boolean) as ArtData[]
    })(),
  ])
}

watch(
    () => showBuild.value
        ? [buildBaseId.value, buildEdgeId.value, buildCornerId.value, buildUnderId.value, buildInnerId.value,
          ...BUILD_SIDES.map(sd => buildSideIds[sd]), ...buildVarIds.value].join('|')
        : '',
    async () => {
      if (!showBuild.value) return
      await fetchBuildSources()
      nextTick(drawBuildPreview)
    },
    {immediate: true},
)
watch([buildStyle, buildDepth, buildMode, buildRounded, buildDither, buildCut, buildBase], () => nextTick(drawBuildPreview))

interface PendingBuild {
  recipe: any
  variants: Map<number, { colors: string[]; map: Record<string, number> }>
  canvases: Map<number, HTMLCanvasElement>
  pages?: Record<string, any>
  slugs?: Record<string, string>
}

const pendingBuilds = new Map<string, PendingBuild>()

function renderComposedCanvas(composed: { colors: string[]; map: Record<string, number> }) {
  const cell = tileset.value?.cell || {w: 16, h: 16}
  const cv = document.createElement('canvas')
  cv.width = cell.w
  cv.height = cell.h
  const ctx = cv.getContext('2d')!
  for (const [k, ci] of Object.entries(composed.map)) {
    const [x, y] = k.split('_').map(Number)
    ctx.fillStyle = composed.colors[ci] || '#000'
    ctx.fillRect(x!, y!, 1, 1)
  }
  return cv
}

function generateBorders(gArg?: TileGroup, silent = false) {
  const g = (gArg && typeof (gArg as any).kind === 'string') ? gArg : activeGroup.value
  const ts = tileset.value
  const base = buildBase.value
  if (!g || g.kind !== 'terrain' || !ts || !base || building.value) return
  if (buildStyle.value === 'edge' && !buildEdge.value) return
  building.value = true
  try {
    commit()
    const ensureInSet = (id: number | null) => {
      if (id == null || ts.registry[String(id)]) return
      const slug = buildSlugs[id]
      if (!slug) return
      ts.registry[String(id)] = slug
      ts.groups.find(x => x.kind === 'group')?.tiles.push(id)
    }
    ensureInSet(buildBaseId.value)
    ensureInSet(buildUnderId.value)
    if (buildStyle.value === 'edge') {
      ensureInSet(buildEdgeId.value)
      ensureInSet(buildCornerId.value)
      ensureInSet(buildInnerId.value)
      for (const sd of BUILD_SIDES) ensureInSet(buildSideIds[sd])
      for (const id of buildVarIds.value) ensureInSet(id)
    }
    if (buildStyle.value === 'fill') {
      const fillMap = g.map || (g.map = {})
      const fillMasks = terrainSlots(g)
      for (const mask of fillMasks) fillMap[String(mask)] = buildBaseId.value!
      ;(g as any).builder = {style: 'fill', base: buildBaseId.value}
      pendingBuilds.delete(g.id)
      dirty.value = true
      showBuild.value = false
      if (!auth.isLogged) autosaveLocal()
      if (!silent) {
        trackFeature('borders')
        toast.success(t('p_tilesets_editor.filledNTilesWithBase', {count: fillMasks.length}, fillMasks.length))
      }
      scheduleDraw()
      return
    }
    const masks = terrainSlots(g)
    const variants = new Map<number, { colors: string[]; map: Record<string, number> }>()
    const canvases = new Map<number, HTMLCanvasElement>()
    for (const mask of masks) {
      const composed = composeMask(base, mask, g.type || 'wang16')
      variants.set(mask, composed)
      canvases.set(mask, renderComposedCanvas(composed))
    }
    pendingBuilds.set(g.id, {
      recipe: {
        style: buildStyle.value, base: buildBaseId.value,
        edge: buildEdgeId.value, corner: buildCornerId.value,
        under: buildUnderId.value, inner: buildInnerId.value,
        sides: Object.fromEntries(BUILD_SIDES.filter(sd => buildSideIds[sd] != null).map(sd => [sd, buildSideIds[sd]])),
        vars: [...buildVarIds.value],
        cut: buildCut.value,
        depth: buildDepth.value, mode: buildMode.value,
        rounded: buildRounded.value, dither: buildDither.value,
        baseUpdated: base.updated || '',
      },
      variants, canvases,
    })
    dirty.value = true
    showBuild.value = false
    if (!auth.isLogged) autosaveLocal()
    if (!silent) {
      trackFeature('borders')
      toast.success(t('p_tilesets_editor.bordersComposed', {count: masks.length}, masks.length))
    }
    scheduleDraw()
  } catch {
    toast.error(t('p_tilesets_editor.couldNotComposeBorders'))
  } finally {
    building.value = false
  }
}

async function materializePendingBuilds() {
  const ts = tileset.value
  if (!ts || !pendingBuilds.size) return
  const guest = !!ts.localId || !auth.isLogged
  const lid = guest ? ensureLocalTilesetId() : null
  for (const [gid, pend] of [...pendingBuilds]) {
    const g = ts.groups.find(x => x.id === gid)
    if (!g || g.kind !== 'terrain') {
      pendingBuilds.delete(gid)
      continue
    }
    // Kept on the build: one saved twice (undone in between, or stopped by a
    // failed request) writes over its own tiles instead of making new ones.
    const pages: Record<string, any> = pend.pages ||= {...((g.builder as any)?.pages || {})}
    const pageSlugs = pend.slugs ||= {}
    const map = g.map || (g.map = {})
    const entries = [...pend.variants]
    for (let i = 0; i < entries.length; i++) {
      const [mask, composed] = entries[i]!
      buildProgress.value = `${i + 1}/${entries.length}`

      if (guest && lid) {
        const prev = pages[String(mask)]
        const ed = {
          ...cloneDeep(DEFAULT_EDITOR_DATA),
          id: (typeof prev === 'string' && prev) ? prev : generateUUID(),
          name: `${g.name} ${mask}`,
          width: ts.cell.w, height: ts.cell.h,
          colors: composed.colors,
          layers: [{name: 'Layer 1', x: 0, y: 0, pixels: composed.map}],
          updated: new Date().toISOString(),
        } as any
        const tile = localTs.addTile(lid, {name: ed.name, ed})
        if (tile) {
          pages[String(mask)] = ed.id
          ts.registry[String(tile.tid)] = ed.id
          seenTiles.add(String(tile.tid))
          localThumbs.set(ed.id, tile.thumb)
          map[String(mask)] = tile.tid
        }
        continue
      }

      const body = {
        name: `${g.name} ${mask}`,
        desc: '',
        tags: [],
        width: ts.cell.w,
        height: ts.cell.h,
        colors: composed.colors,
        layers: [{name: 'Layer 1', x: 0, y: 0, pixels: composed.map}],
        map_numbers: composed.map,
        is_public: false,
        is_tile: true,
      }
      const existing = pages[String(mask)]
      const slug = existing && (ts.registry[String(existing)] || pageSlugs[String(existing)])
      if (slug) {
        ts.registry[String(existing)] = slug
        await useNativeFetch(`/coloring/shared-pages/${existing}/`, {method: 'PUT', body})
      } else {
        const res = await useNativeFetch<any>('/coloring/shared-pages/', {method: 'POST', body: {...body, id_string: ''}})
        pages[String(mask)] = res.id
        ts.registry[String(res.id)] = pageSlugs[String(res.id)] = res.id_string
      }
      map[String(mask)] = pages[String(mask)]!
    }
    ;(g as any).builder = {...pend.recipe, pages: {...pages}}
    pendingBuilds.delete(gid)
  }
  imgCache.clear()
  buildProgress.value = ''
  scheduleDraw()
}

function centerMask(g: TileGroup) {
  return g.type === 'blob47' ? 255 : 15
}

async function quickBuild(g: TileGroup, baseId: number, silent = false) {
  if (building.value) return
  const slug = slugOf(baseId)
  if (!slug) return
  seedBuildParams(g.builder)
  buildBaseId.value = baseId
  if (!silent) toast.info?.(t('p_tilesets_editor.buildingBordersFrom', {x: slug}))
  await fetchBuildSources()
  if (buildStyle.value === 'edge' && !buildEdge.value) buildStyle.value = 'auto'
  await generateBorders(g, silent)
}

async function syncBuilders() {
  const ts = tileset.value
  if (!ts) return
  const targets = ts.groups.filter(g =>
      g.kind === 'terrain' && g.type !== 'corner16' && (g.builder as any)?.base && (g.builder as any)?.pages && ts.registry[String((g.builder as any).base)])
  if (!targets.length) return
  const ids = [...new Set(targets.map(g => Number((g.builder as any).base)))]
  const updatedAt: Record<number, string> = {}
  try {
    const res = await useNativeFetch<any>('/coloring/shared-pages/', {
      params: {ids: ids.join(','), page_size: ids.length},
    })
    for (const p of res?.results || []) updatedAt[Number(p.id)] = String(p.updated || '')
  } catch {
    return
  }
  for (const g of targets) {
    const r: any = g.builder
    const fresh = updatedAt[Number(r.base)]
    if (!fresh) continue
    if (!r.baseUpdated) {
      r.baseUpdated = fresh
      continue
    }
    if (fresh === r.baseUpdated) continue
    await quickBuild(g, Number(r.base), true)
    toast.success(t('p_tilesets_editor.bordersRecomposed', {name: g.name}))
  }
}

// A terrain slot being filled: clicked with no tile in hand, it waits for
// the next tile clicked on the board. A click used to clear a filled slot
// outright -- one stray click and a tile was gone; clearing is now Delete
// on the chosen slot.
const activeSlot = ref<{ group: string, index: number } | null>(null)

function assignSlot(g: TileGroup, mask: number, tileId: number) {
  const map = g.map || (g.map = {})
  if (g.type !== 'corner16' && mask === centerMask(g) && !Object.keys(map).length) {
    quickBuild(g, tileId)
    return
  }
  commit()
  map[String(mask)] = tileId
  dirty.value = true
}

function slotClick(g: TileGroup, mask: number) {
  if (selectedTileId.value != null) {
    assignSlot(g, mask, selectedTileId.value)
    activeSlot.value = null
    return
  }
  const same = activeSlot.value?.group === g.id && activeSlot.value.index === mask
  activeSlot.value = same ? null : {group: g.id, index: mask}
  scheduleDraw()
}

// What the chosen slot can take, for the picker under the board: the
// terrain's own pieces first (a piece taken out of its slot is in no group,
// so the board had nothing left to click), then every other tile.
const slotPicks = computed(() => {
  const a = activeSlot.value
  const g = a ? groupById(a.group) : null
  if (!g) return {own: [] as {id: number, id_string: string}[], rest: [] as {id: number, id_string: string}[], ownIds: new Set<number>(), current: null as number | null}
  const ownIds = new Set(Object.values(g.map || {}).map(Number))
  // Pieces that were in the terrain when the slot was chosen stay offered
  // after their slot is cleared.
  for (const id of slotPickMemory.value) ownIds.add(id)
  const q = slotQuery.value.trim().toLowerCase()
  const own = tiles.value.filter(t => ownIds.has(t.id))
  const rest = tiles.value.filter(t => !ownIds.has(t.id) && (!q || t.id_string.toLowerCase().includes(q)))
  const cur = g.map?.[String(a!.index)]
  return {own, rest, ownIds, current: cur != null ? Number(cur) : null}
})
const slotPickMemory = ref<number[]>([])
// A big set lists the first few hundred until searched: thousands of
// buttons opened with every slot click.
const SLOT_PICK_MAX = 240
const slotQuery = ref('')
// The saved set's sheet: every tile in one picture, so the picker asks for
// one image instead of one per tile. Tiles added since the last save are
// not on it yet and show their own picture.
const slotSheet = computed(() => {
  const id = tileset.value?.id_string
  return id ? sheets.get(id) || null : null
})
function slotTileStyle(id: number) {
  return sheetWindowStyle(slotSheet.value, id)
}
// Another tileset opened: the slot chosen in the last one is gone.
watch(tileset, () => { activeSlot.value = null })
watch(activeSlot, (a) => {
  if (!a) { slotQuery.value = ''; return }
  const id = tileset.value?.id_string
  if (id && !sheets.has(id)) loadSheet(id)
})
watch(() => activeSlot.value?.group, (gid) => {
  const g = gid ? groupById(gid) : null
  slotPickMemory.value = g ? Object.values(g.map || {}).map(Number) : []
})

function pickForSlot(id: number) {
  const a = activeSlot.value
  const g = a ? groupById(a.group) : null
  if (!g) return
  assignSlot(g, a!.index, id)
  activeSlot.value = null
  scheduleDraw()
}

function clearActiveSlot(): boolean {
  const a = activeSlot.value
  const g = a ? groupById(a.group) : null
  if (!a || !g?.map?.[String(a.index)]) return false
  commit()
  delete g.map[String(a.index)]
  dirty.value = true
  scheduleDraw()
  return true
}

function slotTile(g: TileGroup, mask: number): string | null {
  const id = g.map?.[String(mask)]
  return id != null ? (tileset.value?.registry[String(id)] || null) : null
}

const boardEl = ref<HTMLCanvasElement | null>(null)

const HEAD_H = 22
const GAP_N = 14
const SLOT_GAP_N = 0

interface HitRect {
  kind: 'tile' | 'slot' | 'head' | 'body'
  group: string
  index: number
  x: number; y: number; w: number; h: number
}

let layoutRects: HitRect[] = []

function groupSizeNative(g: TileGroup) {
  const cell = tileset.value?.cell || {w: 32, h: 32}
  if (g.kind === 'terrain') {
    // Slots are square (the layout draws them sw x sw), so the group is as
    // tall as it is wide. With a flat cell (iso 32x16) the body used the
    // cell's height: the frame, the hit area and the gap below covered half
    // the slots.
    const n = terrainGridN(g)
    const side = n * cell.w + (n - 1) * SLOT_GAP_N
    return {w: side, h: side}
  }
  const L = layoutGroupTiles(g)
  return {w: L.w, h: L.h}
}

// The same rects, by group: draw walks a group's own tiles instead of
// scanning every rect on the board once per group (35 groups x 2,100 tiles).
let layoutIndex = new Map<string, { head: HitRect; body: HitRect; items: HitRect[] }>()

function computeLayout() {
  const rects: HitRect[] = []
  layoutIndex = new Map()
  if (!tileset.value) return rects
  // Raw: this runs every frame, over every tile.
  const ts = toRaw(tileset.value)
  const z = zoom.value
  const cx = cam.value.x, cy = cam.value.y
  for (const g of ts.groups) {
    const sx = Math.round(cx + (g.x ?? 0) * z)
    const sy = Math.round(cy + (g.y ?? 0) * z)
    const items: HitRect[] = []
    let head: HitRect
    let body: HitRect
    if (g.kind === 'group') {
      // Laid out once — groupSizeNative would lay the same group out again.
      const L = layoutGroupTiles(g)
      const bw = L.w * z
      const bx = sx + L.minX * z
      const by = sy + L.minY * z
      head = {kind: 'head', group: g.id, index: 0, x: bx, y: by - HEAD_H, w: Math.max(120, bw), h: HEAD_H}
      body = {kind: 'body', group: g.id, index: 0, x: bx, y: by, w: bw, h: L.h * z}
      for (let i = 0; i < g.tiles.length; i++) {
        const r = L.rects[i]!
        items.push({kind: 'tile', group: g.id, index: i, x: sx + r.x * z, y: sy + r.y * z, w: r.w * z, h: r.h * z})
      }
    } else {
      const size = groupSizeNative(g)
      const bw = size.w * z
      head = {kind: 'head', group: g.id, index: 0, x: sx, y: sy - HEAD_H, w: Math.max(120, bw), h: HEAD_H}
      body = {kind: 'body', group: g.id, index: 0, x: sx, y: sy, w: bw, h: size.h * z}
      const n = terrainGridN(g)
      const sw = (size.w * z - (n - 1) * SLOT_GAP_N * z) / n
      terrainSlots(g).forEach((mask, i) => {
        items.push({
          kind: 'slot', group: g.id, index: mask,
          x: sx + (i % n) * (sw + SLOT_GAP_N * z), y: sy + Math.floor(i / n) * (sw + SLOT_GAP_N * z), w: sw, h: sw,
        })
      })
    }
    rects.push(head, body, ...items)
    layoutIndex.set(g.id, {head, body, items})
  }
  return rects
}

// A board label is drawn in screen pixels, so in board units it is wider the
// further out you zoom. A group is never packed narrower than its own name,
// or the names run into each other.
let labelCtx: CanvasRenderingContext2D | null = null
function labelWidthNative(g: TileGroup) {
  if (typeof document === 'undefined') return 0
  labelCtx ||= document.createElement('canvas').getContext('2d')
  if (!labelCtx) return 0
  labelCtx.font = '700 10px sans-serif'
  return Math.ceil((labelCtx.measureText(g.name.toUpperCase()).width + 36) / zoom.value)
}

/** Lay groups out in rows from (x0, y0), wrapping at `width`. Moves groups;
 * never touches the tiles inside them. */
function packGroups(groups: TileGroup[], x0: number, y0: number, width?: number) {
  const items = groups.map((g) => {
    const s = groupSizeNative(g)
    return {g, w: Math.max(s.w, labelWidthNative(g)), h: s.h}
  })
  if (!items.length) return
  const vGap = GAP_N + Math.ceil(HEAD_H / zoom.value)
  const area = items.reduce((sum, i) => sum + (i.w + GAP_N) * (i.h + vGap), 0)
  const target = width ?? Math.max(...items.map(i => i.w), Math.ceil(Math.sqrt(area)))
  let x = x0
  let y = y0
  let rowH = 0
  for (const it of items) {
    if (x > x0 && x + it.w > x0 + target) {
      x = x0
      y += rowH + vGap
      rowH = 0
    }
    it.g.x = x
    it.g.y = y
    x += it.w + GAP_N
    rowH = Math.max(rowH, it.h)
  }
}

function autoArrange(markDirty = true) {
  const ts = tileset.value
  if (!ts || !ts.groups.length) return
  if (markDirty) commit()
  // Groups only. A group's own tile pins (`pos` — a sliced sheet, tiles laid
  // out by hand) are the author's work; arranging the board used to wipe
  // them, which turned a 1700-tile sheet into an anonymous square.
  ts.groups = [...ts.groups].sort((a, b) => ((a.y ?? 0) - (b.y ?? 0)) || ((a.x ?? 0) - (b.x ?? 0)))
  packGroups(ts.groups, 0, 0)
  if (markDirty) dirty.value = true
  nextTick(fitView)
  scheduleDraw()
}

/** On open: place the groups that have no position yet (added by an import,
 * a script, an older version) below everything already placed. Placed
 * groups and pinned tiles stay exactly where they are — this runs on every
 * load, and used to re-arrange the whole board and drop every pin instead. */
function placeUnplaced() {
  const ts = tileset.value
  if (!ts) return
  const loose = ts.groups.filter(g => g.x == null || g.y == null)
  const placed: TileGroup[] = []
  // A group sitting on top of one already kept (two written at the same
  // spot by a script or an old import) is placed again like a new one: the
  // board showed them stacked, labels and tiles through each other.
  const headN = Math.ceil(HEAD_H / zoom.value)
  const rectOf = (g: TileGroup) => {
    const sz = groupSizeNative(g)
    return {x: g.x!, y: g.y! - headN, w: Math.max(sz.w, labelWidthNative(g)), h: sz.h + headN}
  }
  for (const g of ts.groups) {
    if (g.x == null || g.y == null) continue
    const r = rectOf(g)
    const hit = placed.some(o => {
      const q = rectOf(o)
      return r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h
    })
    if (hit) loose.push(g)
    else placed.push(g)
  }
  if (!loose.length) return
  if (!placed.length) {
    packGroups(loose, 0, 0)
    return
  }
  let minX = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const g of placed) {
    const sz = groupSizeNative(g)
    minX = Math.min(minX, g.x!)
    maxX = Math.max(maxX, g.x! + sz.w)
    maxY = Math.max(maxY, g.y! + sz.h)
  }
  packGroups(loose, minX, maxY + GAP_N + Math.ceil(HEAD_H / zoom.value), maxX - minX)
}

const imgCache = new Map<string, HTMLImageElement | null>()
// A saved tileset's tiles come from its sheet (one request for the set); a
// tile waits for it instead of asking for its own picture, and what the
// sheet leaves out is fetched on its own once it lands.
let sheetWait: { slugs: Set<string>; done: Promise<void> } | null = null
function primeFromSheet(idString: string, registry: Record<string, string>) {
  const slugs = new Set(Object.values(registry))
  const done = sheetTileImages(idString)
      .then(map => {
        for (const [id, img] of map) {
          const slug = registry[String(id)]
          if (slug && !imgCache.get(slug)) imgCache.set(slug, img)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (sheetWait?.done === done) sheetWait = null
        // Tiles held back while it came in ask for their own picture now.
        for (const [slug, img] of imgCache) if (!img && slugs.has(slug)) imgCache.delete(slug)
        scheduleDraw()
      })
  sheetWait = {slugs, done}
}

function boardImg(slug: string): HTMLImageElement | null {
  if (sheetWait?.slugs.has(slug) && !imgCache.get(slug)) {
    imgCache.set(slug, null)
    return null
  }
  if (!imgCache.has(slug)) {
    imgCache.set(slug, null)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      imgCache.set(slug, img)
      scheduleDraw()
    }
    img.src = tileSrc(slug)
  }
  return imgCache.get(slug) || null
}

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'
}

let checkerPattern: CanvasPattern | null = null
function makeChecker(ctx: CanvasRenderingContext2D) {
  if (checkerPattern) return checkerPattern
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const x = c.getContext('2d')!
  x.fillStyle = 'rgba(127, 127, 127, 0.07)'
  x.fillRect(0, 0, 8, 8)
  x.fillRect(8, 8, 8, 8)
  checkerPattern = ctx.createPattern(c, 'repeat')
  return checkerPattern
}

function drawTileImage(ctx: CanvasRenderingContext2D, slug: string | null, x: number, y: number, w: number, h: number) {
  const img = slug ? boardImg(slug) : null
  if (!img) return
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight)
  const dw = Math.max(1, Math.round(img.naturalWidth * scale))
  const dh = Math.max(1, Math.round(img.naturalHeight * scale))
  ctx.drawImage(img, x + Math.floor((w - dw) / 2), y + Math.floor((h - dh) / 2), dw, dh)
}

/** A terrain slot drawn in its place on the map: the slot's tile with the
 *  terrain's middle piece on every side that is the same terrain, the way
 *  they will sit when painted. A seam or a missing rim shows at a glance --
 *  the bare tile with a symbol beside it asked the reader to imagine that. */
function drawSlotContext(ctx: CanvasRenderingContext2D, g: TileGroup, mask: number, slug: string | null,
                         r: { x: number; y: number; w: number; h: number }, empty: string) {
  const ts = tileset.value
  if (!ts) return false
  const face = slotTile(g, centerMask(g))
  const faceImg = face ? boardImg(face) : null
  const img = slug ? boardImg(slug) : null
  // A terrain with no tiles yet is drawn the same way, its cells as plain
  // shapes: a new terrain looked nothing like a filled one (a symbol in a
  // box), so it was not clear it was the same kind of thing.
  const ref = img || faceImg
  const cw = ts.cell.w, ch = ts.cell.h
  const tw = ref ? ref.naturalWidth : cw, th = ref ? ref.naturalHeight : ch
  const sd = slotSides(mask)
  const blob = g.type === 'blob47'
  // Neighbour cells in grid steps; iso sits them on screen by its own rule.
  const cells: { dc: number; dr: number; self?: boolean }[] = []
  if (sd.n) cells.push({dc: 0, dr: -1})
  if (sd.e) cells.push({dc: 1, dr: 0})
  if (sd.s) cells.push({dc: 0, dr: 1})
  if (sd.w) cells.push({dc: -1, dr: 0})
  if (blob) {
    if (sd.ne) cells.push({dc: 1, dr: -1})
    if (sd.se) cells.push({dc: 1, dr: 1})
    if (sd.sw) cells.push({dc: -1, dr: 1})
    if (sd.nw) cells.push({dc: -1, dr: -1})
  }
  cells.push({dc: 0, dr: 0, self: true})
  const iso = ts.iso
  const place = (dc: number, dr: number) => iso
      ? {cx: (dc - dr) * cw / 2, by: (dc + dr) * ch / 2 + ch / 2}   // image bottom on the cell's bottom vertex
      : {cx: dc * cw + cw / 2, by: dr * ch + ch}
  // Draw back to front, so nearer cells cover farther ones.
  cells.sort((a, b) => iso ? (a.dc + a.dr) - (b.dc + b.dr) : (a.dr - b.dr) || (a.dc - b.dc))
  // Fit the whole neighbourhood (with room for every side, painted or not,
  // so the tile stays put from slot to slot) inside the slot.
  const all = [] as { cx: number; by: number }[]
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
    if (!blob && dc !== 0 && dr !== 0) continue
    all.push(place(dc, dr))
  }
  const minX = Math.min(...all.map(p => p.cx - tw / 2)), maxX = Math.max(...all.map(p => p.cx + tw / 2))
  const minY = Math.min(...all.map(p => p.by - th)), maxY = Math.max(...all.map(p => p.by))
  const pad = 2
  const k = Math.min((r.w - pad * 2) / (maxX - minX), (r.h - pad * 2) / (maxY - minY))
  const ox = r.x + (r.w - (maxX - minX) * k) / 2 - minX * k
  const oy = r.y + (r.h - (maxY - minY) * k) / 2 - minY * k
  ctx.imageSmoothingEnabled = false
  for (const c of cells) {
    const p = place(c.dc, c.dr)
    const im = c.self ? img : faceImg
    const x = ox + (p.cx - tw / 2) * k, y = oy + (p.by - th) * k
    if (!im) {
      // No picture: the cell's shape. Nothing chosen yet for this slot is a
      // dashed outline; a neighbour with no terrain tile to show is a faint
      // filled cell.
      ctx.beginPath()
      if (iso) {
        const bx = ox + p.cx * k, bb = oy + p.by * k
        ctx.moveTo(bx, bb - ch * k); ctx.lineTo(bx + cw / 2 * k, bb - ch / 2 * k)
        ctx.lineTo(bx, bb); ctx.lineTo(bx - cw / 2 * k, bb - ch / 2 * k); ctx.closePath()
      } else ctx.rect(x, y + (th - ch) * k, cw * k, ch * k)
      if (c.self) {
        ctx.strokeStyle = empty
        ctx.setLineDash([3, 3])
        ctx.stroke()
        ctx.setLineDash([])
      } else {
        ctx.fillStyle = empty
        ctx.globalAlpha = 0.3
        ctx.fill()
        ctx.globalAlpha = 1
      }
      continue
    }
    ctx.globalAlpha = c.self ? 1 : 0.45
    ctx.drawImage(im, Math.round(x), Math.round(y), Math.round(tw * k), Math.round(th * k))
  }
  ctx.globalAlpha = 1
  return true
}

let press: { x: number; y: number; hit: HitRect; pid: number; add: boolean } | null = null
const boardDrag = ref<{
  kind: 'tile' | 'head'
  group: string
  index: number
  id: number
  px: number
  py: number
  ox: number
  oy: number
  others?: { id: number; group: string; odx: number; ody: number }[]
} | null>(null)
let dropSpot: HitRect | null = null

const selectedGroupId = ref<string | null>(null)

// The side list, filterable once it is long (a pack import makes dozens).
const groupQuery = ref('')
const listedGroups = computed(() => {
  const all = tileset.value?.groups || []
  const q = groupQuery.value.trim().toLowerCase()
  return q ? all.filter(g => g.name.toLowerCase().includes(q)) : all
})

function pickGroupFromList(gid: string) {
  if (selectedGroupId.value !== gid) selectGroup(gid)
  focusGroup(gid)
}

function selectGroup(gid: string) {
  selectedGroupId.value = selectedGroupId.value === gid ? null : gid
}

const activeGroup = computed(() =>
    tileset.value?.groups.find(g => g.id === selectedGroupId.value) || null,
)

function draw() {
  const cv = boardEl.value
  const ts = tileset.value
  const host = stageEl.value
  if (!cv || !ts || !host) return
  layoutRects = computeLayout()
  const dpr = window.devicePixelRatio || 1
  const W = host.clientWidth
  const H = host.clientHeight
  const pw = Math.round(W * dpr)
  const ph = Math.round(H * dpr)
  if (cv.width !== pw) cv.width = pw
  if (cv.height !== ph) cv.height = ph
  cv.style.width = `${W}px`
  cv.style.height = `${H}px`
  const ctx = cv.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, W, H)

  ctx.fillStyle = boardBg.value || '#1b1b1f'
  ctx.fillRect(0, 0, W, H)

  const muted = cssVar('--muted')
  const border = cssVar('--border')
  const primary = cssVar('--primary')
  const checker = makeChecker(ctx)
  const d = boardDrag.value

  const gz = zoom.value
  const factor = Math.max(1, boardGridStep.value)
  // The board's grid is for placing groups, so it is square: an iso cell
  // (32x16) drew a grid of flat rectangles that matched nothing on the board
  // -- tiles and terrain slots are square boxes.
  const stepX = ts.cell.w * factor * gz
  const stepY = (ts.iso ? ts.cell.w : ts.cell.h) * factor * gz
  if (boardGrid.value && stepX >= 6 && stepY >= 6) {
    // The board's grid is a guide for placing groups, not content: faint
    // enough that the tiles, not the lines, are what the eye lands on.
    const lines = boardGridStyle.value !== 'dots'
    const gcolor = boardIsLight()
        ? (lines ? 'rgba(0,0,0,0.06)' : 'rgba(0,0,0,0.22)')
        : (lines ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.18)')
    const ox = ((cam.value.x % stepX) + stepX) % stepX
    const oy = ((cam.value.y % stepY) + stepY) % stepY
    if (boardGridStyle.value === 'dots') {
      ctx.fillStyle = gcolor
      for (let gx = ox; gx <= W; gx += stepX)
        for (let gy = oy; gy <= H; gy += stepY)
          ctx.fillRect(Math.round(gx) - 0.5, Math.round(gy) - 0.5, 1.5, 1.5)
    } else {
      const snap = (v: number) => Math.round(v * dpr) / dpr + 0.5 / dpr
      ctx.strokeStyle = gcolor
      ctx.lineWidth = 1 / dpr
      ctx.setLineDash(boardGridStyle.value === 'dashed' ? [3, 4] : [])
      ctx.beginPath()
      for (let gx = ox; gx <= W; gx += stepX) {
        ctx.moveTo(snap(gx), 0)
        ctx.lineTo(snap(gx), H)
      }
      for (let gy = oy; gy <= H; gy += stepY) {
        ctx.moveTo(0, snap(gy))
        ctx.lineTo(W, snap(gy))
      }
      ctx.stroke()
      ctx.setLineDash([])
    }
  }

  const raw = toRaw(ts)
  const selected = new Set(selectedTileIds.value)
  const onScreen = (r: { x: number; y: number; w: number; h: number }) =>
      r.x < W && r.y < H && r.x + r.w > 0 && r.y + r.h > 0
  for (const g of raw.groups) {
    const entry = layoutIndex.get(g.id)
    if (!entry) continue
    const {head, body} = entry
    // A group off screen costs nothing: no tiles walked, no images asked for.
    if (!onScreen(body) && !onScreen(head)) continue
    const active = selectedGroupId.value === g.id || (d?.kind === 'head' && d.group === g.id)

    if (showBoardChrome.value) {
      ctx.font = '700 10px sans-serif'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = active ? primary : muted
      const count = g.kind === 'terrain'
          ? `${pendingBuilds.has(g.id) ? t('p_tilesets_editor.pendingN', {count: pendingBuilds.get(g.id)!.variants.size}) : Object.keys(g.map || {}).length}/${terrainSlots(g).length}`
          : String(g.tiles.length)
      // Zoomed out, a name is wider than its group and ran into the next
      // one. Keep it inside the group: drop the count, then shorten the name.
      const room = Math.max(body.w, 48)
      let label = g.name.toUpperCase()
      ctx.font = '600 10px sans-serif'
      const cw = ctx.measureText(count).width + 8
      ctx.font = '700 10px sans-serif'
      let lw = ctx.measureText(label).width
      const showCount = lw + cw <= room
      if (!showCount && lw > room) {
        while (label.length > 1 && ctx.measureText(`${label}…`).width > room) label = label.slice(0, -1)
        label = `${label}…`
        lw = ctx.measureText(label).width
      }
      ctx.fillText(label, head.x, head.y + HEAD_H / 2 - 2)
      if (showCount) {
        ctx.font = '600 10px sans-serif'
        ctx.fillStyle = muted
        ctx.globalAlpha = 0.6
        ctx.fillText(count, head.x + lw + 8, head.y + HEAD_H / 2 - 2)
        ctx.globalAlpha = 1
      }
    }

    if (g.kind === 'group') {
      // A group is a flat panel a shade off the board: the checkerboard on
      // every group, over the board's grid, was three patterns at once.
      ctx.fillStyle = boardIsLight() ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)'
      ctx.fillRect(body.x, body.y, body.w, body.h)
      ctx.strokeStyle = active ? primary : border
      ctx.strokeRect(body.x + 0.5, body.y + 0.5, body.w - 1, body.h - 1)
      if (!g.tiles.length) {
        ctx.fillStyle = muted
        ctx.font = '600 10px sans-serif'
        ctx.globalAlpha = 0.7
        ctx.fillText(t('p_tilesets_editor.dragTilesHere'), body.x + 8, body.y + body.h / 2)
        ctx.globalAlpha = 1
      }
      for (const r of entry.items) {
        if (!onScreen(r)) continue
        const id = g.tiles[r.index]!
        const slug = raw.registry[String(id)] || ''
        // Only tiles you can see ask for their image, and not while a tile
        // is a speck: a 2,000-tile sheet used to request every image at once.
        const img = r.w < 2 && r.h < 2 ? (imgCache.get(slug) || null) : boardImg(slug)
        if (d?.kind === 'tile' && (d.id === id || d.others?.some(o => o.id === id))) ctx.globalAlpha = 0.3
        if (!img) {
          // Still coming in: hold its place so the group keeps its shape.
          ctx.fillStyle = muted
          ctx.globalAlpha = 0.12
          ctx.fillRect(r.x, r.y, r.w, r.h)
          ctx.globalAlpha = 1
        } else {
          const z = zoom.value
          const dw = img.naturalWidth * z
          const dh = img.naturalHeight * z
          ctx.drawImage(img, r.x + Math.floor((r.w - dw) / 2), r.y + Math.floor((r.h - dh) / 2), dw, dh)
        }
        ctx.globalAlpha = 1
        if (solidSet.value.has(id) && r.w >= 4) markSolid(ctx, r)
        if (selected.has(id)) {
          ctx.strokeStyle = primary
          ctx.lineWidth = 2
          ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2)
          ctx.lineWidth = 1
        }
        const wgt = g.random ? Number(g.weights?.[String(id)]) || 1 : 1
        if (wgt > 1 && r.w >= 24) {
          ctx.font = '700 9px sans-serif'
          ctx.fillStyle = primary
          ctx.globalAlpha = 0.9
          ctx.fillText(`×${wgt}`, r.x + 2, r.y + r.h - 6)
          ctx.globalAlpha = 1
        }
      }
    } else {
      const gridPath = new Path2D()
      const gsnap = (v: number) => Math.round(v * dpr) / dpr + 0.5 / dpr
      for (const r of entry.items) {
        if (!onScreen(r)) continue
        const slug = slotTile(g, r.index)
        const pendCv = !slug ? pendingBuilds.get(g.id)?.canvases.get(r.index) : null
        if (checker && slug) {
          ctx.fillStyle = checker
          ctx.fillRect(r.x, r.y, r.w, r.h)
        }
        const inContext = g.type !== 'corner16' && !pendCv && drawSlotContext(ctx, g, r.index, slug, r, muted)
        if (slug) {
          if (!inContext) drawTileImage(ctx, slug, r.x, r.y, r.w, r.h)
          const sid = g.map?.[String(r.index)]
          if (sid != null && solidSet.value.has(Number(sid))) markSolid(ctx, r)
        } else if (pendCv) {
          ctx.drawImage(pendCv, r.x, r.y, r.w, r.h)
        }
        gridPath.rect(gsnap(r.x), gsnap(r.y), gsnap(r.x + r.w) - gsnap(r.x), gsnap(r.y + r.h) - gsnap(r.y))
        if (activeSlot.value?.group === g.id && activeSlot.value.index === r.index) {
          ctx.fillStyle = primary
          ctx.globalAlpha = 0.12
          ctx.fillRect(r.x, r.y, r.w, r.h)
          ctx.globalAlpha = 1
          ctx.strokeStyle = primary
          ctx.lineWidth = 2
          ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2)
          ctx.lineWidth = 1
        }
        if (g.type !== 'corner16' && !Object.keys(g.map || {}).length && !pendingBuilds.has(g.id) && r.index === centerMask(g)) {
          ctx.strokeStyle = primary
          ctx.lineWidth = 2
          ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2)
          ctx.lineWidth = 1
          ctx.fillStyle = primary
          ctx.globalAlpha = 0.85
          ctx.font = `700 ${Math.max(8, Math.min(11, Math.floor(r.w / 4)))}px sans-serif`
          ctx.textAlign = 'center'
          ctx.fillText('BASE', r.x + r.w / 2, r.y + r.h / 2)
          ctx.textAlign = 'left'
          ctx.globalAlpha = 1
        }
        if (pendCv || inContext) continue
        if (g.type !== 'corner16' && !Object.keys(g.map || {}).length && !pendingBuilds.has(g.id) && r.index === centerMask(g)) continue
        const gs = slug ? 3 : Math.max(4, Math.round(r.w / 9))
        const gap = slug ? 1 : 2
        const cx = slug ? r.x + 4 + gs : r.x + r.w / 2
        const cy = slug ? r.y + r.h - 4 - gs : r.y + r.h / 2
        const dot = (dx: number, dy: number, on: boolean) => {
          ctx.fillStyle = on ? primary : muted
          ctx.globalAlpha = on ? 0.9 : 0.25
          ctx.fillRect(Math.round(cx + dx * (gs + gap) - gs / 2), Math.round(cy + dy * (gs + gap) - gs / 2), gs, gs)
          ctx.globalAlpha = 1
        }
        if (g.type === 'corner16') {
          // Corner set: the slot is which corners are terrain, nothing else.
          const c = cornerSides(r.index)
          dot(-1, -1, c.tl)
          dot(1, -1, c.tr)
          dot(-1, 1, c.bl)
          dot(1, 1, c.br)
          continue
        }
        const sides = slotSides(r.index)
        if (tileset.value?.iso) {
          // An iso set's slot is drawn as the tile it wants: one diamond,
          // with a bright edge wherever the tile must show its border --
          // the sides with no same-terrain neighbour (N is the top-right
          // edge, E bottom-right, S bottom-left, W top-left). Matching a
          // tile is then comparing two pictures.
          const hw = slug ? Math.max(6, Math.round(r.w / 7)) : Math.max(8, Math.round(r.w / 4))
          const hh = hw / 2
          const x = slug ? r.x + 6 + hw : r.x + r.w / 2
          const y = slug ? r.y + 6 + hh : r.y + r.h / 2
          const top: [number, number] = [x, y - hh], right: [number, number] = [x + hw, y]
          const bottom: [number, number] = [x, y + hh], left: [number, number] = [x - hw, y]
          ctx.beginPath()
          ctx.moveTo(...top); ctx.lineTo(...right); ctx.lineTo(...bottom); ctx.lineTo(...left)
          ctx.closePath()
          ctx.fillStyle = muted
          ctx.globalAlpha = 0.35
          ctx.fill()
          ctx.globalAlpha = 1
          const edge = (p: [number, number], q: [number, number], open: boolean) => {
            ctx.beginPath()
            ctx.moveTo(...p); ctx.lineTo(...q)
            ctx.strokeStyle = open ? primary : muted
            ctx.globalAlpha = open ? 1 : 0.5
            ctx.lineWidth = open ? Math.max(2, Math.round(hw / 5)) : 1
            ctx.stroke()
          }
          edge(top, right, !sides.n)
          edge(right, bottom, !sides.e)
          edge(bottom, left, !sides.s)
          edge(left, top, !sides.w)
          ctx.globalAlpha = 1
          ctx.lineWidth = 1
          if (g.type === 'blob47') {
            // An inner corner: both sides joined but the cell between them
            // is not -- a dot on that corner of the diamond.
            const dotAt = (p: [number, number], on: boolean) => {
              if (!on) return
              ctx.fillStyle = primary
              ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(2, hw / 6), 0, Math.PI * 2); ctx.fill()
            }
            dotAt(right, sides.n && sides.e && !sides.ne)
            dotAt(bottom, sides.e && sides.s && !sides.se)
            dotAt(left, sides.s && sides.w && !sides.sw)
            dotAt(top, sides.w && sides.n && !sides.nw)
          }
          continue
        }
        dot(0, 0, true)
        dot(0, -1, sides.n)
        dot(1, 0, sides.e)
        dot(0, 1, sides.s)
        dot(-1, 0, sides.w)
        if (g.type === 'blob47') {
          dot(1, -1, sides.ne)
          dot(1, 1, sides.se)
          dot(-1, 1, sides.sw)
          dot(-1, -1, sides.nw)
        }
      }
      ctx.strokeStyle = (selectedTileId.value != null || d?.kind === 'tile') ? primary : border
      ctx.globalAlpha = (selectedTileId.value != null || d?.kind === 'tile') ? 0.6 : 1
      ctx.lineWidth = 1 / dpr
      ctx.stroke(gridPath)
      ctx.globalAlpha = 1
      ctx.lineWidth = 1
      if (active) {
        ctx.strokeStyle = primary
        ctx.lineWidth = 1
        ctx.strokeRect(body.x + 0.5, body.y + 0.5, body.w - 1, body.h - 1)
      }
    }
  }

  if (d?.kind === 'tile' && dropSpot?.kind === 'slot') {
    ctx.strokeStyle = primary
    ctx.lineWidth = 2
    ctx.strokeRect(dropSpot.x + 1, dropSpot.y + 1, dropSpot.w - 2, dropSpot.h - 2)
    ctx.lineWidth = 1
  }
  if (d?.kind === 'tile') {
    const gz2 = zoom.value
    ctx.globalAlpha = 0.8
    drawTileImage(ctx, ts.registry[String(d.id)] || null, d.px - cellPx.value.w / 2, d.py - cellPx.value.h / 2, cellPx.value.w, cellPx.value.h)
    for (const o of d.others || []) {
      drawTileImage(ctx, ts.registry[String(o.id)] || null, d.px - cellPx.value.w / 2 + o.odx * gz2, d.py - cellPx.value.h / 2 + o.ody * gz2, cellPx.value.w, cellPx.value.h)
    }
    ctx.globalAlpha = 1
  }
}

let rafId = 0
function scheduleDraw() {
  if (import.meta.server || rafId) return
  rafId = requestAnimationFrame(() => {
    rafId = 0
    draw()
  })
}

// Redraw on any edit, and on any change of view. These were one watcher that
// JSON-stringified every group — 1,700 tile pins and all — on each pan event,
// which made it the costliest thing on the board. An edit is now a deep watch
// (it only walks the tileset when the tileset changed); a pan compares five
// numbers.
watch(tileset, () => nextTick(scheduleDraw), {deep: true, immediate: true})
watch(
    () => [zoom.value, cam.value.x, cam.value.y, selectedTileId.value, selectedGroupId.value],
    () => scheduleDraw(),
)

watch(
    () => `${zoom.value}|${cam.value.x},${cam.value.y}|${boardBg.value}|${boardGrid.value}|${boardGridStep.value}|${boardGridStyle.value}`,
    () => saveViewSoon(),
)

function boardPoint(e: PointerEvent) {
  const cv = boardEl.value!
  const rect = cv.getBoundingClientRect()
  return {x: e.clientX - rect.left, y: e.clientY - rect.top}
}

function hitAt(x: number, y: number): HitRect | null {
  let fallback: HitRect | null = null
  for (let i = layoutRects.length - 1; i >= 0; i--) {
    const r = layoutRects[i]!
    if (x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) continue
    if (r.kind === 'tile' || r.kind === 'slot') return r
    if (!fallback) fallback = r
  }
  return fallback
}

function groupById(gid: string) {
  return tileset.value?.groups.find(g => g.id === gid) || null
}

function boardDown(e: PointerEvent) {
  if (e.button !== 0) return
  const {x, y} = boardPoint(e)
  const hit = hitAt(x, y)
  if (!hit) return
  e.stopPropagation()
  boardEl.value?.setPointerCapture?.(e.pointerId)
  press = {x, y, hit, pid: e.pointerId, add: e.shiftKey || e.metaKey || e.ctrlKey}
}

function boardMove(e: PointerEvent) {
  const cv = boardEl.value
  if (!cv) return
  const {x, y} = boardPoint(e)
  if (press && !boardDrag.value && Math.hypot(x - press.x, y - press.y) > 4) {
    const h = press.hit
    const g = groupById(h.group)
    if (h.kind === 'tile' && g?.kind === 'group') {
      commit()
      const dragId = g.tiles[h.index]!
      let others: { id: number; group: string; odx: number; ody: number }[] | undefined
      if (isTileSelected(dragId) && selectedTileIds.value.length > 1) {
        const z = zoom.value
        others = []
        for (const sid of selectedTileIds.value) {
          if (sid === dragId) continue
          const sr = layoutRects.find(r2 => {
            if (r2.kind !== 'tile') return false
            const sg = groupById(r2.group)
            return sg?.kind === 'group' && sg.tiles[r2.index] === sid
          })
          if (sr) others.push({id: sid, group: sr.group, odx: (sr.x - h.x) / z, ody: (sr.y - h.y) / z})
        }
      }
      boardDrag.value = {kind: 'tile', group: h.group, index: h.index, id: dragId, px: x, py: y, ox: 0, oy: 0, others}
    } else if (h.kind === 'head' || h.kind === 'body') {
      const body = layoutRects.find(r => r.kind === 'body' && r.group === h.group)!
      commit()
      boardDrag.value = {kind: 'head', group: h.group, index: 0, id: 0, px: x, py: y, ox: press.x - body.x, oy: press.y - body.y}
    }
  }
  const d = boardDrag.value
  if (d) {
    d.px = x
    d.py = y
    if (d.kind === 'tile') {
      const hit = hitAt(x, y)
      dropSpot = hit && hit.kind === 'slot' ? hit : null
    } else {
      const g = groupById(d.group)
      if (g) {
        const z = zoom.value
        g.x = (x - d.ox - cam.value.x) / z
        g.y = (y - d.oy - cam.value.y) / z
      }
    }
    cv.style.cursor = 'grabbing'
    scheduleDraw()
    return
  }
  const hover = hitAt(x, y)
  cv.style.cursor = hover
      ? (hover.kind === 'head' || hover.kind === 'body' ? 'grab' : 'pointer')
      : ''
}

function boardUp(e: PointerEvent) {
  const cv = boardEl.value
  const ts = tileset.value
  const d = boardDrag.value
  if (d && ts) {
    if (d.kind === 'tile') {
      const from = groupById(d.group)
      const hit = hitAt(d.px, d.py)
      if (hit?.kind === 'slot' && groupById(hit.group)?.kind === 'terrain') {
        const to = groupById(hit.group)!
        if (to.type !== 'corner16' && hit.index === centerMask(to) && !Object.keys(to.map || {}).length) {
          quickBuild(to, d.id)
        } else {
          ;(to.map || (to.map = {}))[String(hit.index)] = d.id
          dirty.value = true
        }
      } else if (from?.kind === 'group') {
        let to = from
        if (hit) {
          const under = groupById(hit.group)
          if (under?.kind === 'group') to = under
        }
        if (to !== from) {
          const i = from.tiles.indexOf(d.id)
          if (i >= 0) from.tiles.splice(i, 1)
          delete from.pos?.[String(d.id)]
          to.tiles.push(d.id)
        }
        const cell = ts.cell
        const z = zoom.value
        const c = cellsOf(d.id, sheetSource.value)
        const gx = cam.value.x + (to.x ?? 0) * z
        const gy = cam.value.y + (to.y ?? 0) * z
        const nx = Math.round((d.px - (c.cols * cell.w * z) / 2 - gx) / z / cell.w) * cell.w
        const ny = Math.round((d.py - (c.rows * cell.h * z) / 2 - gy) / z / cell.h) * cell.h
        ;(to.pos || (to.pos = {}))[String(d.id)] = {x: nx, y: ny}
        for (const o of d.others || []) {
          const src = groupById(o.group)
          if (src?.kind === 'group' && src !== to) {
            const i = src.tiles.indexOf(o.id)
            if (i >= 0) src.tiles.splice(i, 1)
            delete src.pos?.[String(o.id)]
            to.tiles.push(o.id)
          }
          ;(to.pos || (to.pos = {}))[String(o.id)] = {
            x: Math.round((nx + o.odx) / cell.w) * cell.w,
            y: Math.round((ny + o.ody) / cell.h) * cell.h,
          }
        }
        dirty.value = true
      }
    } else if (d.kind === 'head') {
      const g = groupById(d.group)
      if (g) {
        g.x = Math.round((g.x ?? 0) / ts.cell.w) * ts.cell.w
        const gyStep = ts.iso ? ts.cell.w : ts.cell.h
        g.y = Math.round((g.y ?? 0) / gyStep) * gyStep
      }
      dirty.value = true
    }
  } else if (press && ts) {
    const h = press.hit
    const g = groupById(h.group)
    if ((h.kind === 'head' || h.kind === 'body') && g) {
      selectGroup(g.id)
    } else if (h.kind === 'tile' && g?.kind === 'group') {
      const id = g.tiles[h.index]
      const slotGroup = activeSlot.value ? groupById(activeSlot.value.group) : null
      if (id != null && slotGroup) {
        assignSlot(slotGroup, activeSlot.value!.index, id)
        activeSlot.value = null
      } else if (id != null) selectTile(id, press.add)
    } else if (h.kind === 'slot' && g?.kind === 'terrain') {
      slotClick(g, h.index)
    }
  }
  press = null
  boardDrag.value = null
  dropSpot = null
  if (cv) {
    cv.releasePointerCapture?.(e.pointerId)
    cv.style.cursor = ''
  }
  scheduleDraw()
}

const showAdd = ref(false)
const searchQuery = ref('')
const searchResults = ref<SharedPage[]>([])
const searching = ref(false)
const collectionSel = ref('')
const picked = ref<Record<number, string>>({})
const toRemove = ref<Record<number, boolean>>({})

const pickedCount = computed(() => Object.keys(picked.value).length)
const removeCount = computed(() => Object.keys(toRemove.value).length)

const freshResults = computed(() => searchResults.value.filter(a => !inTileset(Number(a.id))))

const applyLabel = computed(() => {
  const parts: string[] = []
  if (pickedCount.value) parts.push(t('p_tilesets_editor.addN', {count: pickedCount.value}))
  if (removeCount.value) parts.push(t('p_tilesets_editor.removeN', {count: removeCount.value}))
  return parts.length ? parts.join(' · ') : t('p_tilesets_editor.apply')
})

async function runSearch() {
  searching.value = true
  try {
    const q = searchQuery.value.trim()
    const res = await useNativeFetch<{ results: SharedPage[] }>('/coloring/shared-pages/', {
      params: {
        status: 'public', has_pages: 1, page_size: 24, page: 1,
        search: q || undefined, ordering: q ? undefined : '-updated',
      },
    })
    searchResults.value = Array.isArray(res.results) ? res.results.filter(r => r && r.id_string) : []
  } catch {
    searchResults.value = []
  } finally {
    searching.value = false
  }
}
const debouncedSearch = debounce(() => {
  collectionSel.value = ''
  runSearch()
}, 350)

const collections = ref<any[]>([])
async function fetchCollections() {
  if (!auth.isLogged) return
  try {
    const res = await useNativeFetch<any>('/coloring/collections/', {
      params: {mine: 1, page_size: 100, ordering: '-updated'},
    })
    collections.value = Array.isArray(res?.results) ? res.results : []
  } catch { collections.value = [] }
}

async function loadCollection(id: string) {
  if (!id) {
    runSearch()
    return
  }
  searching.value = true
  try {
    const detail = await useNativeFetch<any>(`/coloring/collections/${id}/`)
    const arts = Array.isArray(detail.items) ? detail.items.filter((it: any) => it?.id_string) : []
    searchQuery.value = ''
    searchResults.value = arts
  } catch {
    toast.error(t('p_tilesets_editor.couldNotLoadCollection'))
  } finally {
    searching.value = false
  }
}

// Where new tiles land: the group they were added from (its + in the list,
// or the one selected), chosen again in the dialog. They used to go into the
// first group whatever was selected, and then had to be found and dragged.
const addTarget = ref('')

// Marking edges on tiles (TerrainPainter) writes the terrain's whole map.
const showPainter = ref(false)
const painterTiles = computed(() => tiles.value.map(tl => ({id: tl.id, src: tileSrc(tl.id_string)})))
function applyPainted(map: Record<string, number>) {
  const g = activeGroup.value
  if (!g || g.kind !== 'terrain') return
  commit()
  g.map = map
  dirty.value = true
  showPainter.value = false
  scheduleDraw()
}

function openAdd(groupId?: string) {
  picked.value = {}
  toRemove.value = {}
  const sel = activeGroup.value?.kind === 'group' ? activeGroup.value.id : ''
  addTarget.value = groupId || sel || plainGroups.value[0]?.id || ''
  showAdd.value = true
  if (!searchResults.value.length) runSearch()
}

/** Moves tiles into a plain group, out of whichever group held them. A
 *  terrain keeps its slots: a tile can be a terrain piece and in a group. */
function moveTilesToGroup(ids: number[], gid: string) {
  const to = plainGroups.value.find(g => g.id === gid)
  if (!to || !ids.length) return
  commit()
  for (const g of plainGroups.value) {
    if (g === to) continue
    g.tiles = g.tiles.filter(id => !ids.includes(id))
    for (const id of ids) delete g.pos?.[String(id)]
  }
  for (const id of ids) if (!to.tiles.includes(id)) to.tiles.push(id)
  dirty.value = true
  scheduleDraw()
}

function moveSelectionTo(e: Event) {
  const el = e.target as HTMLSelectElement
  const gid = el.value
  el.value = ''
  if (!gid) return
  moveTilesToGroup([...selectedTileIds.value], gid)
  focusGroup(gid)
}

function togglePick(a: SharedPage) {
  const id = Number(a.id)
  if (inTileset(id)) return
  if (picked.value[id]) delete picked.value[id]
  else picked.value[id] = a.id_string
}

function toggleRemove(id: number) {
  if (toRemove.value[id]) delete toRemove.value[id]
  else toRemove.value[id] = true
}

function pickAll() {
  for (const a of freshResults.value) {
    picked.value[Number(a.id)] = a.id_string
  }
}

function applyChanges() {
  if (!tileset.value || (!pickedCount.value && !removeCount.value)) return
  commit()
  const added = pickedCount.value
  const removed = removeCount.value
  const home = plainGroups.value.find(g => g.id === addTarget.value) || plainGroups.value[0]
  const newIds: number[] = []
  for (const [id, idString] of Object.entries(picked.value)) {
    tileset.value.registry[id] = idString
    home?.tiles.push(Number(id))
    newIds.push(Number(id))
  }
  for (const id of Object.keys(toRemove.value)) {
    removeTileById(Number(id))
  }
  dirty.value = true
  toast.success([added && t('p_tilesets_editor.addedN', {count: added}), removed && t('p_tilesets_editor.removedN', {count: removed})].filter(Boolean).join(' · '))
  picked.value = {}
  toRemove.value = {}
  showAdd.value = false
  // Show where they went: their group in view, the new tiles selected.
  if (home && newIds.length) {
    nextTick(() => {
      focusGroup(home.id)
      selectedTileIds.value = newIds
      scheduleDraw()
    })
  }
}

const pngInput = ref<HTMLInputElement | null>(null)
const importingPng = ref(false)
const PNG_TILE_MAX = 256

function openPngImport() {
  pngInput.value?.click()
}

function rgbHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase()
}

async function pngToTile(file: File): Promise<{ ed: EditorData; thumb: string } | null> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = () => rej(new Error('decode failed'))
      i.src = url
    })
    const sw = img.naturalWidth || img.width
    const sh = img.naturalHeight || img.height
    if (!sw || !sh) return null
    const scale = Math.min(1, PNG_TILE_MAX / Math.max(sw, sh))
    const w = Math.max(1, Math.round(sw * scale))
    const h = Math.max(1, Math.round(sh * scale))
    const cv = document.createElement('canvas')
    cv.width = w
    cv.height = h
    const ctx = cv.getContext('2d', {willReadFrequently: true})!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, 0, 0, w, h)
    const data = ctx.getImageData(0, 0, w, h).data
    const colors: string[] = []
    const cidx = new Map<string, number>()
    const pixels: Record<string, number> = {}
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4
        if (data[i + 3]! < 16) continue
        const hex = rgbHex(data[i]!, data[i + 1]!, data[i + 2]!)
        let idx = cidx.get(hex)
        if (idx === undefined) { idx = colors.length; colors.push(hex); cidx.set(hex, idx) }
        pixels[`${x}_${y}`] = idx
      }
    }
    if (!colors.length) return null
    const name = (file.name.replace(/\.[^.]+$/, '') || 'Tile').slice(0, 60)
    const ed: EditorData = {
      ...cloneDeep(DEFAULT_EDITOR_DATA),
      id: generateUUID(), name, width: w, height: h, colors,
      layers: [{name: 'Layer 1', pixels, x: 0, y: 0}],
      updated: new Date().toISOString(),
    }
    return {ed, thumb: cv.toDataURL('image/png')}
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

function ensureLocalTilesetId(): string | null {
  if (!tileset.value) return null
  if (tileset.value.localId) return tileset.value.localId
  const entry = localTs.create(tileset.value.name || t('common.untitled'))
  tileset.value.localId = entry.id
  tileset.value.id_string = entry.id
  router.replace({query: {id: entry.id}})
  return entry.id
}

// Adds a tile's drawing to the open tileset: a private tile on the account,
// or in this browser for a guest. Returns its id, null when it failed.
async function storeTile(ed: EditorData, home: TileGroup, thumb?: string): Promise<number | null> {
  const ts = tileset.value
  if (!ts) return null
  if (auth.isLogged) {
    try {
      const res = await useNativeFetch<{ id: number; id_string: string }>('/coloring/shared-pages/', {
        method: 'POST',
        body: {
          name: ed.name, desc: '', tags: [],
          width: ed.width, height: ed.height,
          colors: ed.colors, layers: ed.layers,
          map_numbers: layers2MapNumbers(ed),
          is_public: false, is_tile: true,
        },
      })
      ts.registry[String(res.id)] = res.id_string
      home.tiles.push(res.id)
      if (thumb) localThumbs.set(res.id_string, thumb)
      return res.id
    } catch {
      return null
    }
  }
  const lid = ensureLocalTilesetId()
  const tile = lid ? localTs.addTile(lid, {name: ed.name, ed, thumb}) : null
  if (!tile) return null
  ts.registry[String(tile.tid)] = tile.ed.id as any
  seenTiles.add(String(tile.tid))
  home.tiles.push(tile.tid)
  localThumbs.set(tile.ed.id as any, tile.thumb)
  return tile.tid
}

// "Try an example" on an empty board: a grass and a dirt tile, and a terrain
// whose borders are built from them. Adds to the open tileset, so nothing the
// author named or grouped is replaced.
const addingExample = ref(false)
async function addExample() {
  const ts = tileset.value
  const home = ts?.groups.find(g => g.kind === 'group')
  if (!ts || !home || tiles.value.length || addingExample.value) return
  addingExample.value = true
  try {
    commit()
    const ids: number[] = []
    for (const kind of ['dirt', 'grass'] as const) {
      const ed = {
        ...cloneDeep(DEFAULT_EDITOR_DATA),
        ...exampleTile(kind, ts.cell.w, ts.cell.h),
        id: generateUUID(),
        name: t(kind === 'dirt' ? 'p_tilesets_editor.exampleDirt' : 'p_tilesets_editor.exampleGrass'),
      } as any
      const thumb = renderComposedCanvas({colors: ed.colors, map: ed.layers[0].pixels}).toDataURL('image/png')
      const id = await storeTile(ed, home, thumb)
      if (id == null) throw new Error('tile not stored')
      ids.push(id)
    }
    // Another tileset was opened while the tiles were being stored.
    if (tileset.value !== ts) return
    const [dirt, grass] = ids as [number, number]
    const terrain: TileGroup = {
      id: `t${Date.now().toString(36)}`,
      name: t('p_tilesets_editor.exampleGrass'),
      kind: 'terrain',
      type: 'wang16',
      tiles: [],
      map: {},
      builder: {style: 'auto', base: grass, under: dirt},
    }
    ts.groups.push(terrain)
    dirty.value = true
    await quickBuild(ts.groups[ts.groups.length - 1]!, grass, true)
    if (!auth.isLogged) {
      await materializePendingBuilds()
      saveLibState()
    }
    placeUnplaced()
    selectedGroupId.value = terrain.id
    track('tileset_example', {placement: 'tileset_editor'})
    nextTick(fitAll)
  } catch {
    toast.error(t('p_tilesets_editor.noTilesImported'))
  } finally {
    addingExample.value = false
    scheduleDraw()
  }
}

async function onPngFiles(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  if (!files.length || !tileset.value || importingPng.value) return
  const home = tileset.value.groups.find(g => g.kind === 'group')
  if (!home) { toast.error(t('p_tilesets_editor.noTileGroupToAddTo')); return }

  importingPng.value = true
  commit()
  let added = 0, skipped = 0
  try {
    for (const file of files) {
      const tile = await pngToTile(file)
      if (tile && await storeTile(tile.ed, home, tile.thumb) != null) added++
      else skipped++
    }
    if (added) {
      dirty.value = true
      imgCache.clear()
      scheduleDraw()
      if (!auth.isLogged) autosaveLocal()
    }
    const msg = [added && t('p_tilesets_editor.importedNTiles', {count: added}, added), skipped && t('p_tilesets_editor.nSkipped', {count: skipped})].filter(Boolean).join(' · ')
    added ? toast.success(msg) : toast.error(msg || t('p_tilesets_editor.noTilesImported'))
  } finally {
    importingPng.value = false
  }
}

onMounted(async () => {
  pruneStorageKeys('tsx_view:')
  try { showBoardChrome.value = localStorage.getItem('tsx_board_chrome') !== '0' } catch {  }
  let q = String(route.query.id || '')
  // Work from before signing in whose upload was cut off goes up first.
  const waiting = auth.isLogged ? localTs.list.value[0]?.id : ''
  if (waiting) q = await uploadLocal(waiting) || waiting
  else if (q.startsWith('local:')) q = localTs.movedTo(q)?.id_string || q
  await fetchMyTilesets()
  fetchCollections()
  runSearch()
  if ('new' in route.query) openBlank()
  else if (q) loadTileset(q)
  else if (myTilesets.value.length) loadTileset(myTilesets.value[0].id_string)
  else if (auth.isLogged) openBlank()
  else openGuestTileset()
})
/** Puts this browser's tilesets on the account; returns the slug the given one
 * got, or '' when it could not go up (it stays in the browser). */
async function uploadLocal(id: string): Promise<string> {
  await localTs.syncToCloud()
  const slug = localTs.movedTo(id)?.id_string || ''
  if (!slug) toast.error(t('p_tilesets_slicer.syncFailed'))
  return slug
}
watch(() => auth.isLogged, async (v) => {
  if (!v) return
  // The open tileset goes up with its latest edits, and stays the open one.
  const local = tileset.value?.localId
  if (local && dirty.value) saveLibState()
  const moved = local ? await uploadLocal(local) : (await localTs.syncToCloud(), '')
  await fetchMyTilesets()
  fetchCollections()
  if (moved && tileset.value?.localId === local) await loadTileset(moved)
  else if (!local && !tileset.value?.id_string && !dirty.value && myTilesets.value.length) {
    await loadTileset(myTilesets.value[0].id_string)
  }
})

// Leaving with unsaved edits asks first, as the tilemap editor does. A
// guest's tileset is kept in this browser instead: write the last edit now.
function keepLocalEdits() {
  if (dirty.value && (tileset.value?.localId || !auth.isLogged)) saveLibState()
}
const unsavedCloud = () => dirty.value && auth.isLogged && !tileset.value?.localId
const confirmDiscard = () => confirm({
  title: t('p_tilesets_editor.discardTitle'),
  message: t('p_tilesets_editor.discardMsg'),
  confirmText: t('p_tilesets_editor.discard'),
  danger: true,
})
function onBeforeUnload(e: BeforeUnloadEvent) {
  if (unsavedCloud()) e.preventDefault()
  else keepLocalEdits()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
onBeforeRouteLeave(async () => {
  if (unsavedCloud()) return await confirmDiscard()
  keepLocalEdits()
})

const faq = computed(() => [
  {q: t('p_tilesets_editor.faq0q'), a: t('p_tilesets_editor.faq0a')},
  {q: t('p_tilesets_editor.faq1q'), a: t('p_tilesets_editor.faq1a')},
  {q: t('p_tilesets_editor.faq2q'), a: t('p_tilesets_editor.faq2a')},
  {q: t('p_tilesets_editor.faq3q'), a: t('p_tilesets_editor.faq3a')},
  {q: t('p_tilesets_editor.faq4q'), a: t('p_tilesets_editor.faq4a')},
])
</script>

<template>
  <ToolLayout class="tsx-page k3-skin">
    <template #head>
      <div class="k3-head">
      <div v-if="tileset" class="editor-toolbar">

        <input ref="pngInput" type="file" accept="image/png,image/*" multiple hidden @change="onPngFiles">
        <div class="toolbar-start">
          <ui-dropdown-menu>
            <ui-tooltip :text="$t('p_tilesets_editor.tilesets')">
              <button class="toolbar-btn"><span class="icon icon-file"/></button>
            </ui-tooltip>
            <template #menu>
              <div class="file-menu">
                <button class="file-menu-item" @click="openLoad">
                  <span class="icon icon-grid"/><span>{{ $t('p_tilesets_editor.loadTileset') }}</span>
                </button>
                <button class="file-menu-item" @click="onTilesetSelect('__new__')">
                  <span class="icon icon-plus"/><span>{{ $t('common.newTileset') }}</span>
                </button>
                <button class="file-menu-item" :disabled="importingPng" @click="openPngImport">
                  <span class="icon icon-image"/><span>{{ importingPng ? $t('p_tilesets_editor.importing') : $t('p_tilesets_editor.loadPngFiles') }}</span>
                </button>
                <div class="file-menu-sep"/>
                <a
                    v-if="tileset.id_string"
                    :href="localePath(`/editor?tileset=${tileset.id_string}`)"
                    target="_blank"
                    rel="noopener"
                    class="file-menu-item"
                    :title="$t('p_tilesets_editor.editTilesInThePixelEditor2')"
                >
                  <span class="icon icon-pen"/><span>{{ $t('p_tilesets_editor.editTilesInThePixelEditor') }}</span>
                </a>
                <button class="file-menu-item" :disabled="!tiles.length || saving" @click="paintMap">
                  <span class="icon icon-rhombus"/><span>{{ $t('p_tilesets_id_string.paintMap') }}</span>
                </button>
                <button class="file-menu-item" :disabled="!tiles.length" :title="$t('p_tilesets_editor.refreshTilesReloadArtAfterEditing')" @click="refreshArt">
                  <span class="icon icon-sync"/><span>{{ $t('p_tilesets_editor.refreshTiles') }}</span>
                </button>
                <div class="file-menu-sep"/>
                <button class="file-menu-item" :disabled="!tiles.length || exporting" @click="exportPNG">
                  <span class="icon icon-download"/><span>{{ $t('common.downloadPng') }}</span>
                </button>
                <button class="file-menu-item" :disabled="!tiles.length || exporting" @click="exportJSON">
                  <span class="icon icon-download"/><span>{{ $t('common.exportJson') }}</span>
                </button>
                <button class="file-menu-item" :disabled="!tiles.length || exporting" @click="exportEngine('godot')">
                  <span class="icon icon-download"/><span>{{ $t('p_tilesets_editor.exportForGodot4') }}</span>
                </button>
                <button class="file-menu-item" :disabled="!tiles.length || exporting" @click="exportEngine('tiled')">
                  <span class="icon icon-download"/><span>{{ $t('p_tilesets_editor.exportForTiled') }}</span>
                </button>
              </div>
            </template>
          </ui-dropdown-menu>
          <ui-dropdown-menu>
            <button class="toolbar-btn" :title="$t('common.settings')"><span class="icon icon-cog"/></button>
            <template #menu>
              <div class="file-menu">
                <button class="file-menu-item" @click="showSettings = true">
                  <span class="icon icon-cog"/><span>{{ $t('p_tilesets_editor.tilesetSettings') }}</span>
                </button>
                <button class="file-menu-item" @click="openAdd()">
                  <span class="icon icon-plus"/><span>{{ $t('p_tilesets_editor.manageTiles') }}</span>
                </button>
                <button class="file-menu-item" @click="showCanvasModal = true">
                  <span class="icon icon-grid"/><span>{{ $t('p_tilesets_editor.gridSettings') }}</span>
                </button>
                <button class="file-menu-item" @click="toggleBoardChrome">
                  <span class="icon" :class="showBoardChrome ? 'icon-eye-cross' : 'icon-eye'"/>
                  <span>{{ showBoardChrome ? $t('p_tilesets_editor.hideGroupLabels') : $t('p_tilesets_editor.showGroupLabels') }}</span>
                </button>
                <div class="file-menu-sep"/>
                <button class="file-menu-item" @click="k3desk.resetLayout()">
                  <span class="icon icon-window-maximize"/><span>{{ $t('c_PXEditor.resetWindowLayout') }}</span>
                </button>
              </div>
            </template>
          </ui-dropdown-menu>
        </div>
        <div class="toolbar-main no-scrollbar">
          <div class="toolbar-group">
            <ui-tooltip :text="$t('p_tilesets_editor.undoZ')">
              <button class="toolbar-btn" :disabled="!canUndo" @click="undoTs"><span class="icon icon-undo"/></button>
            </ui-tooltip>
            <ui-tooltip :text="$t('p_tilesets_editor.redoZ')">
              <button class="toolbar-btn" :disabled="!canRedo" @click="redoTs"><span class="icon icon-redo"/></button>
            </ui-tooltip>
          </div>
          <div class="toolbar-sep"/>
          <div class="toolbar-group">
            <ui-tooltip :text="$t('p_tilesets_editor.zoomOut')">
              <button class="toolbar-btn" :disabled="zoom <= ZMIN" @click="zoomOut"><span class="icon icon-zoom-out"/></button>
            </ui-tooltip>
            <ui-tooltip :text="$t('p_tilesets_editor.zoomIn')">
              <button class="toolbar-btn" :disabled="zoom >= ZMAX" @click="zoomIn"><span class="icon icon-zoom-in"/></button>
            </ui-tooltip>
            <ui-tooltip :text="$t('p_tilesets_editor.fitAllInView')">
              <button class="toolbar-btn" @click="fitAll"><span class="fit-label">{{ $t('common.fit') }}</span></button>
            </ui-tooltip>
          </div>
          <div class="toolbar-sep"/>
          <div class="toolbar-group">
            <ui-tooltip :text="$t('p_tilesets_editor.autoArrangePackGroupsTightly')">
              <button class="toolbar-btn" :disabled="!tileset.groups.length" @click="autoArrange()">
                <span class="icon icon-arrange"/>
              </button>
            </ui-tooltip>
          </div>

          <template v-if="activeGroup">
            <div class="toolbar-sep"/>
            <div class="toolbar-group">
              <ui-tooltip
                  v-if="activeGroup.kind === 'terrain'"
                  :text="activeGroup.type === 'blob47'
                    ? $t('p_tilesets_editor.blobSetHint')
                    : activeGroup.type === 'corner16'
                      ? $t('p_tilesets_editor.cornerSetHint')
                      : $t('p_tilesets_editor.wangSetHint')"
              >
                <button class="toolbar-btn tsx-tb-type" @click="toggleTerrainType(activeGroup)">
                  {{ activeGroup.type === 'blob47' ? '47' : activeGroup.type === 'corner16' ? 'C' : '16' }}
                </button>
              </ui-tooltip>
              <ui-tooltip v-if="activeGroup.kind === 'terrain' && activeGroup.type !== 'corner16'" :text="$t('p_tilesets_editor.buildBordersGenerateEveryVariantFr')">
                <button class="toolbar-btn" @click="openBuild">
                  <span class="icon icon-auto-fix"/>
                </button>
              </ui-tooltip>
              <ui-tooltip v-if="activeGroup.kind === 'terrain' && activeGroup.type !== 'corner16'" :text="$t('p_tilesets_editor.paintEdges')">
                <button class="toolbar-btn" @click="showPainter = true">
                  <span class="icon icon-brush"/>
                </button>
              </ui-tooltip>
              <ui-tooltip v-if="activeGroup.kind === 'terrain'" :text="$t('p_tilesets_editor.fillEmptySlotsWithTheSelected')">
                <button class="toolbar-btn" :disabled="selectedTileId == null" @click="fillTerrainFromSelected(activeGroup)">
                  <span class="icon icon-bucket"/>
                </button>
              </ui-tooltip>
              <ui-tooltip v-if="activeGroup.kind === 'terrain'" :text="$t('p_tilesets_editor.relationsWhichTerrainsThisOneConne')">
                <button class="toolbar-btn" :class="{active: !!activeGroup.relations}" @click="showRelations = true">
                  <span class="icon icon-relation"/>
                </button>
              </ui-tooltip>
              <ui-tooltip v-if="activeGroup.kind === 'group'" :text="$t('p_tilesets_editor.randomVariantsPaintingWithThisGrou')">
                <button class="toolbar-btn" :class="{active: activeGroup.random}" @click="toggleRandom(activeGroup)">
                  <span class="icon icon-swap"/>
                </button>
              </ui-tooltip>
              <template v-if="activeGroup.kind === 'group' && activeGroup.random && selectedTileId != null && activeGroup.tiles.includes(selectedTileId)">
                <ui-tooltip :text="$t('p_tilesets_editor.lessLikely')">
                  <button class="toolbar-btn" :disabled="selectedWeight <= 1" @click="bumpWeight(-1)"><span class="icon icon-minus"/></button>
                </ui-tooltip>
                <span class="tsx-weight-val" :title="$t('p_tilesets_editor.weightOfTheSelectedTileIn')">×{{ selectedWeight }}</span>
                <ui-tooltip :text="$t('p_tilesets_editor.moreLikely')">
                  <button class="toolbar-btn" :disabled="selectedWeight >= 9" @click="bumpWeight(1)"><span class="icon icon-plus"/></button>
                </ui-tooltip>
              </template>
              <ui-tooltip :text="activeGroup.kind === 'group' ? $t('p_tilesets_editor.deleteGroupHint') : $t('p_tilesets_editor.deleteTerrain')">
                <button
                    class="toolbar-btn"
                    :disabled="activeGroup.kind === 'group' && plainGroups.length < 2"
                    @click="removeGroup(activeGroup.id)"
                >
                  <span class="icon icon-trash"/>
                </button>
              </ui-tooltip>
            </div>
          </template>
        </div>
        <div class="toolbar-end">
          <ui-tooltip v-if="tileset.id_string && !tileset.id_string.startsWith('local:')" :text="$t('p_tilesets_editor.openPublicPage')">
            <NuxtLinkLocale :to="`/tilesets/${tileset.id_string}`" class="toolbar-btn" :aria-label="$t('common.openPublicPage')">
              <span class="icon icon-link"/>
            </NuxtLinkLocale>
          </ui-tooltip>
          <ui-tooltip v-if="tiles.length" :text="$t('p_tilesets_id_string.paintMap')">
            <button class="toolbar-btn" :disabled="saving" :aria-label="$t('p_tilesets_id_string.paintMap')" @click="paintMap">
              <span class="icon icon-rhombus"/>
            </button>
          </ui-tooltip>
          <ui-tooltip :text="saving ? $t('common.saving') : $t('common.save')">
            <button class="publish-toolbar-btn tm-publish tm-ghost tm-save" :class="{dirty}" :disabled="saving || !dirty" :aria-label="saving ? $t('common.saving') : $t('common.save')" @click="save">
              <span class="icon" :class="saving || dirty || !tileset.id_string ? 'icon-save' : 'icon-check'"/>
              <span class="tm-publish-label">{{ saving ? $t('common.saving') : dirty || !tileset.id_string ? $t('common.save') : $t('c_PXEditor.saved') }}</span>
            </button>
          </ui-tooltip>
          <ui-tooltip :text="$t('p_tilesets_editor.publishTip')">
            <button class="publish-toolbar-btn tm-publish" :aria-label="$t('common.publish')" :disabled="saving" @click="openPublish">
              <span class="icon icon-earth"/>
              <span class="tm-publish-label">{{ $t('common.publish') }}</span>
            </button>
          </ui-tooltip>
        </div>
      </div>
      </div>
    </template>
    <div v-if="tileset" ref="deskEl" class="editor-body tsx-shell k3-desk">

      <section class="tsx-main">

        <div class="tsx-deskwrap">
        <div
            ref="stageEl"
            class="tm-stage no-scrollbar tsx-desk"
            :class="{panning: panned}"
            @pointerdown.capture="pinchDown"
            @pointermove.capture="pinchMove"
            @pointerup.capture="pinchUp"
            @pointercancel.capture="pinchUp"
            @pointerdown="stageDown"
            @pointermove="stageMove"
            @pointerup="stageUp"
            @pointercancel="stageUp"
            @click.capture="stageClickCapture"
            @wheel="onStageWheel"
        >
          <div v-if="!tiles.length" class="tsx-desk-empty">
            <p>{{ $t('p_tilesets_editor.noTilesYet') }}</p>
            <button class="btn" @click="openAdd()">
              <span class="icon icon-plus"/>
              <span>{{ $t('p_tilesets_editor.addTiles') }}</span>
            </button>
            <button v-if="!tileset?.iso" class="btn primary" :disabled="addingExample" @click="addExample">
              <span class="icon icon-grid"/>
              <span>{{ $t('p_tilesets_editor.tryExample') }}</span>
            </button>
          </div>
          <div v-else class="tsx-boardwrap">
            <ClientOnly>
              <canvas
                  ref="boardEl"
                  class="tsx-board"
                  @pointerdown="boardDown"
                  @pointermove="boardMove"
                  @pointerup="boardUp"
                  @pointercancel="boardUp"
                  @contextmenu.prevent
              />
            </ClientOnly>
          </div>

          <Transition name="tsx-pop">
            <div v-if="activeSlot" class="tsx-slotpick" role="dialog" :aria-label="$t('p_tilesets_editor.slotPickTitle')" @wheel.stop @pointerdown.stop>
              <div class="tsx-slotpick-head">
                <span class="tsx-slotpick-title">{{ $t('p_tilesets_editor.slotPickTitle') }}</span>
                <button type="button" class="tsx-selbar-btn" :title="$t('p_tilesets_editor.addTiles')" @click="openAdd()">
                  <span class="icon icon-plus"/>
                </button>
                <button v-if="slotPicks.current != null" type="button" class="tsx-selbar-btn" :title="$t('p_tilesets_editor.slotClear')" @click="clearActiveSlot()">
                  <span class="icon icon-trash"/>
                </button>
                <button type="button" class="tsx-selbar-btn" :title="$t('common.close')" @click="activeSlot = null">
                  <span class="icon icon-close"/>
                </button>
              </div>
              <input
                  v-if="tiles.length > 24"
                  v-model="slotQuery"
                  type="search"
                  class="tsx-group-filter tsx-slotpick-search"
                  :placeholder="$t('p_tilesets_editor.searchTiles')"
                  :aria-label="$t('p_tilesets_editor.searchTiles')"
              >
              <div class="tsx-slotpick-grid no-scrollbar">
                <button
                    v-for="tl in [...slotPicks.own, ...slotPicks.rest.slice(0, SLOT_PICK_MAX)]"
                    :key="tl.id"
                    type="button"
                    class="tsx-slotpick-tile"
                    :class="{on: tl.id === slotPicks.current, own: slotPicks.ownIds.has(tl.id)}"
                    :title="tl.id_string"
                    @click="pickForSlot(tl.id)"
                >
                  <span v-if="slotTileStyle(tl.id)" class="tsx-slotpick-sheet" :style="slotTileStyle(tl.id)!"/>
                  <img v-else :src="tileSrc(tl.id_string)" alt="" loading="lazy">
                </button>
              </div>
              <p v-if="slotPicks.rest.length > SLOT_PICK_MAX" class="tsx-slotpick-more text-xs text-muted">
                {{ $t('p_tilesets_editor.slotPickMore', {n: slotPicks.rest.length - SLOT_PICK_MAX}) }}
              </p>
            </div>
          </Transition>

          <Transition name="tsx-pop">
            <div v-if="selectedTile" class="tsx-selbar">
              <img :src="tileSrc(selectedTile.id_string)" alt="" class="tsx-selbar-thumb">
              <span class="tsx-selbar-name">{{ selectedTileIds.length > 1 ? $t('p_tilesets_editor.nTiles', {count: selectedTileIds.length}) : selectedTile.id_string }}</span>
              <span class="tsx-selbar-hint">{{ selectedTileIds.length > 1 ? $t('p_tilesets_editor.dragMovesTogether') : $t('p_tilesets_editor.clickTerrainSlotToPlace') }}</span>
              <select v-if="plainGroups.length > 1" class="tsx-import tsx-selbar-move" :aria-label="$t('p_tilesets_editor.moveToGroup')" @change="moveSelectionTo">
                <option value="">{{ $t('p_tilesets_editor.moveToGroup') }}</option>
                <option v-for="g in plainGroups" :key="g.id" :value="g.id">{{ g.name || $t('p_tilesets_editor.group') }}</option>
              </select>
              <ui-tooltip :text="selectionSolid ? $t('p_tilesets_editor.solidOn') : $t('p_tilesets_editor.solidOff')">
                <button class="tsx-selbar-btn" :class="{active: selectionSolid}" :aria-pressed="selectionSolid" @click="toggleSolid">
                  <span class="icon icon-square"/>
                </button>
              </ui-tooltip>
              <ui-tooltip :text="$t('p_tilesets_editor.removeSelectedDel')">
                <button class="tsx-selbar-btn danger" @click="deleteSelectedTiles">
                  <span class="icon icon-trash"/>
                </button>
              </ui-tooltip>
              <ui-tooltip :text="$t('p_tilesets_editor.deselectEsc')">
                <button class="tsx-selbar-btn" @click="selectedTileIds = []">
                  <span class="icon icon-x"/>
                </button>
              </ui-tooltip>
            </div>
          </Transition>
        </div>

        </div>

      </section>

      <Widget label class="tsx-groups-win" win="ts-groups" :title="`${$t('p_tilesets_editor.groups')} ${tileset.groups.length}`">
        <template #chip><span class="k3-chip-layers"><span class="icon icon-grid"/><b>{{ tileset.groups.length }}</b></span></template>
        <template #ctl>
          <div class="widget-ctl-group">
            <ui-tooltip :text="$t('p_tilesets_editor.addGroup')">
              <button class="widget-ctl-btn" @click="addGroup('group')">
                <span class="icon icon-plus"/>
              </button>
            </ui-tooltip>
            <ui-tooltip :text="$t('p_tilesets_editor.addTerrainAutoTileGroupWith')">
              <button class="widget-ctl-btn" @click="addGroup('terrain')">
                <span class="icon icon-rhombus"/>
              </button>
            </ui-tooltip>
          </div>
        </template>
        <div class="tsx-dock">
          <input
              v-if="tileset.groups.length > 12"
              v-model="groupQuery"
              type="search"
              class="tsx-group-filter"
              :placeholder="$t('p_tilesets_editor.filterGroups')"
              :aria-label="$t('p_tilesets_editor.filterGroups')"
          >
          <div
              v-for="g in listedGroups"
              :key="g.id"
              class="tsx-group-row"
              :class="{active: selectedGroupId === g.id}"
              @click="pickGroupFromList(g.id)"
          >
            <span v-if="g.kind === 'terrain'" class="icon icon-rhombus tsx-kind-ic" :title="$t('p_tilesets_editor.terrainAutoTile')"/>
            <span v-else class="icon icon-grid tsx-kind-ic" :title="$t('p_tilesets_editor.group')"/>
            <input v-model="g.name" type="text" class="tsx-terrain-name" :aria-label="$t('p_tilesets_editor.groupName')" @input="dirty = true">
            <em class="tsx-group-count">{{ g.kind === 'terrain' ? Object.keys(g.map || {}).length : g.tiles.length }}</em>
            <button
                v-if="g.kind === 'group'"
                type="button"
                class="tsx-mini-btn tsx-group-add"
                :title="$t('p_tilesets_editor.addTilesToGroup', {name: g.name})"
                :aria-label="$t('p_tilesets_editor.addTilesToGroup', {name: g.name})"
                @click.stop="openAdd(g.id)"
            >
              <span class="icon icon-plus"/>
            </button>
          </div>
          <button v-if="tiles.length" class="btn tsx-add-tiles" @click="openAdd()">
            <span class="icon icon-plus"/>
            <span>{{ $t('p_tilesets_editor.addTiles') }}</span>
          </button>
        </div>
      </Widget>
      <K3Guides/>
    </div>

    <template #status>
      <p class="editor-foot-hint text-xs text-muted">
        <template v-if="tileset">
          {{ $t('p_tilesets_editor.tileCount', {count: tiles.length}, tiles.length) }} ·
          {{ $t('p_tilesets_editor.cellWH', {w: tileset.cell.w, h: tileset.cell.h}) }}<template v-if="activeGroup"> ·
            {{ activeGroup.name }}</template>
        </template>
        <template v-else>{{ $t('p_tilesets_editor.noTilesetOpen') }}</template>
      </p>
    </template>

    <template #doc>
      <h1>{{ $t('p_tilesets_editor.tilesetEditor') }}</h1>
      <p v-html="$t('p_tilesets_editor.turnPixelArtIntoAGame')"/>

      <h2>{{ $t('p_tilesets_editor.buildAutoTileTerrainsWithout') }}</h2>
      <p>
        {{ $t('common.the') }} <strong>{{ $t('p_tilesets_editor.tilesetEditor') }}</strong> {{ $t('p_tilesets_editor.curatesPixelArtIntoTilesetsAdd') }} <NuxtLinkLocale to="/arts">{{ $t('p_tilesets_editor.gallery') }}</NuxtLinkLocale>{{ $t('p_tilesets_editor.setABaseCellSizeAnd') }} <strong>{{ $t('p_tilesets_editor.terrain') }}</strong> {{ $t('p_tilesets_editor.andDropOneBaseTileOn') }} <strong>{{ $t('p_tilesets_editor.buildBorders') }}</strong> {{ $t('p_tilesets_editor.composesEveryEdgeCornerAndInner') }} <strong>{{ $t('p_tilesets_editor.wang16') }}</strong> {{ $t('p_tilesets_editor.setForTopDownMapsOr') }} <strong>{{ $t('p_tilesets_editor.blob47') }}</strong> {{ $t('p_tilesets_editor.setForPlatformers') }} </p>
      <p> {{ $t('p_tilesets_editor.terrainsAreDataDrivenDeclareWhich') }} <strong>{{ $t('p_tilesets_editor.connect') }}</strong>{{ $t('p_tilesets_editor.giveThemA') }} <strong>{{ $t('p_tilesets_editor.priority2') }}</strong>{{ $t('p_tilesets_editor.andBoundariesResolveThemselvesSeam') }} <strong>{{ $t('p_tilesets_editor.weightedVariants') }}</strong> {{ $t('p_tilesets_editor.whileYouPaintSoLargeAreas') }} <strong>{{ $t('p_tilesets_editor.godot4TilesetTres') }}</strong> {{ $t('p_tilesets_editor.withTheTerrainSetsAlreadyWired') }} <strong>{{ $t('p_tilesets_editor.tiledTilesetTsx') }}</strong> {{ $t('p_tilesets_editor.whoseTerrainsLandAsWangSets') }} <strong>{{ $t('p_tilesets_editor.pngJson') }}</strong> {{ $t('p_tilesets_editor.forUnityPhaserAndCustomEngines') }} <NuxtLinkLocale to="/tilemaps/editor">{{ $t('p_tilesets_editor.tilemapEditor') }}</NuxtLinkLocale> {{ $t('p_tilesets_editor.andPaintWorldsWithTerrainAware') }} </p>
      <FreeTilesets/>

      <QnA :items="faq"/>
    </template>
    <template #extra>

    <UiModal v-if="showCanvasModal" class="canvas-modal" :title="$t('common.canvas')" @close="showCanvasModal = false">
      <template #sub><p class="publish-sub" v-html="$t('p_tilesets_editor.backgroundAmpGridOfTheBoard')"/></template>

      <div class="cv-fields">
        <div class="cv-field">
          <label class="cv-label">{{ $t('common.background') }}</label>
          <div class="cv-color-row">
            <input
                type="color"
                class="cv-color"
                :value="boardBg"
                @input="boardBg = ($event.target as HTMLInputElement).value; onBoardChange()"
            >
            <span class="cv-hex">{{ boardBg }}</span>
          </div>
          <div class="cv-opts cols-2">
            <button
                v-for="p in BOARD_PRESETS"
                :key="p.color"
                class="cv-opt"
                :class="{ active: boardBg.toLowerCase() === p.color.toLowerCase() }"
                @click="boardBg = p.color; onBoardChange()"
            >
              <span class="desk-sw" :style="{ background: p.color }"/>
              <span>{{ p.name }}</span>
            </button>
          </div>
        </div>

        <div class="cv-field">
          <label class="cv-label">{{ $t('common.grid') }}</label>
          <div class="cv-opts cols-2">
            <button class="cv-opt" :class="{ active: !boardGrid }" @click="boardGrid = false; onBoardChange()">{{ $t('common.off') }}</button>
            <button class="cv-opt" :class="{ active: boardGrid }" @click="boardGrid = true; onBoardChange()">{{ $t('common.on') }}</button>
          </div>
        </div>

        <template v-if="boardGrid">
          <div class="cv-field">
            <label class="cv-label">{{ $t('p_tilesets_editor.gridSize') }}</label>
            <div class="cv-opts cols-3">
              <button
                  v-for="s in BOARD_GRID_STEPS"
                  :key="s"
                  class="cv-opt"
                  :class="{ active: boardGridStep === s }"
                  @click="boardGridStep = s; onBoardChange()"
              >{{ s === 1 ? $t('p_tilesets_editor.oneCell') : $t('p_tilesets_editor.nCells', {count: s}) }}</button>
            </div>
          </div>
          <div class="cv-field">
            <label class="cv-label">{{ $t('common.lineStyle') }}</label>
            <div class="cv-opts cols-3">
              <button
                  v-for="st in (['solid','dashed','dots'] as const)"
                  :key="st"
                  class="cv-opt cv-cap"
                  :class="{ active: boardGridStyle === st }"
                  @click="boardGridStyle = st; onBoardChange()"
              >{{ st === 'solid' ? $t('p_tilesets_editor.lineSolid') : st === 'dashed' ? $t('p_tilesets_editor.lineDashed') : $t('p_tilesets_editor.lineDots') }}</button>
            </div>
          </div>
        </template>
      </div>

      <button class="btn primary wide" @click="showCanvasModal = false">{{ $t('common.done') }}</button>
    </UiModal>

    <UiModal v-if="showSettings && tileset" :title="$t('p_tilesets_editor.tilesetSettings')" @close="showSettings = false">
          <div class="publish-form">
            <div>
              <label class="publish-label">{{ $t('common.name') }}</label>
              <input v-model="tileset.name" type="text" class="publish-input" @input="dirty = true">
            </div>
            <div>
              <label class="publish-label">{{ $t('p_tilesets_editor.baseTileSize') }}</label>
              <div class="tsx-chips">
                <button
                    v-for="pz in CELL_CHOICES"
                    :key="pz"
                    :class="{active: tileset.cell.w === pz && tileset.cell.h === pz}"
                    @click="setCell(pz)"
                >{{ pz }}</button>
              </div>
              <div class="tsx-cell-dims tsx-modal-dims">
                <label>{{ $t('p_tilesets_editor.w') }}<input type="number" min="4" max="256" :value="tileset.cell.w"
                                @change="setCellDim('w', Number(($event.target as HTMLInputElement).value))"></label>
                <label>{{ $t('p_tilesets_editor.h') }}<input type="number" min="4" max="256" :value="tileset.cell.h"
                                @change="setCellDim('h', Number(($event.target as HTMLInputElement).value))"></label>
                <span class="text-xs text-muted">{{ $t('p_tilesets_editor.pxBaseCellForTheTilemap') }}</span>
              </div>
            </div>
            <div>
              <label class="publish-label">{{ $t('p_tilesets_editor.tileShape') }}</label>
              <div class="h-center gap-3">
                <ui-switch
                    :model-value="tileset.iso"
                    @update:model-value="tileset.iso = $event; dirty = true"
                />
                <span class="text-xs">{{ $t('common.isometric') }}</span>
                <span class="text-xs text-muted">{{ tileset.iso ? $t('p_tilesets_editor.isoOnHint') : $t('p_tilesets_editor.isoOffHint') }}</span>
              </div>
            </div>
            <div v-if="tileset.worlds.length">
              <label class="publish-label">{{ $t('p_tilesets_editor.previewWorld') }}</label>
              <select v-model="tileset.preview" class="publish-input" @change="dirty = true">
                <option value="">{{ $t('p_tilesets_editor.latestWorld') }}</option>
                <option v-for="w in tileset.worlds" :key="w.id_string" :value="w.id_string">
                  {{ w.name || $t('common.untitled') }}{{ w.status === 'public' ? '' : ` (${$t('common.private')})` }}
                </option>
              </select>
              <p class="text-xs text-muted">{{ $t('p_tilesets_editor.previewWorldHint') }}</p>
            </div>
            <div>
              <label class="publish-label">{{ $t('p_tilesets_editor.visibility') }}</label>
              <div class="h-center gap-3">
                <ui-switch
                    :model-value="tileset.status === 'public'"
                    @update:model-value="tileset.status = $event ? 'public' : 'private'; dirty = true"
                />
                <span class="text-xs">{{ $t('common.public') }}</span>
                <span class="text-xs text-muted">{{ tileset.status === 'public' ? $t('p_tilesets_editor.publicHint') : $t('p_tilesets_editor.privateHint') }}</span>
              </div>
            </div>
          </div>
          <div class="publish-actions">
            <button class="btn block" @click="showSettings = false">{{ $t('common.close') }}</button>
            <button class="btn primary block" :disabled="saving || !dirty" @click="async () => { await save(); if (!dirty) showSettings = false }">
              {{ saving ? $t('common.saving') : $t('common.save') }}
            </button>
          </div>
      </UiModal>

    <UiModal
        v-if="showPainter && activeGroup?.kind === 'terrain' && tileset"
        :title="$t('p_tilesets_editor.paintEdgesTitle', {name: activeGroup.name})"
        width="56rem"
        @close="showPainter = false"
    >
      <TerrainPainter
          :tiles="painterTiles"
          :map="activeGroup.map || {}"
          :type="activeGroup.type || 'wang16'"
          :iso="!!tileset.iso"
          :ratio="tileset.cell.h / tileset.cell.w"
          @apply="applyPainted"
          @close="showPainter = false"
      />
    </UiModal>

    <UiModal v-if="showRelations && activeGroup?.kind === 'terrain'" :title="$t('p_tilesets_editor.relationsTitle', {name: activeGroup.name})" @close="showRelations = false">
          <div class="publish-form">
            <div>
              <label class="publish-label">{{ $t('p_tilesets_editor.priority') }}</label>
              <div class="h-center gap-3">
                <ui-tooltip :text="$t('p_tilesets_editor.lowerPriority')">
                  <button class="btn tm-iconbtn" :disabled="groupPriority(activeGroup) <= 0" @click="bumpPriority(activeGroup, -1)">
                    <span class="icon icon-minus"/>
                  </button>
                </ui-tooltip>
                <span class="tsx-weight-val">{{ groupPriority(activeGroup) }}</span>
                <ui-tooltip :text="$t('p_tilesets_editor.higherPriority')">
                  <button class="btn tm-iconbtn" :disabled="groupPriority(activeGroup) >= 9" @click="bumpPriority(activeGroup, 1)">
                    <span class="icon icon-plus"/>
                  </button>
                </ui-tooltip>
                <span class="text-xs text-muted">{{ $t('p_tilesets_editor.higherPaintsItsTransitionEdgeOver') }}</span>
              </div>
            </div>
            <div>
              <label class="publish-label">{{ $t('p_tilesets_editor.connectsTo') }}</label>
              <p v-if="!otherTerrains.length" class="text-xs text-muted" v-html="$t('p_tilesets_editor.addAnotherTerrainToThisTileset')"/>
              <div v-for="t in otherTerrains" :key="t.id" class="tsx-rel-row">
                <ui-switch
                    :model-value="isConnected(activeGroup, t.id)"
                    @update:model-value="toggleConnect(activeGroup, t.id)"
                />
                <span class="tsx-rel-name">{{ t.name }}</span>
                <span class="text-xs text-muted">{{ $t('p_tilesets_editor.priorityN', {n: groupPriority(t)}) }}</span>
              </div>
              <p class="text-xs text-muted tsx-rel-help" v-html="$t('p_tilesets_editor.connectedTerrainsMergeSeamlesslyAt')"/>
            </div>
          </div>
          <div class="publish-actions">
            <button class="btn primary block" @click="showRelations = false">{{ $t('common.done') }}</button>
          </div>
      </UiModal>

    <UiModal v-if="showBuild && activeGroup?.kind === 'terrain'" class="tsx-build-modal" :title="$t('p_tilesets_editor.buildBordersTitle', {name: activeGroup.name})" @close="showBuild = false">
          <div class="tsx-build-cols">
            <div class="tsx-build-left">

              <div class="tsx-build-sec">
                <span>{{ $t('p_tilesets_editor.style') }}</span>
                <button type="button" class="tsx-build-morelink" @click="toggleBuildAdvanced">{{ buildAdvanced ? $t('p_tilesets_editor.less') : $t('p_tilesets_editor.more') }}</button>
              </div>
              <div class="tsx-chips tsx-build-style">
                <template v-if="tileset.iso">
                  <ui-tooltip :text="$t('p_tilesets_editor.reuseTheBaseTileForEvery')" position="bottom">
                    <button :class="{active: buildStyle === 'fill'}" @click="buildStyle = 'fill'">{{ $t('common.fill') }}</button>
                  </ui-tooltip>
                  <template v-if="buildAdvanced">
                    <ui-tooltip :text="$t('p_tilesets_editor.shadeTheDiamondEdgesOnlyFor')" position="bottom">
                      <button :class="{active: buildStyle === 'auto'}" @click="buildStyle = 'auto'">{{ $t('p_tilesets_editor.autoShade') }}</button>
                    </ui-tooltip>
                    <ui-tooltip :text="$t('p_tilesets_editor.compositeAHandDrawnEdgePiece')" position="bottom">
                      <button :class="{active: buildStyle === 'edge'}" @click="buildStyle = 'edge'">{{ $t('p_tilesets_editor.edgeArt') }}</button>
                    </ui-tooltip>
                  </template>
                </template>
                <template v-else>
                  <ui-tooltip :text="$t('p_tilesets_editor.shadeTheBaseTileAutomaticallyNo')" position="bottom">
                    <button :class="{active: buildStyle === 'auto'}" @click="buildStyle = 'auto'">{{ $t('p_tilesets_editor.autoShade') }}</button>
                  </ui-tooltip>
                  <ui-tooltip v-if="buildAdvanced" :text="$t('p_tilesets_editor.overlayHandDrawnEdgeAndCorner')" position="bottom">
                    <button :class="{active: buildStyle === 'edge'}" @click="buildStyle = 'edge'">{{ $t('p_tilesets_editor.edgeArt') }}</button>
                  </ui-tooltip>
                </template>
              </div>

              <div class="tsx-build-sec">{{ $t('p_tilesets_editor.sources') }}</div>
              <div class="tsx-build-slotgrid">
                <ui-tooltip v-for="s in buildSlotDefs" :key="s.key" :text="s.title" position="bottom">
                  <button
                      class="tsx-build-slot"
                      :class="{active: buildTarget === s.key}"
                      @click="buildTarget = s.key as any"
                  >
                    <span class="tsx-build-slot-thumb" :class="{empty: !slugOf(s.id)}">
                      <img v-if="slugOf(s.id)" :src="tileSrc(slugOf(s.id)!)" alt="">
                    </span>
                    <span>{{ s.label }}</span>
                  </button>
                </ui-tooltip>
              </div>
              <div v-if="buildStyle === 'edge'" class="tsx-build-slotgrid tsx-build-slotgrid-sub">
                <ui-tooltip v-for="s in buildSideDefs" :key="s.key" :text="s.title" position="bottom">
                  <button
                      class="tsx-build-slot"
                      :class="{active: buildTarget === s.key}"
                      @click="buildTarget = s.key as any"
                  >
                    <span class="tsx-build-slot-thumb" :class="{empty: !slugOf(s.id)}">
                      <img v-if="slugOf(s.id)" :src="tileSrc(slugOf(s.id)!)" alt="">
                    </span>
                    <span>{{ s.label }}</span>
                  </button>
                </ui-tooltip>
                <ui-tooltip :text="$t('p_tilesets_editor.edgeVariationsPickSeveralExtraEdge')" position="bottom">
                  <button
                      class="tsx-build-slot"
                      :class="{active: buildTarget === 'vars'}"
                      @click="buildTarget = 'vars'"
                  >
                    <span class="tsx-build-slot-thumb" :class="{empty: !buildVarIds.length}">
                      <span v-if="buildVarIds.length" class="tsx-build-varcount">+{{ buildVarIds.length }}</span>
                    </span>
                    <span>{{ $t('p_tilesets_editor.vars') }}</span>
                  </button>
                </ui-tooltip>
              </div>

              <div v-if="buildStyle === 'auto' || (buildStyle === 'edge' && !tileset.iso)" class="tsx-build-sec">{{ $t('p_tilesets_editor.options') }}</div>
              <div v-if="buildStyle === 'auto' || (buildStyle === 'edge' && !tileset.iso)" class="tsx-build-controls">
                <template v-if="buildStyle === 'auto'">
                  <ui-tooltip :text="$t('p_tilesets_editor.borderBandThicknessInPixels')" position="bottom">
                    <label class="tsx-build-field">
                      <span>{{ $t('p_tilesets_editor.depth') }}</span>
                      <input type="number" min="1" max="8" :value="buildDepth"
                             @change="buildDepth = Math.max(1, Math.min(8, Number(($event.target as HTMLInputElement).value) || 2))">
                    </label>
                  </ui-tooltip>
                  <div class="tsx-chips">
                    <ui-tooltip :text="$t('p_tilesets_editor.borderBandDarkerThanTheBase')" position="bottom">
                      <button :class="{active: buildMode === 'darken'}" @click="buildMode = 'darken'">{{ $t('p_tilesets_editor.darken') }}</button>
                    </ui-tooltip>
                    <ui-tooltip :text="$t('p_tilesets_editor.borderBandLighterThanTheBase')" position="bottom">
                      <button :class="{active: buildMode === 'lighten'}" @click="buildMode = 'lighten'">{{ $t('p_tilesets_editor.lighten') }}</button>
                    </ui-tooltip>
                  </div>
                  <ui-tooltip :text="$t('p_tilesets_editor.cutOuterCornersAt45For')" position="bottom">
                    <label class="tsx-build-switch">
                      <ui-switch :model-value="buildRounded" @update:model-value="buildRounded = $event"/>
                      <span>{{ $t('p_tilesets_editor.rounded') }}</span>
                    </label>
                  </ui-tooltip>
                  <ui-tooltip :text="$t('p_tilesets_editor.checkerDitherTheSeamBetweenBand')" position="bottom">
                    <label class="tsx-build-switch">
                      <ui-switch :model-value="buildDither" @update:model-value="buildDither = $event"/>
                      <span>{{ $t('p_tilesets_editor.dither') }}</span>
                    </label>
                  </ui-tooltip>
                </template>
                <ui-tooltip v-else-if="buildStyle === 'edge'" :text="$t('p_tilesets_editor.onlyTheTopNRowsOf')" position="bottom">
                  <label class="tsx-build-field">
                    <span>{{ $t('p_tilesets_editor.cutoff') }}</span>
                    <input type="number" min="0" max="64" :value="buildCut"
                           @change="buildCut = Math.max(0, Math.min(64, Number(($event.target as HTMLInputElement).value) || 0))">
                  </label>
                </ui-tooltip>
              </div>

              <div class="tsx-build-sec">{{ $t('p_tilesets_editor.artLibrary') }} <em>→ {{ buildTargetLabel }}</em></div>
              <div class="tm-search">
                <span class="icon icon-search"/>
                <input v-model="buildQuery" type="search" :placeholder="$t('p_tilesets_editor.searchPublicArt')" @input="debouncedBuildSearch()">
              </div>
              <div class="tsx-add-grid tsx-build-grid no-scrollbar">
                <button
                    v-for="t in buildGridItems"
                    :key="t.id"
                    class="tsx-result"
                    :class="{picked: buildPickActive(t.id as number)}"
                    :title="t.id_string"
                    @click="assignBuildPick(t.id as number)"
                >
                  <img :src="tileSrc(t.id_string)" :alt="t.id_string" loading="lazy">
                  <span v-if="buildPickActive(t.id as number)" class="tsx-result-badge icon icon-check"/>
                </button>
              </div>
              <div v-if="buildPages > 1" class="tsx-build-pager">
                <ui-tooltip :text="$t('common.previousPage')">
                  <button class="btn tm-iconbtn" :disabled="buildPage <= 1 || buildSearching" :aria-label="$t('common.previousPage')" @click="buildSearch(buildPage - 1)">‹</button>
                </ui-tooltip>
                <span>{{ buildPage }} / {{ buildPages }}</span>
                <ui-tooltip :text="$t('common.nextPage')">
                  <button class="btn tm-iconbtn" :disabled="buildPage >= buildPages || buildSearching" :aria-label="$t('common.nextPage')" @click="buildSearch(buildPage + 1)">›</button>
                </ui-tooltip>
              </div>
            </div>

            <div class="tsx-build-right">
              <div class="tsx-build-sec">{{ $t('common.preview') }}</div>
              <div class="tsx-build-body">
                <canvas ref="buildDemoEl" class="tsx-build-preview"/>
              </div>
              <div class="tsx-build-sec">{{ $t('p_tilesets_editor.allNTiles', {count: activeGroup.type === 'blob47' ? 47 : 16}) }}</div>
              <div class="tsx-build-body tsx-build-varbody no-scrollbar">
                <canvas ref="buildPreviewEl" class="tsx-build-preview"/>
              </div>
            </div>
          </div>
          <p v-if="!buildBase" class="tsx-build-hint" v-html="$t('p_tilesets_editor.pickATileForTheBase')"/>
          <p v-else-if="buildStyle === 'edge' && !buildEdge" class="tsx-build-hint" v-html="$t('p_tilesets_editor.edgeArtNeedsATileIn')"/>
          <div class="publish-actions">
            <button class="btn block" @click="showBuild = false">{{ $t('common.cancel') }}</button>
            <button
                class="btn primary block"
                :disabled="building || !buildBase || (buildStyle === 'edge' && !buildEdge)"
                @click="generateBorders()"
            >
              {{ building ? $t('p_tilesets_editor.generatingX', {x: buildProgress}) : $t(buildStyle === 'fill' ? 'p_tilesets_editor.fillNTiles' : 'p_tilesets_editor.generateNTiles', {count: activeGroup.type === 'blob47' ? 47 : 16}) }}
            </button>
          </div>
      </UiModal>

    <UiModal v-if="showAdd && tileset" class="tsx-add-modal" :title="$t('p_tilesets_editor.manageTiles')" @close="showAdd = false">
          <div class="tsx-add-src">
            <div class="tm-search tm-grow">
              <span class="icon icon-search"/>
              <input
                  v-model="searchQuery"
                  type="search"
                  :placeholder="$t('p_tilesets_editor.searchPublicPixelArt')"
                  @input="debouncedSearch()"
              >
            </div>
            <select v-model="collectionSel" class="tsx-import tsx-add-coll" @change="loadCollection(collectionSel)">
              <option value="">{{ $t('p_tilesets_editor.fromCollection') }}</option>
              <option v-for="c in collections" :key="c.id" :value="c.id">{{ c.title || c.name || $t('common.untitled') }}</option>
            </select>
          </div>
          <div class="tsx-add-body no-scrollbar">
            <span class="tm-label">
              <span>{{ $t('p_tilesets_editor.publicArt') }}</span>
              <button class="tsx-add-all" @click="pickAll">{{ $t('p_tilesets_editor.selectAll') }}</button>
            </span>
            <div v-if="searching" class="text-xs text-muted tsx-add-status">{{ $t('p_tilesets_editor.searching') }}</div>
            <p v-else-if="!freshResults.length" class="text-xs text-muted tsx-add-status">{{ $t('p_tilesets_editor.nothingFound') }}</p>
            <div v-else class="tsx-add-grid">
              <button
                  v-for="a in freshResults"
                  :key="a.id"
                  class="tsx-result"
                  :class="{picked: !!picked[a.id as number]}"
                  :title="a.name || a.id_string"
                  @click="togglePick(a)"
              >
                <img :src="tileSrc(a.id_string)" :alt="a.name || a.id_string" loading="lazy">
                <span v-if="picked[a.id as number]" class="tsx-result-badge icon icon-check"/>
              </button>
            </div>
            <template v-if="tiles.length">
              <span class="tm-label">
                <span>{{ $t('p_tilesets_editor.inTileset') }} <em>{{ tiles.length }}</em></span>
                <span class="text-xs text-muted">{{ $t('p_tilesets_editor.clickToRemove') }}</span>
              </span>
              <div class="tsx-add-grid">
                <button
                    v-for="t in tiles"
                    :key="t.id"
                    class="tsx-result added"
                    :class="{removing: toRemove[t.id]}"
                    :title="toRemove[t.id] ? $t('p_tilesets_editor.willBeRemoved') : $t('p_tilesets_editor.clickToRemoveFromTileset')"
                    @click="toggleRemove(t.id)"
                >
                  <img :src="tileSrc(t.id_string)" :alt="t.id_string" loading="lazy">
                  <span class="tsx-result-badge icon" :class="toRemove[t.id] ? 'icon-minus' : 'icon-check'"/>
                </button>
              </div>
            </template>
          </div>
          <label v-if="plainGroups.length > 1" class="tsx-add-target">
            <span>{{ $t('p_tilesets_editor.addToGroup') }}</span>
            <select v-model="addTarget" class="tsx-import">
              <option v-for="g in plainGroups" :key="g.id" :value="g.id">{{ g.name || $t('p_tilesets_editor.group') }}</option>
            </select>
          </label>
          <div class="publish-actions">
            <button class="btn block" @click="showAdd = false">{{ $t('common.cancel') }}</button>
            <button class="btn primary block" :disabled="!pickedCount && !removeCount" @click="applyChanges">
              {{ applyLabel }}
            </button>
          </div>
      </UiModal>

    <EditorLoadBrowser
        v-if="showLoad"
        :title="$t('p_tilesets_editor.loadTileset2')"
        :items="browseTilesets"
        filterable
        folder
        empty-icon="icon-select"
        :new-label="$t('common.newTileset')"
        :empty-text="$t('p_tilesets_editor.noTilesetsYet')"
        @select="pickLoad"
        @create="pickLoad('__new__')"
        @close="showLoad = false"
    />
    </template>
    <EditorPublishSheet
        v-if="showPublish && tileset"
        :heading="$t('p_tilesets_editor.publishHeading')"
        :name="tileset.name"
        :is-public="tileset.status === 'public'"
        :busy="saving"
        :defaults="[$t('common.untitled'), $t('p_tilesets_editor.myTileset'), $t('p_tilesets_id_string.untitledTileset')]"
        @close="showPublish = false"
        @submit="onPublish"
    />
  </ToolLayout>
</template>

<style scoped>
.tsx-add-tiles {
  width: 100%;
  height: 26px;
  justify-content: center;
  margin-top: 6px;
  border: 2px solid var(--k3-ink);
  border-radius: 0;
  background: var(--k3-light);
  color: var(--k3-ink);
  font-size: var(--text-2xs);
  font-weight: 600;
  box-shadow: none;
}

.tsx-add-tiles .icon { width: var(--icon-sm); height: var(--icon-sm); }


.tsx-page {
  --ctl: 34px;
  --ctl-sm: 26px;
}

.tsx-page .toolbar-btn:disabled { opacity: 0.4; cursor: default; }
.tsx-page .publish-toolbar-btn:disabled { opacity: 0.55; cursor: default; }

/* The board fills the desk: a dark well, like the pixel editor's canvas.
   The groups window floats over it (k3-editor.css). */
.tsx-main {
  position: absolute;
  inset: 0;
  z-index: 0;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--k3-well);
  box-shadow: inset 0 0 0 2px var(--k3-ink);
}

.tsx-deskwrap { position: relative; flex: 1; min-height: 0; display: flex; }
.tsx-deskwrap > .tsx-desk {
  flex: 1;
  min-width: 0;
  height: auto;
  aspect-ratio: auto;
  border: 0;
  border-radius: 0;
  background-color: transparent;
}

.k3-desk .tsx-groups-win.k3-win:not(.k3-chip-mode) { width: 220px; }

.tsx-desk {
  padding: 0;
  overflow: hidden;
  touch-action: none;
  cursor: grab;
  background-image: none;   
}

.tsx-desk.panning { cursor: grabbing; }
.tsx-desk.panning .tsx-board { pointer-events: none; }

.tsx-desk-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  color: var(--muted);
  font-size: var(--text-sm);
  text-align: center;
}

.tsx-boardwrap {
  position: absolute;
  inset: 0;
}

.tsx-board {
  position: absolute;
  inset: 0;
  display: block;
  image-rendering: pixelated;
}

.tsx-group-count {
  flex: none;
  font-style: normal;
  font-size: var(--text-2xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

/* The selection bar floats on the desk in K3 dress, as the pixel editor's
   board bar: cream, a 2px ink edge, a hard drop. */
.tsx-selbar {
  position: absolute;
  bottom: 8px;
  left: 50%;
  translate: -50% 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 4px 6px;
  background: var(--k3-cream);
  border: 0;
  border-radius: 0;
  box-shadow: inset 0 0 0 2px var(--k3-ink), 3px 3px 0 0 rgba(0, 0, 0, 0.35);
}

/* The chosen terrain slot's picker: the terrain's pieces first (tinted),
   then the rest of the set. */
/* A drawer down the board's right side, the full height: at the bottom it
   was a short strip over the very slots being filled. The board's wheel
   (zoom) and drag (pan) stop at its edge, so the list scrolls. */
.tsx-slotpick {
  position: absolute;
  /* Below the board's own corner button (open the tileset page). */
  top: calc(var(--space-6) * 3);
  right: var(--space-2);
  bottom: var(--space-2);
  z-index: 3;
  display: flex;
  flex-direction: column;
  width: min(calc(var(--space-6) * 22), calc(100% - var(--space-4)));
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: 0 8px 24px -12px rgba(0, 0, 0, 0.25);
}

.tsx-slotpick-head {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border-bottom: 1px solid var(--border);
}

.tsx-slotpick-title {
  flex: 1;
  font-size: var(--text-xs);
  color: var(--muted);
}

.tsx-slotpick-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(calc(var(--space-6) * 4), 1fr));
  align-content: start;
  gap: var(--space-1);
  padding: var(--space-2);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.tsx-slotpick-tile {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  padding: var(--space-1);
  background: var(--surface-2);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.tsx-slotpick-tile.own {
  background: color-mix(in oklab, var(--primary) 12%, var(--surface-2));
}

.tsx-slotpick-tile.on {
  border-color: var(--primary);
}

/* Inside the drawer's padding: the shared filter field is width: 100%, and
   with this margin it ran past the drawer's edge. */
.tsx-slotpick .tsx-slotpick-search {
  box-sizing: border-box;
  width: calc(100% - var(--space-2) * 2);
  margin: var(--space-2) var(--space-2) 0;
}

.tsx-slotpick-sheet {
  display: block;
  image-rendering: pixelated;
  background-repeat: no-repeat;
}

.tsx-slotpick-more {
  margin: 0;
  padding: 0 var(--space-2) var(--space-2);
}

.tsx-slotpick-tile img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

@media (hover: hover) and (pointer: fine) {
  .tsx-slotpick-tile:hover { border-color: var(--primary); }
}

.tsx-group-add {
  flex-shrink: 0;
  opacity: 0;
}

.tsx-group-row:hover .tsx-group-add,
.tsx-group-row.active .tsx-group-add,
.tsx-group-add:focus-visible {
  opacity: 1;
}

@media (hover: none) {
  .tsx-group-add { opacity: 1; }
}

.tsx-add-target {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
}

/* In the bar's K3 dress; scoped to the bar so it outranks .tsx-import,
   declared further down. The caret keeps its room on the right. */
.tsx-selbar .tsx-selbar-move {
  max-width: calc(var(--space-6) * 9);
  height: 22px;
  padding: 0 calc(var(--space-3) * 2 + var(--space-2)) 0 var(--space-2);
  border: 2px solid var(--k3-ink);
  border-radius: 0;
  background-color: var(--k3-light);
  color: var(--k3-ink);
}

.tsx-selbar-thumb {
  width: 22px;
  height: 22px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.tsx-selbar-name {
  font-size: var(--text-2xs);
  font-weight: 700;
  color: var(--foreground);
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tsx-selbar-hint {
  font-size: var(--text-2xs);
  color: var(--muted);
  white-space: nowrap;
}

.tsx-selbar-btn {
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.tsx-selbar-btn .icon { width: var(--icon-sm); height: var(--icon-sm); }
.tsx-selbar-btn:hover { background: var(--k3-paper); color: var(--foreground); }
.tsx-selbar-btn.danger:hover { color: var(--danger); }
/* Solid is on: the same red as the hatching on the board. */
.tsx-selbar-btn.active { color: var(--danger); background: color-mix(in oklab, var(--danger) 12%, transparent); }

.tsx-pop-enter-active, .tsx-pop-leave-active { transition: opacity 140ms ease, transform 140ms ease; }
.tsx-pop-enter-from, .tsx-pop-leave-to { opacity: 0; transform: translateY(6px); }

/* The groups list, inside its window: rows as the tilemap's layers (K3). */
.tsx-dock {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

/* A row's own small button (add tiles to the group): a bare glyph. */
.tsx-mini-btn {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.tsx-mini-btn .icon { width: var(--icon-sm); height: var(--icon-sm); }
.tsx-mini-btn:hover { color: var(--foreground); }

.tsx-add-src {
  display: flex;
  gap: var(--space-2);
}

.tsx-add-src .tm-search { margin-bottom: 0; }

.tsx-import {
  text-transform: none;
  letter-spacing: 0;
  height: var(--ctl-sm, 26px);
  max-width: 150px;
  padding: 0 var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--muted);
  font-size: var(--text-2xs);
  font-weight: 600;
  cursor: pointer;
}

.tsx-add-coll {
  height: var(--ctl, 34px);
  max-width: 40%;
  flex-shrink: 0;
}

.tsx-add-all {
  flex-shrink: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--primary);
  font-size: var(--text-2xs);
  font-weight: 700;
  cursor: pointer;
}

.tsx-add-all:hover { text-decoration: underline; }

.tsx-add-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  height: min(46vh, 380px);
  overflow: auto;
}

.tsx-add-status {
  padding: var(--space-5) 0;
  text-align: center;
}

.tsx-add-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--space-1);
  align-content: start;
}

.tsx-result {
  position: relative;
  aspect-ratio: 1;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
}

.tsx-result.picked {
  border-color: var(--primary);
  box-shadow: 0 0 0 1px var(--primary);
}

.tsx-result.added {
  border-color: color-mix(in oklab, var(--primary) 40%, var(--border));
}

.tsx-result.removing {
  border-color: var(--danger);
  box-shadow: 0 0 0 1px var(--danger);
  opacity: 0.6;
}

.tsx-result.removing .tsx-result-badge { color: var(--danger); }

.tsx-result img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.tsx-result-badge {
  position: absolute;
  right: 1px;
  bottom: 1px;
  width: var(--icon-sm);
  height: var(--icon-sm);
  color: var(--primary);
  background: var(--surface);
  border-radius: var(--radius-sm);
}

.tsx-group-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  padding: 0 4px;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  .tsx-group-row:hover { background: var(--k3-paper); }
}

.tsx-group-row.active { background: var(--k3-accent); }

/* A K3 field, as the tile picker's. */
.tsx-group-filter {
  width: 100%;
  height: 26px;
  margin-bottom: 6px;
  padding: 0 var(--space-2);
  border: 2px solid var(--k3-ink);
  border-radius: 0;
  background: var(--k3-light);
  color: var(--k3-ink);
  font-size: var(--text-2xs);
  font-weight: 600;
}

.tsx-kind-ic {
  flex-shrink: 0;
  width: var(--icon-sm);
  height: var(--icon-sm);
  color: var(--muted);
}

/* Scrollbars in the window: thin, the grip's colour on no track. */
.tsx-groups-win :deep(.widget-body) {
  scrollbar-width: thin;
  scrollbar-color: var(--k3-grip) transparent;
}
.tsx-groups-win :deep(.widget-body::-webkit-scrollbar) { width: 6px; height: 6px; }
.tsx-groups-win :deep(.widget-body::-webkit-scrollbar-track) { background: transparent; }
.tsx-groups-win :deep(.widget-body::-webkit-scrollbar-thumb) { background: var(--k3-grip); border-radius: 0; }

.tsx-page .file-menu-item,
.tsx-page .file-menu-item span { white-space: nowrap; }

.tsx-build-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-5);
  align-items: start;
}

@media (max-width: 767px) {
  .tsx-build-cols { grid-template-columns: 1fr; }
}

.tsx-build-left,
.tsx-build-right {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.tsx-build-grid {
  max-height: 128px;
  overflow: auto;
  align-content: start;
}

.tsx-selbar .tooltip-wrapper,
.tsx-build-pager .tooltip-wrapper,
.tsx-build-controls .tooltip-wrapper,
.tsx-build-style .tooltip-wrapper { display: inline-flex; }

.tsx-build-style .tooltip-wrapper { flex: 1; min-width: 0; }

.tsx-build-style .tooltip-wrapper > button { flex: 1; width: 100%; }

.tsx-build-slotgrid .tooltip-wrapper { display: flex; min-width: 0; }

.tsx-build-slotgrid .tooltip-wrapper > .tsx-build-slot { flex: 1; width: 100%; }

.tsx-build-sec {
  font-size: var(--text-2xs);
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted, #888);
  margin-top: var(--space-2, 0.3125rem);
}

.tsx-build-sec:first-child { margin-top: 0; }

.tsx-build-sec em {
  font-style: normal;
  color: var(--primary, #6366f1);
  text-transform: none;
  letter-spacing: 0;
}

.tsx-build-sec:has(.tsx-build-morelink) {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tsx-build-morelink {
  font-size: var(--text-2xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: none;
  color: var(--primary, #6366f1);
  background: none;
  border: 0;
  padding: 2px var(--space-1);
  cursor: pointer;
}

.tsx-build-morelink:hover { text-decoration: underline; }

.tsx-build-modal .tsx-build-style { display: flex; width: 100%; }

.tsx-build-modal .tsx-build-style button { flex: 1; min-width: 0; }

.tsx-build-slotgrid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--space-2, 0.3125rem);
}

.tsx-build-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: var(--space-2, 0.3125rem) 2px var(--space-1, 0.1875rem);
  border: 1px solid var(--border, #ddd);
  border-radius: var(--radius-sm, 6px);
  background: var(--surface, #fff);
  color: var(--muted, #888);
  font-size: var(--text-2xs);
  font-weight: 700;
  cursor: pointer;
}

.tsx-build-slot.active {
  border-color: var(--primary, #6366f1);
  color: var(--primary, #6366f1);
  box-shadow: 0 0 0 1px var(--primary, #6366f1);
}

.tsx-build-slotgrid-sub .tsx-build-slot:not(.active) { opacity: 0.75; }

.tsx-build-slot-thumb {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
      repeating-conic-gradient(color-mix(in oklab, var(--muted, #888) 14%, transparent) 0 25%, transparent 0 50%)
      0 0 / 8px 8px;
  border-radius: var(--radius-sm);
}

.tsx-build-slot-thumb.empty {
  background: none;
  border: 1px dashed var(--border, #ccc);
}

.tsx-build-slot-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.tsx-build-varcount {
  font-size: var(--text-2xs);
  font-weight: 800;
  color: var(--primary, #6366f1);
  font-variant-numeric: tabular-nums;
}

.tsx-build-hint {
  margin: 0;
  font-size: var(--text-2xs);
  color: var(--muted, #888);
  text-align: right;
}

.tsx-build-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  font-size: var(--text-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.tsx-build-modal .tsx-chips button {
  height: var(--ctl, 34px);
  min-width: 48px;
  padding: 0 var(--space-3);
  font-size: var(--text-xs);
}

.tsx-build-modal .tsx-build-field input {
  height: var(--ctl, 34px);
  width: 64px;
  font-size: var(--text-xs);
}

.tsx-build-modal .tsx-build-field,
.tsx-build-modal .tsx-build-switch { font-size: var(--text-xs); }

.tsx-build-modal .tsx-build-grid {
  grid-template-columns: repeat(5, minmax(0, 1fr));
  max-height: 180px;
}

.tsx-build-controls {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.tsx-build-field {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-2xs);
  font-weight: 700;
  color: var(--muted);
}

.tsx-build-field input {
  width: 52px;
  height: var(--ctl-sm, 26px);
  padding: 0 var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--foreground);
  font-size: var(--text-2xs);
}

.tsx-build-switch {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-2xs);
  font-weight: 700;
  color: var(--muted);
  cursor: pointer;
}

.tsx-build-body {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: var(--space-3);
  background:
      repeating-conic-gradient(color-mix(in oklab, var(--muted) 12%, transparent) 0 25%, transparent 0 50%)
      0 0 / 12px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.tsx-build-varbody { max-height: 170px; overflow: auto; }

.tsx-build-preview {
  image-rendering: pixelated;
  max-width: 100%;
}

.tsx-weight-val {
  align-self: center;
  min-width: 26px;
  text-align: center;
  font-size: var(--text-2xs);
  font-weight: 800;
  color: var(--primary);
  font-variant-numeric: tabular-nums;
}

.tsx-rel-row {
  display: flex;
  align-items: center;
  gap: var(--space-2, 0.3125rem);
  padding: var(--space-1, 0.1875rem) 0;
}

.tsx-rel-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-sm, 13px);
  font-weight: 600;
}

.tsx-rel-help {
  margin-top: var(--space-2, 0.3125rem);
}

.tsx-tb-type {
  font-size: var(--text-2xs);
  font-weight: 800;
  letter-spacing: 0.02em;
}

/* A group's name, editable in place: plain text until hovered or focused,
   then a K3 field. */
.tsx-terrain-name {
  flex: 1;
  min-width: 0;
  height: 22px;
  padding: 0 4px;
  border: 2px solid transparent;
  border-radius: 0;
  background: transparent;
  color: var(--foreground);
  font-size: var(--text-2xs);
  font-weight: 600;
}

.tsx-terrain-name:hover,
.tsx-terrain-name:focus {
  border-color: var(--k3-ink);
  background: var(--k3-light);
  outline: none;
}

.tsx-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.tsx-chips button {
  min-width: 34px;
  height: var(--ctl-sm, 26px);
  padding: 0 var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--muted);
  font-size: var(--text-2xs);
  font-weight: 700;
  cursor: pointer;
}

.tsx-chips button.active { border-color: var(--primary); color: var(--primary); }

.tsx-modal-dims { margin-top: var(--space-2); }

.tsx-cell-dims {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-size: var(--text-2xs);
  color: var(--muted);
  flex-wrap: wrap;
}

.tsx-cell-dims label {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-weight: 700;
}

.tsx-cell-dims input {
  width: 56px;
  height: var(--ctl-sm, 26px);
  padding: 0 var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--foreground);
  font-size: var(--text-2xs);
}
</style>

<style>

.tsx-add-modal {
  max-width: 520px;
  width: calc(100vw - 2rem);
}
.tsx-build-modal {
  max-width: 680px;
  width: calc(100vw - 2rem);
}
</style>
