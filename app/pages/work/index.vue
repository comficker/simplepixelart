<script setup lang="ts">
const {t} = useI18n()

const artImage = useArtImage()
import type {APIResponse, Collection, EditorData, SharedPage} from "~/types";
import {getStorageItem} from "~/helper/utils";
import {loadWorkspaceFull, saveWorkspaceFull, clearWorkspaceFull} from "~/helper/workspaceSnapshot";
import {toast} from "vue-sonner";

type Tab = 'artworks' | 'collections' | 'worlds' | 'tilesets'

type WorkItem = (SharedPage | EditorData) & {
  id: string | number
  id_string?: string
  name?: string
  width?: number
  height?: number
  status?: string
  updated?: string
  has_image?: boolean
  is_tile?: boolean
  // Where the piece is used as a tile (your sets by name, others counted).
  in_tilesets?: { id_string: string; name: string }[]
  other_tilesets?: number
}

interface CollectionItem extends Collection {
  status: string
  type: string
  items: SharedPage[] | number[]
  featured: any[][]
}

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const TABS: Tab[] = ['artworks', 'tilesets', 'worlds', 'collections']
const tab = ref<Tab>(TABS.includes(route.query.tab as Tab) ? route.query.tab as Tab : 'artworks')

const TAB_META: Record<Tab, { label: string; icon: string; auth?: boolean }> = {
  artworks: {label: t('p_work.artworks'), icon: 'icon-grid'},
  tilesets: {label: t('p_work.tilesets'), icon: 'icon-select'},
  worlds: {label: t('p_work.worlds'), icon: 'icon-grid'},
  collections: {label: t('p_work.collections'), icon: 'icon-rhombus', auth: true},
}
const activeTabMeta = computed(() => TAB_META[tab.value])

function setTab(t: Tab) {
  if (TAB_META[t].auth && !auth.isLogged) return
  tab.value = t
}

watch(tab, (v) => {
  const q = {...route.query}
  if (v === 'artworks') delete q.tab
  else q.tab = v
  router.replace({query: q})
})

const selectMode = ref(false)
const selectedIds = ref<Set<string | number>>(new Set())
const confirmingBulk = ref(false)
let bulkConfirmTimer: ReturnType<typeof setTimeout> | null = null
const bulkDeleting = ref(false)
let lastSelectedId: string | number | null = null

const selectedCount = computed(() => selectedIds.value.size)

function toggleSelectMode() {
  selectMode.value = !selectMode.value
  if (!selectMode.value) deselectAll()
}

function deselectAll() {
  selectedIds.value = new Set()
  confirmingBulk.value = false
  lastSelectedId = null
  if (bulkConfirmTimer) clearTimeout(bulkConfirmTimer)
}

function toggleSelected(id: string | number) {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
  confirmingBulk.value = false
}

const visibleIds = computed<(string | number)[]>(() => {
  if (tab.value === 'artworks') return filteredWorks.value.map(w => w.id)
  if (tab.value === 'collections') return pagedColls.value.map(c => c.id as number)
  if (tab.value === 'worlds') return pagedWorlds.value.map(w => w.id)
  return pagedTilesets.value.map(t => t.id)
})

function onSelectClick(e: MouseEvent, id: string | number) {
  if (e.shiftKey && lastSelectedId != null && lastSelectedId !== id) {
    const ids = visibleIds.value
    const a = ids.indexOf(lastSelectedId)
    const b = ids.indexOf(id)
    if (a !== -1 && b !== -1) {
      const [lo, hi] = a < b ? [a, b] : [b, a]
      const next = new Set(selectedIds.value)
      for (let i = lo; i <= hi; i++) next.add(ids[i]!)
      selectedIds.value = next
      confirmingBulk.value = false
      lastSelectedId = id
      return
    }
  }
  toggleSelected(id)
  lastSelectedId = id
}

watch(tab, () => {
  selectMode.value = false
  deselectAll()
})

async function bulkDelete() {
  if (!selectedCount.value || bulkDeleting.value) return
  if (!confirmingBulk.value) {
    confirmingBulk.value = true
    if (bulkConfirmTimer) clearTimeout(bulkConfirmTimer)
    bulkConfirmTimer = setTimeout(() => { confirmingBulk.value = false }, 3000)
    if (tab.value === 'artworks') {
      const used = filteredWorks.value.filter(w => selectedIds.value.has(w.id) && usesOf(w)).length
      if (used) toast.warning(t('p_work.selectedInTilesets', used, {count: used}))
    }
    return
  }
  if (bulkConfirmTimer) clearTimeout(bulkConfirmTimer)
  confirmingBulk.value = false
  bulkDeleting.value = true
  const ids = new Set(selectedIds.value)
  try {
    if (tab.value === 'artworks') {
      await Promise.all([...ids].map(async (id) => {
        if (auth.isLogged && typeof id === 'number') {
          await useNativeFetch(`/coloring/shared-pages/${id}/`, {method: 'DELETE'})
        }
        await purgeLocalArt(id)
        purgeLocalTile(id)
      }))
      workspaces.value = workspaces.value.filter(w => !ids.has(w.id))
      if (!workspaces.value.length && workPage.value > 1) workPage.value--
      else if (auth.logged?.id) fetchWorks()
    } else if (tab.value === 'collections') {
      await Promise.all([...ids].map(id => useNativeFetch(`/coloring/collections/${id}/`, {method: 'DELETE'})))
      collections.value = collections.value.filter(c => !ids.has(c.id!))
    } else if (tab.value === 'worlds') {
      if (auth.isLogged) {
        const rows = worldsList.value.filter(w => ids.has(w.id))
        await Promise.all(rows.map(w => useNativeFetch(`/coloring/worlds/${w.id_string}/`, {method: 'DELETE'})))
      } else {
        try { localStorage.removeItem(FREESTYLE_KEY) } catch {  }
      }
      worldsList.value = worldsList.value.filter(w => !ids.has(w.id))
    } else {
      const rows = tilesetsList.value.filter(t => ids.has(t.id))
      if (auth.isLogged) {
        await Promise.all(rows.map(t => useNativeFetch(`/coloring/tilesets/${t.id_string}/`, {method: 'DELETE'})))
        const slugs = new Set(rows.map(t => t.id_string))
        worldsList.value = worldsList.value.filter(w => !slugs.has(w.tileset_id_string))
      } else {
        rows.forEach(t => localTs.remove(String(t.id)))
      }
      tilesetsList.value = tilesetsList.value.filter(t => !ids.has(t.id))
    }
    toast.success(t('p_work.deletedNItems', ids.size, {count: ids.size}))
    deselectAll()
  } catch {
    toast.error(t('p_work.someDeletesFailed'))
    if (tab.value === 'artworks') fetchWorks()
    else if (tab.value === 'collections') fetchCollections()
    else if (tab.value === 'worlds') fetchWorlds()
    else fetchTilesets()
    deselectAll()
  } finally {
    bulkDeleting.value = false
  }
}

useCustomSeoMeta({
  title: () => t('p_work.seoTitle'),
  description: () => t('p_work.seoDescription'),
  canonical: "https://simplepixelart.com/work",
  robots: 'noindex, follow',
})

type SortKey = 'newest' | 'oldest' | 'name-az' | 'name-za'
const sortBy = ref<SortKey>('newest')
const SORT_META: Record<SortKey, { label: string; ordering: string }> = {
  'newest': {label: t('p_work.newest'), ordering: '-updated'},
  'oldest': {label: t('p_work.oldest'), ordering: 'updated'},
  'name-az': {label: t('p_work.nameAZ'), ordering: 'name'},
  'name-za': {label: t('p_work.nameZA'), ordering: '-name'},
}

