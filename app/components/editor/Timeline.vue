<script setup lang="ts">
import {toRaw} from "vue";
import {drawThumbnail} from "~/helper/canvas";
import type {AnimationFrame, AnimationTag} from "~/types";

const {t} = useI18n()
const store = useEditor()

// Drop the floating-selection layer: it is spliced into the layer arrays while
// a selection is being moved, and counting it here added a whole row to the
// timeline mid-drag — the rows shifted under the cursor.
const displayFrames = computed<AnimationFrame[]>(() => {
    const frames = store.frames.length
        ? (store.frames as AnimationFrame[])
        : [{id: '_static', layers: store.editorData.layers} as AnimationFrame]
    return frames.map(f => f.layers.some(l => l._virtual)
        ? {...f, layers: f.layers.filter(l => !l._virtual)}
        : f)
})

const maxLayers = computed(() => displayFrames.value.reduce((m, f) => Math.max(m, f.layers.length), 0))
// Top layer first and numbered from the bottom, as in the Layers window.
const rowIndexes = computed(() => Array.from({length: maxLayers.value}, (_, i) => maxLayers.value - 1 - i))

function rowName(li: number) {
  const active = displayFrames.value[store.currentFrameIndex]?.layers[li]
  if (active?.name) return active.name
  for (const f of displayFrames.value) {
    const n = f.layers[li]?.name
    if (n) return n
  }
  return t('c_Timeline.layer')
}

function rowNum(li: number) {
  return li + 1
}

// The current layer's row stays in view.
const gridEl = ref<HTMLElement | null>(null)
watch(() => [store.currentLayerIndex, maxLayers.value], () => nextTick(() => {
  const head = gridEl.value?.querySelector<HTMLElement>('.tl-hrow')
  scrollRowIntoView(gridEl.value?.querySelector('.row-active'), gridEl.value, head?.offsetHeight)
}), {flush: 'post'})

const CEL = 34
const GAP = 2

const celEls = new Map<string, HTMLCanvasElement>()

function setCelEl(el: any, j: number, li: number) {
  const key = `${j}_${li}`
  if (el) celEls.set(key, el as HTMLCanvasElement)
  else celEls.delete(key)
}

function renderCel(j: number, li: number) {
  const canvas = celEls.get(`${j}_${li}`)
  const layer = displayFrames.value[j]?.layers[li]
  if (!canvas || !layer) return
  const w = store.editorData.width
  const h = store.editorData.height
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, w, h)
  drawThumbnail(canvas, {
    width: w,
    height: h,
    colors: toRaw(store.editorData.colors),
    layers: [toRaw(layer)],
  } as any, 1)
}

const bgThumbEl = ref<HTMLCanvasElement | null>(null)

function renderBgThumb() {
  const canvas = bgThumbEl.value
  if (!canvas) return
  const w = store.editorData.width
  const h = store.editorData.height
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, w, h)
  drawThumbnail(canvas, {
    width: w,
    height: h,
    colors: toRaw(store.editorData.colors),
    layers: toRaw(store.sharedLayers),
  } as any, 1)
}

function renderFrameCels(j: number) {
  displayFrames.value[j]?.layers.forEach((_, li) => renderCel(j, li))
}

function renderAllThumbs() {
  displayFrames.value.forEach((_, j) => renderFrameCels(j))
  if (store.isAnimated) renderBgThumb()
}

onMounted(renderAllThumbs)

let thumbTimer: ReturnType<typeof setTimeout> | null = null
let lastPalette = ''
watch(() => store.drawTurn, () => {
  if (thumbTimer) clearTimeout(thumbTimer)
  thumbTimer = setTimeout(() => {
    thumbTimer = null
    const palette = (store.editorData.colors || []).join(',')
    if (palette !== lastPalette) {
      lastPalette = palette
      renderAllThumbs()
      return
    }
    if (store.isAnimated && store.currentFrameIndex === -1) {
      renderBgThumb()
      return
    }
    renderFrameCels(Math.max(0, store.currentFrameIndex))
  }, 120)
})
watch(() => [store.frameCount, maxLayers.value, store.editorData.colors.length, store.sharedRev], () => {
  nextTick(renderAllThumbs)
})
onBeforeUnmount(() => { if (thumbTimer) clearTimeout(thumbTimer) })

