<script setup lang="ts">
const {t} = useI18n()
const artImage = useArtImage()
import {toast} from 'vue-sonner'
import type {EditorData} from '~/types'
import type {LocalTile} from '~/composables/useLocalTilesets'

interface Ts {
  id: number | string
  id_string: string
  title: string
  local?: boolean
}

interface DispTile {
  key: string | number
  src: string
  active: boolean
  local: boolean
  selectId?: string
  tile?: LocalTile
}

const props = defineProps<{
  activeId?: number | string
  activeSaved?: boolean
  activeData?: EditorData | null
  activeTilesetId?: string | null
}>()

const emit = defineEmits<{ select: [idString: string, tilesetId: string]; 'tileset-change': [id: string] }>()

const auth = useAuthStore()
const localTs = useLocalTilesets()

const tilesets = ref<Ts[]>([])
const selectedId = ref<number | string | null>(null)
const boundId = ref<number | string | null>(null)
const moving = ref(false)
const tiles = ref<DispTile[]>([])
const loadingItems = ref(false)
const failedThumb = reactive<Record<string, boolean>>({})

const showNew = ref(false)
const newTitle = ref('')
const creating = ref(false)

const selectedTs = computed(() => tilesets.value.find(c => c.id === selectedId.value) || null)
const selectedTitle = computed(() => selectedTs.value?.title || t('c_TilesetStrip.chooseTileset'))

function cloudThumb(slug: string): string {
  return artImage(slug)
}

async function loadTilesets() {
  if (!auth.isLogged) {
    tilesets.value = localTs.list.value.map(t => ({id: t.id, id_string: t.id, title: t.name, local: true}))
    await bindToActive()
    return
  }
  try {
    const res = await useNativeFetch<{ results: any[] }>('/coloring/tilesets/', {
      params: {page_size: 100, ordering: '-updated'},
    })
    tilesets.value = res.results.map(c => ({id: c.id, id_string: c.id_string, title: c.name || 'Untitled'}))
  } catch {
    
  }
  await bindToActive()
}

function boundIdString(): string | null {
  if (boundId.value == null) return null
  const t = tilesets.value.find(x => x.id === boundId.value)
  return t ? (t.id_string || String(t.id)) : String(boundId.value)
}

async function bindToActive() {
  const want = props.activeTilesetId || null
  if (want === boundIdString()) return
  if (!want) { boundId.value = null; selectedId.value = null; return }
  let match = tilesets.value.find(t => t.id_string === want || String(t.id) === want)
  if (!match && auth.isLogged && !want.startsWith('local:')) {
    try {
      const t = await useNativeFetch<any>(`/coloring/tilesets/${want}/`)
      match = {id: t.id, id_string: t.id_string, title: t.name || 'Untitled'}
      tilesets.value = [match, ...tilesets.value]
    } catch {  }
  }
  if (match) { boundId.value = match.id; selectedId.value = match.id }
  else { boundId.value = null; selectedId.value = null }
}

async function loadTiles() {
  const ts = selectedTs.value
  if (!ts) { tiles.value = []; return }
  if (ts.local) {
    const lt = localTs.get(String(ts.id))
    tiles.value = (lt?.tiles || []).slice().reverse().map(t => ({
      key: t.key, src: t.thumb,
      active: props.activeId != null && String(t.ed.id) === String(props.activeId),
      local: true, tile: t,
    }))
    return
  }
  loadingItems.value = true
  try {
    const t = await useNativeFetch<any>(`/coloring/tilesets/${ts.id_string}/`)
    const registry: Record<string, string> = t?.meta?.registry || {}
    tiles.value = Object.entries(registry).map(([id, slug]) => ({
      key: Number(id),
      src: cloudThumb(String(slug)),
      active: props.activeId != null && String(slug) === props.activeId,
      local: false,
      selectId: String(slug),
    })).reverse()
  } catch {
    tiles.value = []
  } finally {
    loadingItems.value = false
  }
}

watch(selectedId, loadTiles)
watch(() => props.activeTilesetId, () => { bindToActive() })
const thumbsWrap = ref<HTMLElement | null>(null)
watch(() => props.activeId, () => {
  for (const t of tiles.value) {
    const openId = t.selectId ?? t.tile?.ed.id
    t.active = props.activeId != null && String(openId) === String(props.activeId)
  }
  nextTick(() => {
    thumbsWrap.value?.querySelector('.cstrip-thumb.active')
      ?.scrollIntoView({block: 'nearest', inline: 'nearest'})
  })
})

function shownTilesetIdString(): string {
  const t = selectedTs.value
  return t ? (t.id_string || String(t.id)) : ''
}