function sortItems<T extends { name?: string; title?: string; updated?: string }>(list: T[]): T[] {
  const name = (i: T) => (i.name || (i as any).title || '').toLowerCase()
  const time = (i: T) => Date.parse(i.updated || '') || 0
  const sorted = [...list]
  switch (sortBy.value) {
    case 'newest': sorted.sort((a, b) => time(b) - time(a)); break
    case 'oldest': sorted.sort((a, b) => time(a) - time(b)); break
    case 'name-az': sorted.sort((a, b) => name(a).localeCompare(name(b))); break
    case 'name-za': sorted.sort((a, b) => name(b).localeCompare(name(a))); break
  }
  return sorted
}

const workspaces = ref<WorkItem[]>([])
const loadingWorks = ref(false)
const workFilter = ref<'all' | 'public' | 'private'>('all')
// Art first: a slicer run puts hundreds of fresh tiles on top of the list.
// 'loose' = tiles no tileset uses any more, to clear out.
type TileFilter = 'all' | 'art' | 'tiles' | 'loose'
const TILE_FILTERS: TileFilter[] = ['art', 'tiles', 'loose', 'all']
const workTileFilter = ref<TileFilter>('art')
const confirmingWorkId = ref<string | number | null>(null)
let workConfirmTimer: ReturnType<typeof setTimeout> | null = null

const {pageSize} = useResultsCols()
const PAGE_SIZE = computed(() => pageSize(30))
const workPage = ref(1)
const workNumPages = ref(1)
const workCount = ref(0)

async function fetchWorks() {
  loadingWorks.value = true
  try {
    if (auth.logged?.id) {
      const status = workFilter.value === 'public' ? 'public'
          : workFilter.value === 'private' ? 'draft,pending' : undefined
      const res = await useNativeFetch<APIResponse<SharedPage>>(`/coloring/shared-pages/`, {
        params: {
          user: auth.logged.username,
          page: workPage.value,
          page_size: PAGE_SIZE.value,
          is_template: true,
          ordering: SORT_META[sortBy.value].ordering,
          ...(status ? {status} : {}),
          ...(workTileFilter.value === 'tiles' ? {is_tile: true}
              : workTileFilter.value === 'loose' ? {is_tile: true, loose: 1}
                  : workTileFilter.value === 'art' ? {is_tile: false} : {}),
        },
      })
      workspaces.value = res.results as WorkItem[]
      workNumPages.value = res.num_pages || 1
      workCount.value = res.count || 0
    } else {
      localTs.reload()
      const byId = new Map<string, WorkItem>()
      for (const ts of localTs.list.value) {
        for (const tile of ts.tiles) {
          const key = String(tile.ed.id)
          const item = byId.get(key) || {...tile.ed, is_tile: true, in_tilesets: [], other_tilesets: 0} as WorkItem
          item.in_tilesets!.push({id_string: String(ts.id), name: ts.name})
          byId.set(key, item)
        }
      }
      const tiles = [...byId.values()]
      const tileIds = new Set(byId.keys())
      const boards = (Object.values(getStorageItem('workspaces')) as WorkItem[])
          .filter(b => !tileIds.has(String(b.id)))
          .map(b => ({...b, is_tile: false}))
      workspaces.value = [...boards, ...tiles]
    }
  } finally {
    loadingWorks.value = false
  }
}

watch([workFilter, workTileFilter], () => {
  workPage.value = 1
  if (auth.logged?.id) fetchWorks()
})
watch(sortBy, () => {
  workPage.value = 1
  collPage.value = 1
  worldPage.value = 1
  tilesetPage.value = 1
  if (auth.logged?.id) fetchWorks()
})
watch(workPage, () => {
  if (auth.logged?.id) fetchWorks()
})

function isCloud(item: WorkItem): boolean {
  return typeof item.id === 'number' && !!item.id_string
}

const failedThumb = reactive<Record<string | number, boolean>>({})

// Animated pieces: a GIF badge on the card, and the animation plays while the
// pointer rests on it. List rows carry `is_anim` but not the frames, so a
// cloud piece's frames are fetched the first time it is hovered, then kept.
type AnimData = {frames: any[], shared?: any[], fps?: number, loop?: boolean, width: number, height: number, colors: string[]}
const animCache = shallowReactive<Record<string, AnimData | null>>({})
const hoveredAnim = ref<string | number | null>(null)

function isAnim(item: WorkItem): boolean {
  return (item as any).is_anim ?? (((item.meta as any)?.animation?.frames?.length || 0) > 1)
}

function animFrom(page: any): AnimData | null {
  const a = page?.meta?.animation
  if (!a?.frames?.length) return null
  // Always loops here: a one-shot would play once and sit still under the pointer.
  return {frames: a.frames, shared: a.shared, fps: a.fps, loop: true, width: page.width, height: page.height, colors: page.colors}
}

async function playAnim(item: WorkItem) {
  if (!isAnim(item)) return
  hoveredAnim.value = item.id
  const key = String(item.id)
  if (key in animCache) return
  if (!isCloud(item)) {
    animCache[key] = animFrom(item)
    return
  }
  animCache[key] = null
  try {
    animCache[key] = animFrom(await useNativeFetch(`/coloring/shared-pages/${item.id}/`))
  } catch {
    delete animCache[key]
  }
}

function artUrl(idString: string): string {
  return artImage(idString)
}

function thumbUrl(item: WorkItem): string {
  return artUrl(item.id_string!)
}

function registryPreview(reg: Record<string, string> | null | undefined): string[] {
  return Object.values(reg || {}).slice(0, 4)
}

async function purgeLocalArt(id: string | number) {
  const key = id.toString()
  try {
    const ws = getStorageItem('workspaces')
    if (ws[key] !== undefined) {
      delete ws[key]
      localStorage.setItem('workspaces', JSON.stringify(ws))
    }
    const hs = getStorageItem('histories')
    if (hs[key] !== undefined) {
      delete hs[key]
      localStorage.setItem('histories', JSON.stringify(hs))
    }
    const full = await loadWorkspaceFull()
    if (full && Array.isArray(full.boards)) {
      const kept = full.boards.filter((b: any) => String(b?.data?.id) !== key)
      if (kept.length !== full.boards.length) {
        if (kept.length <= 1) {
          await clearWorkspaceFull()
          if (kept[0]?.data?.id != null) localStorage.setItem('workspace_current', String(kept[0].data.id))
        } else {
          const removedIdx = full.boards.findIndex((b: any) => String(b?.data?.id) === key)
          let ai = full.activeIndex ?? 0
          if (removedIdx <= ai) ai = Math.max(0, ai - 1)
          await saveWorkspaceFull({boards: kept, activeIndex: Math.min(ai, kept.length - 1)})
        }
      }
    }
    if (localStorage.getItem('workspace_current') === key) {
      localStorage.setItem('workspace_current', '')
    }
  } catch {  }
}

function purgeLocalTile(id: string | number) {
  const key = String(id)
  for (const ts of localTs.list.value) {
    const tile = ts.tiles.find(t => String(t.ed.id) === key)
    if (tile) localTs.removeTile(ts.id, tile.key)
  }
}