function editShared() {
  store.isPlaying = false
  store.editShared()
}

const playing = computed(() => store.isPlaying)

function togglePlay() {
  if (!store.isAnimated) return
  store.isPlaying = !store.isPlaying
}

function selectFrame(j: number) {
  store.isPlaying = false
  store.setActiveFrame(j)
}

function selectCel(j: number, li: number) {
  selectFrame(j)
  if (displayFrames.value[j]?.layers[li]) {
    store.activateLayer(li)
  }
}

function selectRow(li: number) {
  selectCel(Math.max(0, store.currentFrameIndex), li)
}

function addFrame() {
  store.isPlaying = false
  store.addFrame(true)
}

function onDuplicate() {
  store.isPlaying = false
  store.duplicateFrame(store.currentFrameIndex)
}

function onDelete() {
  store.isPlaying = false
  store.deleteFrame(store.currentFrameIndex)
}

function moveCur(dir: -1 | 1) {
  store.isPlaying = false
  store.moveFrame(store.currentFrameIndex, store.currentFrameIndex + dir)
}

function onReverse() {
  store.isPlaying = false
  store.reverseFrames()
}

function step(dir: -1 | 1) {
  store.isPlaying = false
  store.setActiveFrame(Math.max(0, store.currentFrameIndex) + dir)
}

const durationDraft = ref(100)
watch(
    () => store.frames[store.currentFrameIndex]?.duration ?? Math.round(1000 / store.fps),
    v => { durationDraft.value = v },
    {immediate: true},
)

function commitDuration() {
  store.setFrameDuration(store.currentFrameIndex, Number(durationDraft.value))
}

const fpsDraft = ref(10)
watch(() => store.fps, v => { fpsDraft.value = v }, {immediate: true})

function commitFps() {
  store.setFps(Number(fpsDraft.value))
}

function tagStyle(t: AnimationTag) {
  const len = t.to - t.from + 1
  return {
    left: `${t.from * (CEL + GAP)}px`,
    width: `${len * CEL + (len - 1) * GAP}px`,
    background: t.color,
  }
}

const DIR_GLYPHS: Record<AnimationTag['direction'], string> = {forward: '→', reverse: '←', pingpong: '⇄'}

function selectTag(t: AnimationTag) {
  store.isPlaying = false
  if (store.activeTagId === t.id) {
    store.activeTagId = null
    return
  }
  store.activeTagId = t.id
  store.setActiveFrame(t.from)
}

function onAddTag() {
  store.isPlaying = false
  store.addTag()
}

function patchTag(patch: Partial<AnimationTag>) {
  if (store.activeTagId) store.updateTag(store.activeTagId, patch)
}

function onDeleteTag() {
  if (store.activeTagId) store.deleteTag(store.activeTagId)
}

function colheadStyle(j: number) {
  const t = store.activeTag
  if (!t || j < t.from || j > t.to || j === store.currentFrameIndex) return undefined
  return {boxShadow: `inset 0 2px 0 0 ${t.color}`}
}

function frameMs(f: AnimationFrame) {
  return f.duration ?? Math.round(1000 / store.fps)
}

onUnmounted(() => { store.isPlaying = false })
</script>