function openTile(item: DispTile) {
  const ts = shownTilesetIdString()
  if (item.local && item.tile) emit('select', localTs.stageForEditor(item.tile), ts)
  else if (item.selectId) emit('select', item.selectId, ts)
}

async function pick(id: number | string | null) {
  showNew.value = false
  const cur = boundId.value
  if (id === cur) { selectedId.value = id ?? null; return }
  if (moving.value) return
  moving.value = true
  try {
    const from = cur != null ? tilesets.value.find(t => t.id === cur) : null
    const to = id != null ? tilesets.value.find(t => t.id === id) : null

    if (id == null) {
      if (from) await removeFromTileset(from)
      emit('tileset-change', '')
      boundId.value = null
      selectedId.value = null
      if (from) toast.success(t('c_TilesetStrip.removedFrom', {name: from.title}))
      return
    }
    if (!to) return

    if (from && from.id !== to.id) await removeFromTileset(from)
    if (!(await addToTileset(to))) return
    emit('tileset-change', String(to.id_string || to.id))
    boundId.value = to.id
    selectedId.value = to.id
    toast.success(t(from ? 'c_TilesetStrip.movedTo' : 'c_TilesetStrip.addedTo', {name: to.title}))
  } finally {
    moving.value = false
  }
}

async function addToTileset(to: Ts): Promise<boolean> {
  if (to.local) {
    const ed = props.activeData
    if (!ed) { toast.error(t('c_TilesetStrip.nothingToAdd')); return false }
    localTs.addTile(String(to.id), {name: ed.name, ed, thumb: localTs.edToThumb(ed)})
    return true
  }
  const slug = props.activeId
  if (!slug || !props.activeSaved) { toast.error(t('c_TilesetStrip.saveFirst')); return false }
  try {
    await useNativeFetch(`/coloring/tilesets/${to.id_string}/add-tile/`, {
      method: 'POST', body: {page_id_string: slug},
    })
    return true
  } catch {
    toast.error(t('c_TilesetStrip.couldNotAdd'))
    return false
  }
}

async function removeFromTileset(from: Ts): Promise<void> {
  if (from.local) {
    const ed = props.activeData
    const oldTs = localTs.get(String(from.id))
    const tile = oldTs?.tiles.find(t => t.ed.id === ed?.id)
    if (tile) localTs.removeTile(String(from.id), tile.key)
    return
  }
  const slug = props.activeId
  if (!slug) return
  try {
    await useNativeFetch(`/coloring/tilesets/${from.id_string}/remove-tile/`, {
      method: 'POST', body: {page_id_string: slug},
    })
  } catch {  }
}

async function createTileset() {
  const title = newTitle.value.trim()
  if (!title || creating.value) return
  creating.value = true
  try {
    if (auth.isLogged) {
      const c = await useNativeFetch<any>('/coloring/tilesets/', {
        method: 'POST',
        body: {name: title, meta: {registry: {}, groups: [{id: 'g0', name: 'Tiles', kind: 'group', tiles: []}]}},
      })
      track('tileset_create', {placement: 'editor'})
      tilesets.value.unshift({id: c.id, id_string: c.id_string, title: c.name || title})
      selectedId.value = c.id
    } else {
      const t = localTs.create(title)
      tilesets.value.unshift({id: t.id, id_string: t.id, title: t.name, local: true})
      selectedId.value = t.id
    }
    newTitle.value = ''
    showNew.value = false
  } catch {
    
  } finally {
    creating.value = false
  }
}

onMounted(() => {
  loadTilesets()
  if (auth.isLogged) localTs.syncToCloud().then(n => { if (n) loadTilesets() })
})
watch(() => auth.isLogged, async (v) => {
  if (v) {
    await localTs.syncToCloud()
    selectedId.value = null
  }
  await loadTilesets()
})

function removeItem(idOrString: string | number) {
  tiles.value = tiles.value.filter(r => r.selectId !== idOrString && r.key !== idOrString)
}

function refresh() {
  loadTiles()
}

function siblingId(excludeIdStr?: string | number): string | null {
  const sib = tiles.value.find(t => {
    const openId = t.selectId ?? t.tile?.ed.id
    return openId !== excludeIdStr && t.key !== excludeIdStr
  })
  if (!sib) return null
  if (sib.local && sib.tile) return localTs.stageForEditor(sib.tile)
  return sib.selectId || null
}

defineExpose({removeItem, refresh, siblingId})
</script>