async function destroyWork(item: WorkItem) {
  if (confirmingWorkId.value !== item.id) {
    confirmingWorkId.value = item.id
    if (workConfirmTimer) clearTimeout(workConfirmTimer)
    workConfirmTimer = setTimeout(() => {
      confirmingWorkId.value = null
    }, 3000)
    return
  }
  if (workConfirmTimer) clearTimeout(workConfirmTimer)
  confirmingWorkId.value = null

  const idx = workspaces.value.findIndex(w => w.id === item.id)
  if (idx !== -1) workspaces.value.splice(idx, 1)

  try {
    if (auth.isLogged && typeof item.id === 'number') {
      await useNativeFetch<APIResponse<SharedPage>>(`/coloring/shared-pages/${item.id}/`, {
        method: "DELETE",
      })
    }
    await purgeLocalArt(item.id)
    purgeLocalTile(item.id)
    toast.success(t('p_work.deleted'))
    if (!workspaces.value.length && workPage.value > 1) workPage.value--
  } catch {
    toast.error(t('p_work.deleteFailed'))
    if (idx !== -1) workspaces.value.splice(idx, 0, item)
  }
}

function isPublic(w: WorkItem): boolean {
  return w.status === 'public'
}

function tileFilterLabel(f: TileFilter): string {
  return f === 'all' ? t('p_work.allTypes') : f === 'art' ? t('p_work.art')
      : f === 'tiles' ? t('common.tiles') : t('p_work.looseTiles')
}

// How many tilesets lose this piece if it is deleted.
function usesOf(w: WorkItem): number {
  return (w.in_tilesets?.length || 0) + (w.other_tilesets || 0)
}

function statusClass(w: {status?: string}): string {
  if (w.status === 'public') return 'badge-public'
  if (w.status === 'pending') return 'badge-pending'
  return 'badge-draft'
}

const localFilteredWorks = computed(() => {
  let list = workspaces.value
  if (workTileFilter.value === 'art') list = list.filter(w => !w.is_tile)
  else if (workTileFilter.value === 'tiles') list = list.filter(w => w.is_tile)
  else if (workTileFilter.value === 'loose') list = list.filter(w => w.is_tile && !usesOf(w))
  if (workFilter.value !== 'all') {
    const wantPublic = workFilter.value === 'public'
    list = list.filter(w => isPublic(w) === wantPublic)
  }
  return sortItems(list)
})

const filteredWorks = computed(() => {
  if (auth.logged?.id) return workspaces.value
  const start = (workPage.value - 1) * PAGE_SIZE.value
  return localFilteredWorks.value.slice(start, start + PAGE_SIZE.value)
})

const workNumPagesShown = computed(() =>
    auth.logged?.id ? workNumPages.value : Math.max(1, Math.ceil(localFilteredWorks.value.length / PAGE_SIZE.value)),
)

const collections = ref<CollectionItem[]>([])
const loadingColls = ref(false)
const collFilter = ref<'all' | 'public' | 'private'>('all')
const confirmingCollId = ref<number | null>(null)
let collConfirmTimer: ReturnType<typeof setTimeout> | null = null
const showCreateColl = ref(false)

async function fetchCollections() {
  if (!auth.logged?.id) return
  loadingColls.value = true
  try {
    const res = await useNativeFetch<APIResponse<CollectionItem>>('/coloring/collections/', {
      params: {mine: 1, page_size: 100, ordering: '-updated'},
    })
    collections.value = res.results
    loadCovers()
  } catch {
    toast.error(t('p_work.couldNotLoadCollections'))
  } finally {
    loadingColls.value = false
  }
}

function onCollCreated(created: CollectionItem) {
  collections.value.unshift(created)
  showCreateColl.value = false
}

async function destroyColl(c: CollectionItem) {
  if (confirmingCollId.value !== c.id) {
    confirmingCollId.value = c.id!
    if (collConfirmTimer) clearTimeout(collConfirmTimer)
    collConfirmTimer = setTimeout(() => {
      confirmingCollId.value = null
    }, 3000)
    return
  }
  if (collConfirmTimer) clearTimeout(collConfirmTimer)
  confirmingCollId.value = null

  const idx = collections.value.findIndex(x => x.id === c.id)
  if (idx !== -1) collections.value.splice(idx, 1)

  try {
    await useNativeFetch(`/coloring/collections/${c.id}/`, {method: 'DELETE'})
    toast.success(t('p_work.deleted'))
  } catch {
    toast.error(t('p_work.deleteFailed'))
    if (idx !== -1) collections.value.splice(idx, 0, c)
  }
}

const {covers, coverFailed: failedCover, loadCovers} = useCollectionCovers(() => collections.value)

function coverUrl(c: CollectionItem): string | null {
  return covers.value[c.id!] || null
}

const filteredColls = computed(() => {
  const list = collFilter.value === 'all' ? collections.value
      : collections.value.filter(c => c.status === collFilter.value)
  return sortItems(list)
})

const collPage = ref(1)
watch(collFilter, () => { collPage.value = 1 })
const collNumPages = computed(() => Math.max(1, Math.ceil(filteredColls.value.length / PAGE_SIZE.value)))
const pagedColls = computed(() => {
  const start = (collPage.value - 1) * PAGE_SIZE.value
  return filteredColls.value.slice(start, start + PAGE_SIZE.value)
})

const tilesetsList = ref<any[]>([])
const loadingTilesets = ref(false)
const confirmingTilesetId = ref<number | string | null>(null)
let tilesetConfirmTimer: ReturnType<typeof setTimeout> | null = null

const localTs = useLocalTilesets()

async function fetchTilesets() {
  loadingTilesets.value = true
  try {
    if (auth.logged?.id) {
      const res = await useNativeFetch<any>('/coloring/tilesets/', {params: {page_size: 100}})
      tilesetsList.value = (Array.isArray(res?.results) ? res.results : []).map(t => ({
        ...t,
        previewImgs: registryPreview(t.meta?.registry).map(artUrl),
        editUrl: `/tilesets/editor?id=${t.id_string}`,
      }))
    } else {
      tilesetsList.value = localTs.list.value.map(t => ({
        id: t.id, id_string: t.id, name: t.name, status: 'draft', local: true,
        tileCount: t.tiles.length,
        previewImgs: t.tiles.slice(0, 4).map(x => x.thumb),
        editUrl: `/tilesets/editor?id=${t.id}`,
      }))
    }
  } catch {
    if (auth.logged?.id) toast.error(t('p_work.couldNotLoadTilesets'))
  } finally {
    loadingTilesets.value = false
  }
}

async function destroyTileset(t: any) {
  if (confirmingTilesetId.value !== t.id) {
    confirmingTilesetId.value = t.id
    if (tilesetConfirmTimer) clearTimeout(tilesetConfirmTimer)
    tilesetConfirmTimer = setTimeout(() => { confirmingTilesetId.value = null }, 3000)
    return
  }
  if (tilesetConfirmTimer) clearTimeout(tilesetConfirmTimer)
  confirmingTilesetId.value = null
  const idx = tilesetsList.value.findIndex(x => x.id === t.id)
  if (idx !== -1) tilesetsList.value.splice(idx, 1)
  if (t.local) {
    localTs.remove(String(t.id))
    toast.success(t('p_work.deleted'))
    return
  }
  try {
    await useNativeFetch(`/coloring/tilesets/${t.id_string}/`, {method: 'DELETE'})
    worldsList.value = worldsList.value.filter(w => w.tileset_id_string !== t.id_string)
    toast.success(t('p_work.deleted'))
  } catch {
    toast.error(t('p_work.deleteFailed'))
    if (idx !== -1) tilesetsList.value.splice(idx, 0, t)
  }
}

const worldsList = ref<any[]>([])
const loadingWorlds = ref(false)
const confirmingWorldId = ref<number | string | null>(null)
let worldConfirmTimer: ReturnType<typeof setTimeout> | null = null

const FREESTYLE_KEY = 'spa_tilemap_freestyle_v1'