<template>
  <Widget label :title="$t('common.animationFrames')" class="timeline">
    <template #chip><span class="icon icon-play"/></template>
    <div class="tl-bar">

      <div class="tl-controls" v-if="store.isAnimated">

        <div class="tl-group">
          <button class="tl-op" :title="$t('c_Timeline.previousFrame')" :disabled="store.currentFrameIndex <= 0" @click="step(-1)">
            <span class="icon icon-angle-left"/>
          </button>
          <button class="tl-play" :title="playing ? $t('c_Timeline.pause') : $t('c_Timeline.play')" @click="togglePlay">
            <span class="icon" :class="playing ? 'icon-pause' : 'icon-play'"/>
          </button>
          <button class="tl-op" :title="$t('c_Timeline.nextFrame')" :disabled="store.currentFrameIndex >= store.frameCount - 1" @click="step(1)">
            <span class="icon icon-angle-right"/>
          </button>
          <span class="tl-counter" :title="$t('c_Timeline.currentFrameTotal')">
            {{ store.currentFrameIndex + 1 }}<i>/</i>{{ store.frameCount }}
          </span>
        </div>

        <span class="tl-divider"/>

        <div class="tl-group">
          <label class="tl-field" :title="$t('c_Timeline.playbackSpeedFramesWithoutTheirOwn')">
            <span>{{ $t('c_Timeline.speed') }}</span>
            <input type="number" min="1" max="60" v-model.number="fpsDraft" @change="commitFps">
            <em>fps</em>
          </label>
          <label class="tl-field" :title="$t('c_Timeline.howLongTheSelectedFrameStays')">
            <span>{{ $t('c_Timeline.frame') }}</span>
            <input type="number" min="10" max="10000" step="10" v-model.number="durationDraft" @change="commitDuration">
            <em>ms</em>
          </label>
        </div>

        <span class="tl-divider"/>

        <div class="tl-group">
          <button
              class="tl-toggle"
              :class="{active: store.loopAnimation}"
              :title="$t('c_Timeline.repeatTheAnimation')"
              @click="store.toggleLoop()"
          >
            <span class="icon icon-repeat"/>
            <span>{{ $t('c_Timeline.loop') }}</span>
          </button>
          <button
              class="tl-toggle"
              :class="{active: store.onionSkin}"
              :title="$t('c_Timeline.showFadedPreviousNextFramesWhile')"
              @click="store.onionSkin = !store.onionSkin"
          >
            <span class="icon icon-onion"/>
            <span>{{ $t('c_Timeline.onion') }}</span>
          </button>
          <button
              class="tl-toggle"
              :title="$t('c_Timeline.tagAFrameRangeIdleWalk')"
              @click="onAddTag"
          >
            <span class="icon icon-plus"/>
            <span>{{ $t('c_Timeline.tag') }}</span>
          </button>
        </div>

        <ui-dropdown-menu class="tl-more" position="bottom" :label="$t('c_Timeline.frameActions')">
          <button class="tl-op" :title="$t('c_Timeline.frameActions')" :aria-label="$t('c_Timeline.frameActions')">
            <span class="icon icon-dots"/>
          </button>
          <template #menu>
            <div class="file-menu">
              <button class="file-menu-item" @click="onDuplicate">
                <span class="icon icon-content-copy"/><span>{{ $t('c_Timeline.duplicateFrame') }}</span>
              </button>
              <button class="file-menu-item" :disabled="store.currentFrameIndex <= 0" @click="moveCur(-1)">
                <span class="icon icon-angle-left"/><span>{{ $t('c_Timeline.moveFrameLeft') }}</span>
              </button>
              <button
                  class="file-menu-item"
                  :disabled="store.currentFrameIndex >= store.frameCount - 1"
                  @click="moveCur(1)"
              >
                <span class="icon icon-angle-right"/><span>{{ $t('c_Timeline.moveFrameRight') }}</span>
              </button>
              <button class="file-menu-item" :disabled="store.frameCount <= 1" @click="onReverse">
                <span class="icon icon-swap"/><span>{{ $t('c_Timeline.reverseFrames') }}</span>
              </button>
              <div class="file-menu-sep"/>
              <button class="file-menu-item tl-del" :disabled="store.frameCount <= 1" @click="onDelete">
                <span class="icon icon-trash"/><span>{{ $t('c_Timeline.deleteFrame') }}</span>
              </button>
            </div>
          </template>
        </ui-dropdown-menu>
      </div>

      <div v-if="store.activeTag" class="tl-tagedit">
        <span class="tl-tag-dot" :style="{background: store.activeTag.color}"/>
        <input
            class="tl-tagname"
            :value="store.activeTag.name"
            maxlength="24"
            :title="$t('c_Timeline.tagNameBecomesTheAnimationName')"
            @change="patchTag({name: ($event.target as HTMLInputElement).value})"
        >
        <label class="tl-tagrange">
          <span>{{ $t('c_Timeline.from') }}</span>
          <input type="number" min="1" :max="store.frameCount" :value="store.activeTag.from + 1"
                 @change="patchTag({from: Number(($event.target as HTMLInputElement).value) - 1})">
        </label>
        <label class="tl-tagrange">
          <span>{{ $t('c_Timeline.to') }}</span>
          <input type="number" min="1" :max="store.frameCount" :value="store.activeTag.to + 1"
                 @change="patchTag({to: Number(($event.target as HTMLInputElement).value) - 1})">
        </label>
        <div class="tl-dirs" :title="$t('c_Timeline.playbackDirection')">
          <button
              v-for="d in (['forward', 'reverse', 'pingpong'] as const)"
              :key="d"
              class="tl-dir"
              :class="{active: store.activeTag.direction === d}"
              :title="$t('c_Timeline.dir_' + d)"
              @click="patchTag({direction: d})"
          >{{ DIR_GLYPHS[d] }}</button>
        </div>
        <button class="tl-tagdel" :title="$t('c_Timeline.deleteTag')" @click="onDeleteTag">
          <span class="icon icon-trash"/>
        </button>
      </div>

      <div ref="gridEl" class="tl-grid no-scrollbar">

        <div v-if="store.isAnimated && store.tags.length" class="tl-tags">
          <button
              v-for="t in store.tags"
              :key="t.id"
              class="tl-tag"
              :class="{active: t.id === store.activeTagId}"
              :style="tagStyle(t)"
              :title="$t('c_Timeline.tagTitle', {name: t.name, from: t.from + 1, to: t.to + 1, dir: $t('c_Timeline.dir_' + t.direction)})"
              @click="selectTag(t)"
          >{{ t.name }} <i>{{ DIR_GLYPHS[t.direction] }}</i></button>
        </div>

        <div class="tl-hrow">
          <div class="tl-corner">{{ $t('common.layers') }}</div>
          <button
              v-for="(f, j) in displayFrames"
              :key="`h${f.id}`"
              class="tl-colhead"
              :class="{active: j === store.currentFrameIndex}"
              :style="colheadStyle(j)"
              :title="store.isAnimated ? $t('c_Timeline.frameNMs', {n: j + 1, ms: frameMs(f)}) : $t('c_Timeline.frameN', {n: 1})"
              @click="selectFrame(j)"
          >
            <b>{{ j + 1 }}</b>
            <i v-if="store.isAnimated">{{ frameMs(f) }}</i>
          </button>
          <button class="tl-addcol" :title="$t('c_Timeline.addFrameDuplicateCurrent')" @click="addFrame">
            <span class="icon icon-plus"/>
          </button>
        </div>

        <div
            v-for="li in rowIndexes"
            :key="`r${li}`"
            class="tl-lrow"
            :class="{'row-active': li === store.currentLayerIndex && !store.editingShared}"
        >
          <button class="tl-rowname" :title="rowName(li)" @click="selectRow(li)">
            <b>{{ rowNum(li) }}</b>
            <span>{{ rowName(li) }}</span>
          </button>
          <button
              v-for="(f, j) in displayFrames"
              :key="`c${f.id}_${li}`"
              class="tl-cel"
              :class="{
                active: j === store.currentFrameIndex && li === store.currentLayerIndex && !store.editingShared,
                col: j === store.currentFrameIndex,
                empty: !f.layers[li],
              }"
              @click="selectCel(j, li)"
          >
            <canvas v-if="f.layers[li]" :ref="el => setCelEl(el, j, li)"/>
          </button>
        </div>

        <div v-if="store.isAnimated" class="tl-lrow tl-bgrow" :class="{'row-active': store.editingShared}">
          <button class="tl-rowname" :title="$t('c_Timeline.staticBackgroundDrawnBehindEveryFr')" @click="editShared">
            <b>{{ $t('c_Timeline.bg') }}</b>
            <span>{{ $t('common.background') }}</span>
          </button>
          <button
              class="tl-cel tl-bgcel"
              :class="{active: store.editingShared}"
              :style="{width: `${store.frameCount * CEL + (store.frameCount - 1) * GAP}px`}"
              :title="$t('c_Timeline.sharedAcrossAllFramesClickTo')"
              @click="editShared"
          >
            <canvas ref="bgThumbEl"/>
            <em>{{ $t('c_Timeline.sharedAcrossAllFrames') }}</em>
          </button>
        </div>
      </div>
    </div>
  </Widget>