<template>
  <Widget label class="cstrip" :title="$t('common.tileset')">
    <template #chip><span class="icon icon-grid"/></template>
    <template #ctl>
      <ui-dropdown-menu>
        <button type="button" class="widget-ctl-btn" :class="{active: boundId != null}" :title="`${$t('c_TilesetStrip.chooseTileset')} (${selectedTitle})`">
          <span class="icon icon-grid"/>
          <span class="widget-ctl-name">{{ selectedTitle }}</span>
          <span class="icon icon-chevron-down"/>
        </button>
        <template #menu>
          <div class="file-menu">
            <button class="file-menu-item" @click="pick(null)">
              <span class="icon icon-close"/>
              <span class="file-menu-label">
                <span>{{ $t('c_TilesetStrip.none') }}</span>
                <span v-if="selectedId == null" class="icon icon-check"/>
              </span>
            </button>
            <button v-for="c in tilesets" :key="c.id" class="file-menu-item" @click="pick(c.id)">
              <span class="icon icon-grid"/>
              <span class="file-menu-label">
                <span class="widget-ctl-name">{{ c.title }}</span>
                <span v-if="selectedId === c.id" class="icon icon-check"/>
              </span>
            </button>
            <div class="file-menu-sep"/>
            <button class="file-menu-item" @click="showNew = true">
              <span class="icon icon-plus"/>
              <span>{{ $t('c_TilesetStrip.createTileset') }}</span>
            </button>
          </div>
        </template>
      </ui-dropdown-menu>
    </template>

    <div class="cstrip-body">
      <div v-if="showNew" class="cstrip-new">
        <input
            v-model="newTitle"
            class="cstrip-new-input"
            :placeholder="$t('common.tilesetName')"
            maxlength="120"
            @keydown.enter="createTileset"
            @keydown.esc="showNew = false"
        >
        <div class="cstrip-new-actions">
          <button class="btn" @click="showNew = false">{{ $t('common.cancel') }}</button>
          <button class="btn primary" :disabled="!newTitle.trim() || creating" @click="createTileset">
            {{ creating ? '…' : $t('common.create') }}
          </button>
        </div>
      </div>

      <div v-if="loadingItems && !tiles.length" class="cstrip-thumbs">
        <div v-for="i in 8" :key="`s-${i}`" class="cstrip-thumb skeleton"/>
      </div>
      <div v-else-if="tiles.length" ref="thumbsWrap" class="cstrip-thumbs no-scrollbar">
        <button
            v-for="item in tiles"
            :key="item.key"
            type="button"
            class="cstrip-thumb"
            :class="{active: item.active}"
            :title="item.active ? $t('c_TilesetStrip.editingNow') : $t('c_TilesetStrip.clickToEdit')"
            @click="openTile(item)"
        >
          <img
              v-if="!failedThumb[item.key]"
              :src="item.src"
              alt=""
              loading="lazy"
              decoding="async"
              @error="failedThumb[item.key] = true"
          />
          <span v-else class="cstrip-thumb-empty"><span class="icon icon-image"/></span>
        </button>
      </div>
      <p v-else class="cstrip-empty">
        {{ selectedId == null ? $t('c_TilesetStrip.notInTileset') : $t('c_TilesetStrip.noTilesYet') }}
      </p>
    </div>
  </Widget>
</template>

<style scoped>

.cstrip-new {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.cstrip-new-input {
  width: 100%;
  height: 2.25rem;
  padding: 0 var(--space-2);
  font-size: var(--text-sm);
  color: var(--foreground);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.cstrip-new-input:focus {
  border-color: var(--primary);
  outline: none;
}

.cstrip-new-actions {
  display: flex;
  gap: var(--space-2);
  justify-content: flex-end;
}

.cstrip-body {
  display: flex;
  flex-direction: column;
}

.cstrip-thumbs {
  display: flex;
  gap: var(--space-2);
  overflow-x: auto;
  padding-bottom: 2px;
}

.cstrip-thumb {
  flex-shrink: 0;
  width: 64px;
  height: 64px;
  padding: 0;

  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: transparent;
  image-rendering: pixelated;
  cursor: pointer;
  transition: opacity var(--transition);
}

@media (min-width: 768px) {
  .cstrip-thumbs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    overflow-x: visible;
  }

  .cstrip-thumb {
    width: 100%;
    height: auto;
    aspect-ratio: 1;
  }
}

.cstrip-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.cstrip-thumb-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: color-mix(in oklab, var(--muted) 45%, transparent);
}

.cstrip-thumb-empty .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}

.cstrip-thumb.active {
  opacity: 0.4;
}

.cstrip-empty {
  font-size: var(--text-2xs);
  color: var(--muted);
  padding: var(--space-1) 0;
}
</style>