function readLocalWorld(): any[] {
  if (typeof localStorage === 'undefined') return []
  let saved: any = null
  try { saved = JSON.parse(localStorage.getItem(FREESTYLE_KEY) || 'null') } catch { return [] }
  const registry = saved?.registry || {}
  const layers = Array.isArray(saved?.config?.layers) ? saved.config.layers : []
  const hasCells = layers.some((l: any) => l?.cells && Object.keys(l.cells).length)
  if (!hasCells) return []
  return [{
    id: 'local-world', id_string: '', name: t('p_work.freeStyleMap'), status: 'draft', local: true,
    registry, previewImgs: registryPreview(registry).map(artUrl),
    editUrl: '/tilemaps/editor',
  }]
}

async function fetchWorlds() {
  loadingWorlds.value = true
  try {
    if (auth.logged?.id) {
      const res = await useNativeFetch<any>('/coloring/worlds/', {params: {mine: 1, page_size: 100}})
      worldsList.value = (Array.isArray(res?.results) ? res.results : []).map(w => ({
        ...w,
        previewImgs: registryPreview(w.registry).map(artUrl),
        editUrl: `/tilemaps/editor?world=${w.id_string}`,
      }))
    } else {
      worldsList.value = readLocalWorld()
    }
  } catch {
    if (auth.logged?.id) toast.error(t('p_work.couldNotLoadWorlds'))
  } finally {
    loadingWorlds.value = false
  }
}

async function destroyWorld(w: any) {
  if (confirmingWorldId.value !== w.id) {
    confirmingWorldId.value = w.id
    if (worldConfirmTimer) clearTimeout(worldConfirmTimer)
    worldConfirmTimer = setTimeout(() => { confirmingWorldId.value = null }, 3000)
    return
  }
  if (worldConfirmTimer) clearTimeout(worldConfirmTimer)
  confirmingWorldId.value = null
  const idx = worldsList.value.findIndex(x => x.id === w.id)
  if (idx !== -1) worldsList.value.splice(idx, 1)
  if (w.local) {
    try { localStorage.removeItem(FREESTYLE_KEY) } catch {  }
    toast.success(t('p_work.deleted'))
    return
  }
  try {
    await useNativeFetch(`/coloring/worlds/${w.id_string}/`, {method: 'DELETE'})
    toast.success(t('p_work.deleted'))
  } catch {
    toast.error(t('p_work.deleteFailed'))
    if (idx !== -1) worldsList.value.splice(idx, 0, w)
  }
}

type StatusFilter = 'all' | 'public' | 'private'
const worldFilter = ref<StatusFilter>('all')
const tilesetFilter = ref<StatusFilter>('all')
const worldPage = ref(1)
const tilesetPage = ref(1)
watch(worldFilter, () => { worldPage.value = 1 })
watch(tilesetFilter, () => { tilesetPage.value = 1 })

const filteredWorlds = computed(() => sortItems(worldFilter.value === 'all'
    ? worldsList.value
    : worldsList.value.filter(w => (w.status === 'public') === (worldFilter.value === 'public'))))
const worldNumPages = computed(() => Math.max(1, Math.ceil(filteredWorlds.value.length / PAGE_SIZE.value)))
const pagedWorlds = computed(() => filteredWorlds.value.slice((worldPage.value - 1) * PAGE_SIZE.value, worldPage.value * PAGE_SIZE.value))

const filteredTilesets = computed(() => sortItems(tilesetFilter.value === 'all'
    ? tilesetsList.value
    : tilesetsList.value.filter(t => (t.status === 'public') === (tilesetFilter.value === 'public'))))
const tilesetNumPages = computed(() => Math.max(1, Math.ceil(filteredTilesets.value.length / PAGE_SIZE.value)))
const pagedTilesets = computed(() => filteredTilesets.value.slice((tilesetPage.value - 1) * PAGE_SIZE.value, tilesetPage.value * PAGE_SIZE.value))

const curFilter = computed<StatusFilter>({
  get: () => tab.value === 'artworks' ? workFilter.value
      : tab.value === 'collections' ? collFilter.value
          : tab.value === 'worlds' ? worldFilter.value : tilesetFilter.value,
  set: (v) => {
    if (tab.value === 'artworks') workFilter.value = v
    else if (tab.value === 'collections') collFilter.value = v
    else if (tab.value === 'worlds') worldFilter.value = v
    else tilesetFilter.value = v
  },
})

const curPage = computed<number>({
  get: () => tab.value === 'artworks' ? workPage.value
      : tab.value === 'collections' ? collPage.value
          : tab.value === 'worlds' ? worldPage.value : tilesetPage.value,
  set: (v) => {
    if (tab.value === 'artworks') workPage.value = v
    else if (tab.value === 'collections') collPage.value = v
    else if (tab.value === 'worlds') worldPage.value = v
    else tilesetPage.value = v
  },
})

const curNumPages = computed(() => tab.value === 'artworks' ? workNumPagesShown.value
    : tab.value === 'collections' ? collNumPages.value
        : tab.value === 'worlds' ? worldNumPages.value : tilesetNumPages.value)

const curCount = computed(() => tab.value === 'artworks'
    ? (auth.logged?.id ? workCount.value : localFilteredWorks.value.length)
    : tab.value === 'collections' ? filteredColls.value.length
        : tab.value === 'worlds' ? filteredWorlds.value.length : filteredTilesets.value.length)

const privateChipLabel = computed(() => tab.value === 'artworks' ? t('p_work.draft') : t('common.private'))

function statusIcon(status?: string): string {
  if (status === 'public') return 'icon-earth'
  if (status === 'pending') return 'icon-clock'
  return 'icon-earth-off'
}

function statusTitle(status?: string): string {
  if (status === 'public') return t('common.public')
  if (status === 'pending') return t('p_work.pendingReview')
  return t('p_work.privateDraft')
}

onMounted(() => {
  fetchWorks()
  fetchTilesets()
  fetchWorlds()
  if (auth.isLogged) fetchCollections()
})
</script>