</template>

<style scoped>
.timeline :deep(.widget-body) {
  padding: var(--space-2);
}

.tl-bar {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.tl-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.tl-play {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--primary-fill);
  color: var(--primary-foreground, #fff);
  cursor: pointer;
}

.tl-play:hover { opacity: 0.9; }

.tl-group {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.tl-divider {
  width: 1px;
  align-self: stretch;
  min-height: 22px;
  background: var(--border);
}

.tl-counter {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--foreground);
  font-variant-numeric: tabular-nums;
}

.tl-counter i {
  color: var(--muted);
  font-style: normal;
  margin: 0 1px;
}

.tl-op {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
}

.tl-op .icon, .tl-play .icon, .tl-toggle .icon { width: var(--icon-sm); height: var(--icon-sm); }
.tl-op:hover:not(:disabled) { color: var(--foreground); }
.tl-op:disabled { opacity: 0.35; cursor: not-allowed; }

.tl-field {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: text;
}

.tl-field > span {
  font-size: var(--text-2xs);
  font-weight: 700;
  color: var(--foreground);
  white-space: nowrap;
}

.tl-field input {
  width: 52px;
  padding: var(--space-1) var(--space-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--background);
  color: var(--foreground);
  font-size: var(--text-xs);
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.tl-field input:focus {
  outline: none;
  border-color: var(--primary);
}

.tl-field em {
  font-style: normal;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--muted);
}

.tl-more {
  margin-left: auto;
}

.tl-del:not(:disabled) {
  color: var(--danger);
}

.tl-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--muted);
  font-size: var(--text-xs);
  font-weight: 600;
  cursor: pointer;
}

.tl-toggle.active {
  border-color: var(--primary);
  color: var(--primary);
  background: color-mix(in oklab, var(--primary) 10%, var(--surface));
}

.tl-tagedit {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.tl-tag-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.tl-tagname {
  width: 130px;
  padding: var(--space-1) 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--background);
  color: var(--foreground);
  font-size: var(--text-xs);
  font-weight: 600;
}

.tl-tagname:focus { outline: none; border-color: var(--primary); }

.tl-tagrange {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-2xs);
  font-weight: 700;
  color: var(--muted);
}

.tl-tagrange input {
  width: 48px;
  padding: var(--space-1) var(--space-1);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--background);
  color: var(--foreground);
  font-size: var(--text-xs);
  text-align: center;
}

.tl-tagrange input:focus { outline: none; border-color: var(--primary); }

.tl-dirs { display: inline-flex; }

.tl-dir {
  width: 26px;
  height: 26px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  font-size: var(--text-xs);
  cursor: pointer;
}

.tl-dir + .tl-dir { border-left: 0; }
.tl-dir:first-child { border-radius: var(--radius-sm) 0 0 var(--radius-sm); }
.tl-dir:last-child { border-radius: 0 var(--radius-sm) var(--radius-sm) 0; }

.tl-dir.active {
  border-color: var(--primary);
  color: var(--primary);
  background: color-mix(in oklab, var(--primary) 10%, var(--surface));
}

.tl-tagdel {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
}

.tl-tagdel:hover { border-color: var(--danger); color: var(--danger); }