<template>
  <BrowseLayout class="work-page" :title="$t('p_work.yourWork')" :desc="$t('p_work.everythingYouHaveMade')">
    <template #actions>
      <NuxtLinkLocale v-if="tab === 'artworks'" to="/editor?new=true" class="btn primary">
        <span class="icon icon-plus"/><span>{{ $t('p_work.newArtwork') }}</span>
      </NuxtLinkLocale>
      <NuxtLinkLocale v-else-if="tab === 'tilesets'" to="/tilesets/editor" class="btn primary">
        <span class="icon icon-plus"/><span>{{ $t('common.newTileset') }}</span>
      </NuxtLinkLocale>
      <NuxtLinkLocale v-else-if="tab === 'worlds'" to="/tilemaps/editor?new=true" class="btn primary">
        <span class="icon icon-plus"/><span>{{ $t('p_work.newWorld') }}</span>
      </NuxtLinkLocale>
      <button v-else-if="auth.isLogged" class="btn primary" @click="showCreateColl = true">
        <span class="icon icon-plus"/><span>{{ $t('p_work.newCollection') }}</span>
      </button>
    </template>

    <template #filters>
      <BrowseFilter :label="$t('common.view')" :icon="activeTabMeta.icon" :value="activeTabMeta.label">
        <BrowseOpt
            v-for="t in TABS"
            :key="t"
            :active="tab === t"
            :disabled="!!TAB_META[t].auth && !auth.isLogged"
            :title="TAB_META[t].auth && !auth.isLogged ? $t('p_work.signInToUseThis') : ''"
            @click="setTab(t)"
        >
          {{ TAB_META[t].label }}
        </BrowseOpt>
      </BrowseFilter>

      <BrowseFilter
          :label="$t('common.status')"
          icon="icon-earth"
          :value="curFilter === 'all' ? $t('common.all') : curFilter === 'public' ? $t('common.public') : privateChipLabel"
          :active="curFilter !== 'all'"
      >
        <BrowseOpt
            v-for="f in (['all', 'public', 'private'] as const)"
            :key="f"
            :active="curFilter === f"
            @click="curFilter = f"
        >
          {{ f === 'all' ? $t('common.all') : f === 'public' ? $t('common.public') : privateChipLabel }}
        </BrowseOpt>
      </BrowseFilter>

      <BrowseFilter
          v-if="tab === 'artworks'"
          :label="$t('common.type')"
          icon="icon-grid"
          :value="tileFilterLabel(workTileFilter)"
          :active="workTileFilter !== 'art'"
      >
        <BrowseOpt
            v-for="t in TILE_FILTERS"
            :key="t"
            :active="workTileFilter === t"
            @click="workTileFilter = t"
        >
          {{ tileFilterLabel(t) }}
        </BrowseOpt>
      </BrowseFilter>

      <BrowseFilter :label="$t('common.sort')" icon="icon-rocket" :value="SORT_META[sortBy].label">
        <BrowseOpt v-for="(meta, key) in SORT_META" :key="key" :active="sortBy === key" @click="sortBy = key">
          {{ meta.label }}
        </BrowseOpt>
      </BrowseFilter>
    </template>

    <AndroidAppCard v-if="auth.isLogged" spot="work_banner" dismissible class="work-android"/>

    <template v-if="tab === 'artworks'">
      <div v-if="loadingWorks" class="results" aria-busy="true">
        <div v-for="i in 10" :key="i" class="skeleton skeleton-square"/>
      </div>

      <div v-else-if="!workspaces.length && workFilter === 'all' && (workTileFilter === 'art' || workTileFilter === 'all')" class="empty-state">
        <span class="empty-state-icon icon icon-pen" aria-hidden="true"/>
        <h2 class="empty-state-title">{{ $t('p_work.noArtworksYet') }}</h2>
        <p class="empty-state-body">{{ $t('p_work.createSomethingItTakesSeconds') }}</p>
        <div class="empty-state-actions">
          <NuxtLinkLocale to="/editor?new=true" class="btn primary">
            <span class="icon icon-pen"/>
            <span>{{ $t('common.startDrawing') }}</span>
          </NuxtLinkLocale>
          <NuxtLinkLocale to="/converter" class="btn">
            <span class="icon icon-adjust"/>
            <span>{{ $t('p_work.convertImage') }}</span>
          </NuxtLinkLocale>
        </div>
      </div>

      <TransitionGroup
          v-else-if="filteredWorks.length"
          tag="div"
          class="results"
          :class="{selecting: selectMode}"
          name="work-item"
      >
        <div
            v-for="item in filteredWorks"
            :key="item.id as any"
            class="work-card"
            @mouseenter="playAnim(item)"
            @mouseleave="hoveredAnim = null"
        >
          <button
              v-if="selectMode"
              class="work-select-hit"
              :class="{on: selectedIds.has(item.id)}"
              :aria-label="selectedIds.has(item.id) ? $t('p_work.deselectItem') : $t('p_work.selectItem')"
              @click="onSelectClick($event, item.id)"
          >
            <span class="work-select-dot"><span class="icon icon-check"/></span>
          </button>
          <NuxtLinkLocale class="work-canvas" :to="`/editor?id=${item.id_string || item.id}`">
            <div class="square">
              <div class="inside work-art-pad" :class="{'art-cover': isCloud(item) && item.width !== item.height}">
                <img
                    v-if="isCloud(item) && item.has_image !== false && !failedThumb[item.id]"
                    :src="thumbUrl(item)"
                    :alt="item.name || $t('p_work.pixelArtAlt')"
                    class="size-full"
                    loading="lazy"
                    decoding="async"
                    @error="failedThumb[item.id] = true"
                />
                <div v-else-if="isCloud(item)" class="coll-cover-empty">
                  <span class="icon icon-image"/>
                </div>
                <Thumb v-else :data="item as EditorData"/>
                <AnimatedArt
                    v-if="hoveredAnim === item.id && animCache[String(item.id)]"
                    v-bind="animCache[String(item.id)]!"
                    class="size-full work-anim-play"
                />
              </div>
            </div>
          </NuxtLinkLocale>
          <span class="work-status badge-ic" :class="statusClass(item)" :title="statusTitle(item.status)">
            <span class="icon" :class="statusIcon(item.status)"/>
          </span>
          <span v-if="isAnim(item)" class="work-anim-badge" :title="$t('common.animatedArtwork')">
            <span class="icon icon-play card-badge-ic"/>
            <span>{{ $t('c_Card.gif') }}</span>
          </span>
          <span v-if="item.is_tile" class="work-status work-kind badge-ic badge-draft" :title="$t('p_work.tile')">
            <span class="icon icon-apps"/>
          </span>
          <ui-dropdown-menu class="work-more-tl">
            <button class="work-more-btn" :title="$t('p_work.more')" :aria-label="$t('p_work.artworkActions')">
              <span class="icon icon-dots"/>
            </button>
            <template #menu>
                <div class="file-menu">
                  <button class="file-menu-item" disabled>
                    <span>{{ item.name || $t('common.untitled') }}</span>
                  </button>
                  <div class="file-menu-sep"/>
                  <NuxtLinkLocale class="file-menu-item" :to="`/editor?id=${item.id_string || item.id}`">
                    <span class="icon icon-pen"/><span>{{ $t('common.edit') }}</span>
                  </NuxtLinkLocale>
                  <NuxtLinkLocale v-if="item.id_string" class="file-menu-item" :to="`/art/${item.id_string}`">
                    <span class="icon icon-link"/><span>{{ $t('p_work.openPage') }}</span>
                  </NuxtLinkLocale>
                  <template v-if="item.in_tilesets && (item.is_tile || usesOf(item))">
                    <div class="file-menu-sep"/>
                    <NuxtLinkLocale
                        v-for="ts in item.in_tilesets"
                        :key="ts.id_string"
                        class="file-menu-item"
                        :to="`/tilesets/editor?id=${ts.id_string}`"
                    >
                      <span class="icon icon-apps"/><span>{{ $t('p_work.inTileset', {name: ts.name || $t('common.untitled')}) }}</span>
                    </NuxtLinkLocale>
                    <button v-if="item.other_tilesets" class="file-menu-item" disabled>
                      <span class="icon icon-user"/><span>{{ $t('p_work.inOtherTilesets', item.other_tilesets, {count: item.other_tilesets}) }}</span>
                    </button>
                    <button v-if="!usesOf(item)" class="file-menu-item" disabled>
                      <span class="icon icon-apps"/><span>{{ $t('p_work.notInAnyTileset') }}</span>
                    </button>
                  </template>

                  <button class="file-menu-item" data-keep-open @click="destroyWork(item)">
                    <span class="icon" :class="confirmingWorkId === item.id ? 'icon-check' : 'icon-trash'"/>
                    <span>{{ confirmingWorkId !== item.id ? $t('p_work.delete')
                        : usesOf(item) ? $t('p_work.confirmDeleteInTilesets', usesOf(item), {count: usesOf(item)})
                            : $t('p_work.confirmDelete') }}</span>
                  </button>
                </div>
            </template>
          </ui-dropdown-menu>
        </div>
      </TransitionGroup>

      <div v-else class="empty-state">
        <p class="empty-state-body">{{ workTileFilter === 'loose' ? $t('p_work.noLooseTiles') : $t(`p_work.emptyArtworks_${workFilter}`) }}</p>
      </div>
    </template>

    <template v-else-if="tab === 'collections'">
      <div v-if="loadingColls" class="results" aria-busy="true">
        <div v-for="i in 10" :key="i" class="skeleton skeleton-square"/>
      </div>

      <div v-else-if="!collections.length" class="empty-state">
        <span class="empty-state-icon icon icon-rhombus" aria-hidden="true"/>
        <h2 class="empty-state-title">{{ $t('p_work.noCollectionsYet') }}</h2>
        <p class="empty-state-body" v-html="$t('p_work.createOneToGroupArtworksBy')"/>
        <div class="empty-state-actions">
          <button class="btn primary" @click="showCreateColl = true">
            <span class="icon icon-plus"/>
            <span>{{ $t('p_work.newCollection') }}</span>
          </button>
        </div>
      </div>

      <TransitionGroup
          v-else-if="filteredColls.length"
          tag="div"
          class="results"
          :class="{selecting: selectMode}"
          name="work-item"
      >
        <div v-for="c in pagedColls" :key="c.id as any" class="work-card work-card-folder">
          <button
              v-if="selectMode"
              class="work-select-hit"
              :class="{on: selectedIds.has(c.id)}"
              :aria-label="selectedIds.has(c.id) ? $t('p_work.deselectItem') : $t('p_work.selectItem')"
              @click="onSelectClick($event, c.id)"
          >
            <span class="work-select-dot"><span class="icon icon-check"/></span>
          </button>
          <NuxtLinkLocale class="work-canvas" :to="`/collections/${c.id_string}`">
            <div class="square">
              <div class="inside">
                <img
                    v-if="coverUrl(c) && !failedCover[c.id]"
                    :src="coverUrl(c)!"
                    :alt="c.name"
                    class="size-full"
                    loading="lazy"
                    decoding="async"
                    @error="failedCover[c.id] = true"
                />
                <div v-else class="coll-cover-empty">
                  <span class="icon icon-image"/>
                </div>
              </div>
            </div>
          </NuxtLinkLocale>
          <span class="work-status badge-ic" :class="statusClass(c)" :title="statusTitle(c.status)">
            <span class="icon" :class="statusIcon(c.status)"/>
          </span>
          <div class="work-meta">
            <div class="work-name" :title="c.name">{{ c.name || $t('common.untitled') }}</div>
            <ui-dropdown-menu position="right">
              <button class="work-more-btn" :title="$t('p_work.more')" :aria-label="$t('p_work.collectionActions')">
                <span class="icon icon-dots"/>
              </button>
              <template #menu>
                <div class="file-menu">
                  <button class="file-menu-item" disabled>
                    <span>{{ c.name || $t('common.untitled') }}</span>
                  </button>
                  <div class="file-menu-sep"/>
                  <NuxtLinkLocale class="file-menu-item" :to="`/collections/${c.id_string}`">
                    <span class="icon icon-pencil"/><span>{{ $t('common.edit') }}</span>
                  </NuxtLinkLocale>
                  <button class="file-menu-item" data-keep-open @click="destroyColl(c)">
                    <span class="icon" :class="confirmingCollId === c.id ? 'icon-check' : 'icon-trash'"/>
                    <span>{{ confirmingCollId === c.id ? $t('p_work.confirmDelete') : $t('p_work.delete') }}</span>
                  </button>
                </div>
              </template>
            </ui-dropdown-menu>
          </div>
        </div>
      </TransitionGroup>

      <div v-else class="empty-state">
        <p class="empty-state-body">{{ $t(`p_work.emptyCollections_${collFilter}`) }}</p>
      </div>
    </template>

    <template v-else-if="tab === 'worlds'">
      <div v-if="loadingWorlds" class="results" aria-busy="true">
        <div v-for="i in 8" :key="i" class="skeleton skeleton-square"/>
      </div>

      <div v-else-if="!worldsList.length" class="empty-state">
        <span class="empty-state-icon icon icon-grid" aria-hidden="true"/>
        <h2 class="empty-state-title">{{ $t('p_work.noWorldsYet') }}</h2>
        <p class="empty-state-body" v-html="$t('p_work.arrangePixelArtIntoGridOr')"/>
        <div class="empty-state-actions">
          <NuxtLinkLocale to="/tilemaps/editor?new=true" class="btn primary">
            <span class="icon icon-grid"/>
            <span>{{ $t('p_work.openWorldEditor') }}</span>
          </NuxtLinkLocale>
        </div>
      </div>

      <TransitionGroup v-else-if="filteredWorlds.length" tag="div" class="results" :class="{selecting: selectMode}" name="work-item">
        <div v-for="w in pagedWorlds" :key="w.id" class="work-card work-card-folder">
          <button
              v-if="selectMode"
              class="work-select-hit"
              :class="{on: selectedIds.has(w.id)}"
              :aria-label="selectedIds.has(w.id) ? $t('p_work.deselectItem') : $t('p_work.selectItem')"
              @click="onSelectClick($event, w.id)"
          >
            <span class="work-select-dot"><span class="icon icon-check"/></span>
          </button>
          <NuxtLinkLocale class="work-canvas" :to="w.editUrl" :title="$t('common.editX', {x: w.name || $t('common.world')})">
            <div class="square">
              <div class="inside">
                <div v-if="w.previewImgs?.length" class="tile-collage" :class="`n${w.previewImgs.length}`">
                  <img v-for="(s, i) in w.previewImgs" :key="i" :src="s" alt="" loading="lazy" decoding="async"/>
                </div>
                <div v-else class="coll-cover-empty"><span class="icon icon-grid"/></div>
              </div>
            </div>
          </NuxtLinkLocale>
          <span class="work-status badge-ic" :class="statusClass(w)" :title="statusTitle(w.status)">
            <span class="icon" :class="statusIcon(w.status)"/>
          </span>
          <div class="work-meta">
            <div class="work-name" :title="w.name || $t('common.untitled')">{{ w.name || $t('common.untitled') }}</div>
            <ui-dropdown-menu position="right">
              <button class="work-more-btn" :title="$t('p_work.more')" :aria-label="$t('p_work.worldActions')">
                <span class="icon icon-dots"/>
              </button>
              <template #menu>
                <div class="file-menu">
                  <button class="file-menu-item" disabled>
                    <span>{{ w.name || $t('common.untitled') }}</span>
                  </button>
                  <div class="file-menu-sep"/>
                  <NuxtLinkLocale class="file-menu-item" :to="w.editUrl">
                    <span class="icon icon-pen"/><span>{{ $t('common.edit') }}</span>
                  </NuxtLinkLocale>
                  <NuxtLinkLocale v-if="!w.local" class="file-menu-item" :to="`/worlds/${w.id_string}`">
                    <span class="icon icon-link"/><span>{{ $t('p_work.openPage') }}</span>
                  </NuxtLinkLocale>
                  <button class="file-menu-item" data-keep-open @click="destroyWorld(w)">
                    <span class="icon" :class="confirmingWorldId === w.id ? 'icon-check' : 'icon-trash'"/>
                    <span>{{ confirmingWorldId === w.id ? $t('p_work.confirmDelete') : $t('p_work.delete') }}</span>
                  </button>
                </div>
              </template>
            </ui-dropdown-menu>
          </div>
        </div>
      </TransitionGroup>

      <div v-else class="empty-state">
        <p class="empty-state-body">{{ $t(`p_work.emptyWorlds_${worldFilter}`) }}</p>
      </div>
    </template>

    <template v-else>
      <div v-if="loadingTilesets" class="results" aria-busy="true">
        <div v-for="i in 8" :key="i" class="skeleton skeleton-square"/>
      </div>

      <div v-else-if="!tilesetsList.length" class="empty-state">
        <span class="empty-state-icon icon icon-select" aria-hidden="true"/>
        <h2 class="empty-state-title">{{ $t('p_work.noTilesetsYet') }}</h2>
        <p class="empty-state-body" v-html="$t('p_work.aTilesetIsACuratedSet')"/>
        <div class="empty-state-actions">
          <NuxtLinkLocale to="/tilesets/editor?new=true" class="btn primary">
            <span class="icon icon-grid"/>
            <span>{{ $t('p_work.openTilesetEditor') }}</span>
          </NuxtLinkLocale>
        </div>
      </div>

      <TransitionGroup v-else-if="filteredTilesets.length" tag="div" class="results" :class="{selecting: selectMode}" name="work-item">
        <div v-for="t in pagedTilesets" :key="t.id" class="work-card work-card-folder">
          <button
              v-if="selectMode"
              class="work-select-hit"
              :class="{on: selectedIds.has(t.id)}"
              :aria-label="selectedIds.has(t.id) ? $t('p_work.deselectItem') : $t('p_work.selectItem')"
              @click="onSelectClick($event, t.id)"
          >
            <span class="work-select-dot"><span class="icon icon-check"/></span>
          </button>
          <NuxtLinkLocale class="work-canvas" :to="t.editUrl" :title="$t('common.editX', {x: t.name || $t('common.tileset').toLowerCase()})">
            <div class="square">
              <div class="inside">
                <div v-if="t.previewImgs?.length" class="tile-collage" :class="`n${t.previewImgs.length}`">
                  <img v-for="(s, i) in t.previewImgs" :key="i" :src="s" alt="" loading="lazy" decoding="async"/>
                </div>
                <div v-else class="coll-cover-empty"><span class="icon icon-select"/></div>
              </div>
            </div>
          </NuxtLinkLocale>
          <span class="work-status badge-ic" :class="statusClass(t)" :title="statusTitle(t.status)">
            <span class="icon" :class="statusIcon(t.status)"/>
          </span>
          <div class="work-meta">
            <div class="work-name" :title="t.name || $t('common.untitled')">{{ t.name || $t('common.untitled') }}</div>
            <ui-dropdown-menu position="right">
              <button class="work-more-btn" :title="$t('p_work.more')" :aria-label="$t('p_work.tilesetActions')">
                <span class="icon icon-dots"/>
              </button>
              <template #menu>
                <div class="file-menu">
                  <button class="file-menu-item" disabled>
                    <span>{{ t.name || $t('common.untitled') }}</span>
                  </button>
                  <div class="file-menu-sep"/>
                  <NuxtLinkLocale v-if="t.editUrl" class="file-menu-item" :to="t.editUrl">
                    <span class="icon icon-pen"/><span>{{ $t('common.edit') }}</span>
                  </NuxtLinkLocale>
                  <NuxtLinkLocale v-if="!t.local" class="file-menu-item" :to="`/tilesets/${t.id_string}`">
                    <span class="icon icon-link"/><span>{{ $t('p_work.openPage') }}</span>
                  </NuxtLinkLocale>
                  <button class="file-menu-item" data-keep-open @click="destroyTileset(t)">
                    <span class="icon" :class="confirmingTilesetId === t.id ? 'icon-check' : 'icon-trash'"/>
                    <span>{{ confirmingTilesetId === t.id ? $t('p_work.deletesItsWorldsTooConfirm') : $t('p_work.delete') }}</span>
                  </button>
                </div>
              </template>
            </ui-dropdown-menu>
          </div>
        </div>
      </TransitionGroup>

      <div v-else class="empty-state">
        <p class="empty-state-body">{{ $t(`p_work.emptyTilesets_${tilesetFilter}`) }}</p>
      </div>
    </template>

    <template #foot>
      <span class="browse-foot-start">
          <button
              class="work-ic-btn"
              :class="{active: selectMode}"
              :title="selectMode ? $t('p_work.exitSelectMode') : $t('p_work.selectMultipleItems')"
              :aria-label="selectMode ? $t('p_work.exitSelectMode') : $t('p_work.selectMultipleItems')"
              @click="toggleSelectMode"
          >
            <span class="icon" :class="selectMode ? 'icon-selected' : 'icon-select'"/>
          </button>
          <template v-if="selectedCount">
            <button class="work-ic-btn" :title="$t('p_work.deselectAll')" :aria-label="$t('p_work.deselectAll')" @click="deselectAll">
              <span class="icon icon-x"/>
            </button>
            <button
                class="work-ic-btn work-bulk-del"
                :class="{confirm: confirmingBulk}"
                :disabled="bulkDeleting"
                :title="bulkDeleting ? 'Deleting…' : confirmingBulk ? 'Click again to confirm' : $t('p_work.deleteNSelected', {count: selectedCount})"
                :aria-label="$t('p_work.deleteNSelectedItems', {count: selectedCount})"
                @click="bulkDelete"
            >
              <span class="icon" :class="confirmingBulk ? 'icon-check' : 'icon-trash'"/>
              <span class="work-bulk-n">{{ selectedCount }}</span>
            </button>
          </template>
      </span>
      <span class="browse-foot-end">
        <span>{{ $t('c_List.itemCount', curCount, {count: curCount}) }}</span>
        <Paginator v-if="curNumPages > 1" v-model:page="curPage" :pages="curNumPages"/>
      </span>
    </template>

    <CollectionEditModal v-if="showCreateColl" @close="showCreateColl = false" @created="onCollCreated"/>
  </BrowseLayout>
</template>

<style scoped>
.work-android {
  margin-bottom: var(--space-3);
}







.work-card:has(.dropdown.active) {
  z-index: 5;
}

.work-card {
  position: relative;

  --fold-size: 10px;
  transition: --fold-size 220ms cubic-bezier(.22,.61,.36,1);
  background: linear-gradient(225deg, transparent calc(var(--fold-size) * 0.7071 - 0.25px), var(--card) calc(var(--fold-size) * 0.7071 + 0.25px));
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow);
}

.results.selecting .work-card :deep(.dropdown) {
  visibility: hidden;
}

.work-select-hit {
  position: absolute;
  inset: 0;
  z-index: 5;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
  padding: 0;
}

.work-select-dot {
  position: absolute;
  bottom: var(--space-2);
  right: var(--space-2);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: var(--radius-pill);
  background: var(--surface);
  border: 1px solid var(--border);
  color: transparent;
  box-shadow: var(--shadow);
}

.work-select-hit.on .work-select-dot {
  background: var(--primary-fill);
  border-color: var(--primary);
  color: var(--primary-foreground);
}

.work-select-dot .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}

.work-ic-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 0.375rem;
  border: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
}

.work-ic-btn:hover:not(:disabled) {
  color: var(--foreground);
}

.work-ic-btn.active {
  color: var(--primary);
}