.tl-grid {
  overflow: auto;
  max-height: 240px;
  padding: 2px;
  width: 100%;
  min-width: 0;
  position: relative;
}

.tl-tags {
  position: relative;
  height: 18px;
  margin-bottom: 2px;
  margin-left: 98px;
  width: max-content;
  min-width: calc(100% - 98px);
}

.tl-tag {
  position: absolute;
  top: 0;
  height: 16px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  color: #fff;
  font-size: var(--text-2xs);
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  opacity: 0.75;
  transition: opacity 120ms ease, box-shadow 120ms ease;
}

.tl-tag i {
  font-style: normal;
  opacity: 0.8;
}

.tl-tag:hover { opacity: 1; }

.tl-tag.active {
  opacity: 1;
  box-shadow: 0 0 0 2px color-mix(in oklab, var(--foreground) 60%, transparent);
}

.tl-hrow,
.tl-lrow {
  display: flex;
  align-items: stretch;
  gap: 2px;
  width: max-content;
  min-width: 100%;
}

/* The frame numbers stay while the rows scroll. */
.tl-hrow {
  position: sticky;
  top: -2px;
  z-index: 4;
  padding-bottom: 2px;
  background: var(--surface);
}
.tl-lrow + .tl-lrow { margin-top: 2px; }
.tl-lrow { margin-top: 2px; }
.tl-hrow + .tl-lrow { margin-top: 0; }

.tl-corner,
.tl-rowname {
  flex: none;
  width: 96px;
  position: sticky;
  left: 0;
  z-index: 3;
  background: var(--background);
}

.tl-corner {
  display: flex;
  align-items: center;
  padding: 0 6px;
  font-size: var(--text-2xs);
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.tl-colhead {
  flex: none;
  width: 34px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2px 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
}

.tl-colhead b {
  font-size: var(--text-2xs);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.tl-colhead i {
  font-style: normal;
  font-size: var(--text-2xs);
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
}

.tl-colhead.active {
  border-color: var(--primary);
  background: color-mix(in oklab, var(--primary) 12%, var(--surface));
  color: var(--primary);
}

.tl-addcol {
  flex: none;
  width: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
}

.tl-addcol .icon { width: var(--icon-sm); height: var(--icon-sm); }
.tl-addcol:hover { color: var(--primary); border-color: var(--primary); }

.tl-rowname {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--muted);
  font-size: var(--text-2xs);
  cursor: pointer;
  text-align: left;
  overflow: hidden;
}

.tl-rowname b {
  flex: none;
  min-width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: var(--text-2xs);
  font-weight: 800;
}

.tl-rowname span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

.row-active .tl-rowname {
  border-color: var(--primary);
  color: var(--primary);
}

.row-active .tl-rowname b {
  border-color: var(--primary);
  background: var(--primary-fill);
  color: var(--primary-foreground, #fff);
}

.tl-cel {
  flex: none;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background:
      linear-gradient(45deg, #e5e7eb 25%, transparent 25%),
      linear-gradient(-45deg, #e5e7eb 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #e5e7eb 75%),
      linear-gradient(-45deg, transparent 75%, #e5e7eb 75%),
      #fff;
  background-size: 8px 8px;
  background-position: 0 0, 0 4px, 4px -4px, -4px 0;
  cursor: pointer;
  overflow: hidden;
}

.tl-cel canvas {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
  display: block;
}

.tl-cel.col {
  border-color: color-mix(in oklab, var(--primary) 45%, var(--border));
}

.tl-cel.active {
  border-color: var(--primary);
  box-shadow: 0 0 0 2px color-mix(in oklab, var(--primary) 30%, transparent);
}

.tl-cel.empty {
  background: var(--surface);
  cursor: default;
}

.tl-bgrow .tl-rowname { border-style: dashed; }

.tl-bgcel {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  justify-content: flex-start;
  padding: 0;
  border-style: dashed;
}

.tl-bgcel canvas {
  flex: none;
  width: 32px;
  height: 32px;
}

.tl-bgcel em {
  font-style: normal;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
}
</style>