.work-bulk-n {
  font-size: var(--text-2xs);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.work-bulk-del:hover:not(:disabled),
.work-bulk-del.confirm {
  color: var(--danger);
}

.work-card .square {
  border-radius: calc(var(--radius-sm) - 1px);
  overflow: hidden;
}

.work-card:not(.work-card-folder)::before {
  content: "";
  position: absolute;
  inset: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  pointer-events: none;
  z-index: 1;
  -webkit-mask: linear-gradient(225deg, transparent calc(var(--fold-size) * 0.7071 - 0.25px), #000 calc(var(--fold-size) * 0.7071 + 0.25px));
  mask: linear-gradient(225deg, transparent calc(var(--fold-size) * 0.7071 - 0.25px), #000 calc(var(--fold-size) * 0.7071 + 0.25px));
}

@media (hover: hover) and (pointer: fine) {
  .work-card:not(.work-card-folder):hover {
    --fold-size: 18px;
  }
}

.work-card:not(.work-card-folder)::after {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  width: var(--fold-size);
  height: var(--fold-size);

  background: linear-gradient(
    225deg,
    transparent calc(var(--fold-size) * 0.7071 - 0.25px),
    var(--border) calc(var(--fold-size) * 0.7071 + 0.25px) calc(50% + 1.25px),
    var(--surface-2) calc(50% + 1.75px)
  );
  border-left: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  border-bottom-left-radius: var(--radius-sm);
  pointer-events: none;
  z-index: 1;
}

.work-card-folder {
  border: 0;
  background: transparent;
}

.work-card-folder .work-canvas {
  position: relative;
  display: block;
  background: color-mix(in oklab, var(--primary) 55%, var(--surface));
  border-radius: var(--radius-sm);

  -webkit-mask:
    linear-gradient(#000, #000) 0 0 / 40% 17px no-repeat,
    linear-gradient(to top right, #000 calc(50% - 0.5px), transparent calc(50% + 0.5px)) calc(40% + 5.1px) 0 / 14px 17px no-repeat,
    linear-gradient(#000, #000) 0 16px / calc(100% - 5px) calc(100% - 16px) no-repeat,
    linear-gradient(#000, #000) 100% 21px / 5px calc(100% - 21px) no-repeat,
    radial-gradient(circle 5px at calc(100% - 5px) 21px, #000 4.5px, transparent 5px) 0 0 / 100% 100% no-repeat;
  mask:
    linear-gradient(#000, #000) 0 0 / 40% 17px no-repeat,
    linear-gradient(to top right, #000 calc(50% - 0.5px), transparent calc(50% + 0.5px)) calc(40% + 5.1px) 0 / 14px 17px no-repeat,
    linear-gradient(#000, #000) 0 16px / calc(100% - 5px) calc(100% - 16px) no-repeat,
    linear-gradient(#000, #000) 100% 21px / 5px calc(100% - 21px) no-repeat,
    radial-gradient(circle 5px at calc(100% - 5px) 21px, #000 4.5px, transparent 5px) 0 0 / 100% 100% no-repeat;
}

.work-card-folder .work-canvas .inside {
  inset: 24% 12% 34%;
  padding: 4%;
  background: var(--surface);
  border-radius: var(--radius-sm);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18);
}

.work-card-folder .coll-cover-empty {
  background: transparent;
}

.work-card-folder .tile-collage {
  padding: 0;
  gap: 2px;
}

.work-card-folder .tile-collage img {
  object-fit: contain;
}

.work-card-folder .work-canvas::after {
  content: "";
  position: absolute;
  inset: 44% 0 0;
  background: linear-gradient(
    180deg,
    color-mix(in oklab, var(--primary) 30%, var(--surface)),
    color-mix(in oklab, var(--primary) 46%, var(--surface))
  );
  border-radius: var(--radius) var(--radius) var(--radius-sm) var(--radius-sm);
  box-shadow: 0 -1px 2px rgba(0, 0, 0, 0.08);
  pointer-events: none;
  z-index: 1;
}

.work-card-folder .work-status {
  top: auto;
  bottom: calc(30px + 12px);
  left: 10px;
  z-index: 2;
}

.work-card-folder .work-canvas .inside img {
  object-fit: cover;
  border-radius: var(--radius-sm);
}

.work-card-folder .work-meta {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  border-top: 0;
  padding: var(--space-2) var(--space-1) 0;
}

.work-more-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  flex-shrink: 0;
  border: 0;
  background: transparent;
  color: var(--muted);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--transition), color var(--transition);
}

.work-more-btn:hover {
  background: var(--surface-2);
  color: var(--foreground);
}

.work-item-leave-active {
  transition: opacity 240ms ease, transform 240ms ease;
  position: absolute;
}

.work-item-leave-to {
  opacity: 0;
  transform: scale(0.85);
}

.work-item-move {
  transition: transform 300ms ease;
}

@media (hover: hover) and (pointer: fine) {
  .work-card:hover {
    box-shadow: var(--shadow-hover);
  }
}

.work-canvas {
  display: block;
  background: transparent;
  image-rendering: pixelated;
}

.work-canvas img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

/* The gallery card's inset (.square .inside), so a piece fills its tile
   the same way here as everywhere else. */
.work-art-pad {
  display: flex;
  align-items: center;
  justify-content: center;
}

.coll-cover-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--muted);
  font-size: var(--text-3xl);
}

.work-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  border-top: 1px solid var(--border);
  font-size: var(--text-xs);
}

.work-name {
  min-width: 0;
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 700;
  color: var(--foreground);
}

.badge-public {
  background: var(--primary-fill);
  color: var(--primary-foreground);
}

.badge-pending {
  background: var(--warning);
  color: var(--warning-foreground);
}

.badge-draft {
  background: var(--surface-2);
  color: var(--muted);
  border: 1px solid var(--border);
}

.work-status {
  position: absolute;
  top: 5px;
  left: 5px;
  z-index: 2;
  margin: 0;
  pointer-events: none;
}

.work-status.badge-ic {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border-radius: var(--radius-pill);
  pointer-events: auto; 
}

.work-status.badge-ic .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}

/* Same pill as the gallery card's GIF badge, in the corner the status and
   menu leave free. */
.work-anim-badge {
  position: absolute;
  right: 5px;
  bottom: 5px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 5px;
  font-size: var(--text-2xs);
  font-weight: 700;
  line-height: 1.4;
  color: #fff;
  background: rgba(0, 0, 0, 0.62);
  border-radius: var(--radius-pill);
  pointer-events: none;
}

/* The playing animation lies over the still thumbnail, same box, same fit. */
.work-anim-play {
  position: absolute;
  inset: var(--space-3);
  width: auto;
  height: auto;
  object-fit: contain;
  image-rendering: pixelated;
}

.square .inside.art-cover > .work-anim-play {
  inset: 0;
}

.work-status.work-kind {
  top: auto;
  bottom: var(--space-1);
}

.work-more-tl {
  position: absolute;
  top: 5px;
  left: calc(5px + 22px + var(--space-1));
  z-index: 2;
}

/* Desktop: like the gallery card's counts, the status, menu and GIF chips
   wait for the pointer (or focus, or an open menu), so the grid reads as
   art first. Touch screens keep them on. */
@media (hover: hover) and (pointer: fine) {
  .work-card:not(.work-card-folder) :is(.work-status, .work-more-tl, .work-anim-badge) {
    opacity: 0;
    transition: opacity var(--transition);
  }

  .work-card:not(.work-card-folder):is(:hover, :focus-within, :has(.dropdown.active)) :is(.work-status, .work-more-tl, .work-anim-badge) {
    opacity: 1;
  }
}

.work-more-tl .work-more-btn {
  width: 22px;
  height: 22px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  color: var(--muted);
}

.tile-collage {
  display: grid;
  width: 100%;
  height: 100%;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  gap: var(--space-1);
  padding: var(--space-5);
  image-rendering: pixelated;
}

.tile-collage.n1 { grid-template-columns: 1fr; grid-template-rows: 1fr; }
.tile-collage.n2 { grid-template-rows: 1fr; align-items: center; }

.tile-collage img {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  object-fit: contain;
}
</style>

