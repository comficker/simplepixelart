<script setup lang="ts">
import {isAutoSlug, isPlaceholderTitle, slugify} from '~/helper/publish'
const {t, locale} = useI18n()

// `k3`: the K3 "pixel windows" layout (pages/editor.vue). The toolbar moves up
// into the page's head row, the canvas fills the desk and every panel floats
// on it as a window that can be dragged and folded (useK3Desk).
// preset: what a blank canvas starts as on a landing page for one kind of
// art (/sprite-maker opens 32×32 with a game palette). Applied only when the
// board that loads is empty, so it never touches work in progress.
type EditorPreset = { w?: number, h?: number, colors?: string[], frames?: number }
const props = withDefaults(defineProps<{ k3?: boolean, preset?: EditorPreset }>(), {k3: false})

const localePath = useLocalePath()
const artImage = useArtImage()
import {markRaw, onMounted, ref, toRaw} from "vue";
import {buildIsoPath, compositeFrame, drawThumbnail, editorDataToJSON, editorDataToSVG, paintLayers} from "~/helper/canvas";
import {hexToRgb} from "~/helper/color";
import {downloadBlob, generateUUID, sharedPage2EditorData} from "~/helper/utils";
import {cellsBetween} from "~/helper/tileBrush";
import {constrainShape, isCorner, isoLineCells, lassoCells, type Pt, shapeCells, type ShapeKind} from "~/helper/drawTools";
import {isAsepriteFile} from "~/helper/aseprite";
import {LICENSES} from "~/helper/constants";
import {saveWorkspaceFull} from "~/helper/workspaceSnapshot";
import {isWindowsApp} from "~/helper/windows-app";
import {previewModesFor, previewOf} from "~/helper/previews";
import {toast} from "vue-sonner";

const canvas = ref<HTMLCanvasElement | null>(null);
let ctx: CanvasRenderingContext2D | null = null;
const miniMap = ref<HTMLCanvasElement | null>(null);
let miniMapCtx: CanvasRenderingContext2D | null = null;

const store = useEditor()
const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()

const activeTilesetId = computed<string | null>(() => store.editorData?.meta?.tileset?.id || null)

const showPublishModal = ref(false)
const publishStep = ref<'edit' | 'done'>('edit')

const showPngModal = ref(false)

const showDeleteConfirm = ref(false)
const deleting = ref(false)
const tileStripRef = ref<{
  removeItem: (id: string | number) => void
  refresh: () => void
  siblingId: (exclude?: string | number) => string | null
} | null>(null)

const shareMeta = computed(() => ({
  url: `${config.public.siteUrl || 'https://simplepixelart.com'}/art/${editorData.value.id_string}`,
  title: t('c_PXEditor.shareTitle', {name: editorData.value.name || t('common.untitled')}),
  desc: editorData.value.desc || t('c_PXEditor.shareDesc'),
  imgSrc: `${config.public.api}/coloring/files/art-social/${editorData.value.id_string}.png`
}))

const socialUrls = computed(() => {
  const url = encodeURIComponent(shareMeta.value.url)
  const title = encodeURIComponent(shareMeta.value.title)
  const img = encodeURIComponent(shareMeta.value.imgSrc || '')
  return {
    twitter: `https://twitter.com/intent/tweet?url=${url}&text=${title}`,
    reddit: `https://www.reddit.com/submit?url=${url}&title=${title}`,
    pinterest: `https://www.pinterest.com/pin/create/button/?url=${url}&media=${img}&description=${title}`,
  }
})

const auth = useAuthStore()
const showLoginPrompt = ref(false)

const isCurrentArtSaved = computed(() =>
    auth.isLogged && typeof editorData.value.id === 'number' && !!editorData.value.id_string,
)

async function loadTileRef(idStr: string, tsId?: string) {
  if (!idStr) return
  const live = editorData.value
  if (live && (String(live.id) === idStr || live.id_string === idStr)) {
    focusActiveBoard()
    return
  }
  const board = store.boards.find(b => b.id === idStr || b.data?.id_string === idStr)
  if (board) {
    store.setActiveBoard(board.id)
    focusActiveBoard()
    return
  }
  canvasReady.value = false
  try {
    let data: any = null
    let ws: Record<string, any> = {}
    try { ws = JSON.parse(localStorage.getItem('workspaces') || '{}') } catch {  }
    if (ws[idStr]) {
      data = JSON.parse(JSON.stringify(ws[idStr]))
    } else {
      const res = await useNativeFetch<any>(`/coloring/shared-pages/${idStr}/`)
      const mine = auth.logged?.id === res?.user?.id
      data = sharedPage2EditorData(res, mine
          ? {id: res.id, id_string: res.id_string, template: null}
          : {id: generateUUID(), id_string: '', template: res.id})
    }
    if (tsId) data.meta = {...(data.meta || {}), tileset: {id: tsId}}
    store.addBoardWithData(data)
    focusActiveBoard()
  } catch {
    toast.error(t('c_PXEditor.couldNotOpenTile'))
  } finally {
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => { canvasReady.value = true })
    } else {
      canvasReady.value = true
    }
  }
}

function purgeLocalArt(id: string | number) {
  const key = id.toString()
  try {
    const ws = JSON.parse(localStorage.getItem('workspaces') || '{}')
    if (ws[key] !== undefined) { delete ws[key]; localStorage.setItem('workspaces', JSON.stringify(ws)) }
    const hs = JSON.parse(localStorage.getItem('histories') || '{}')
    if (hs[key] !== undefined) { delete hs[key]; localStorage.setItem('histories', JSON.stringify(hs)) }
  } catch {  }
  if (localStorage.getItem('workspace_current') === key) localStorage.setItem('workspace_current', '')
}

async function destroyCurrent(silent = false) {
  if (deleting.value) return
  deleting.value = true
  const id = editorData.value.id
  const idString = editorData.value.id_string
  const isCloud = auth.isLogged && typeof id === 'number' && !!idString

  const nextIdStr = isCloud ? (tileStripRef.value?.siblingId(idString) || null) : null

  try {
    if (isCloud) {
      await useNativeFetch(`/coloring/shared-pages/${id}/`, {method: 'DELETE'})
    }
  } catch {
    toast.error(t('c_PXEditor.deleteFailed'))
    deleting.value = false
    return
  }

  purgeLocalArt(id)
  tileStripRef.value?.removeItem(id)
  if (idString) tileStripRef.value?.removeItem(idString)
  showDeleteConfirm.value = false

  // In a workspace of several boards the deleted art's board just goes away.
  if (store.boards.length > 1) {
    store.removeBoard(store.activeBoardId)
    scheduleDraw()
    if (!silent) toast.success(t('c_PXEditor.deleted'))
    deleting.value = false
    return
  }

  if (nextIdStr) {
    canvasReady.value = false
    await store.load(nextIdStr)
    setupCanvas()
    newSize.value = {width: editorData.value.width, height: editorData.value.height}
    scheduleDraw()
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => { canvasReady.value = true })
    else canvasReady.value = true
    toast.success(t('c_PXEditor.deletedOpenedNext'))
  } else {
    store.resetEditorData()
    localStorage.setItem('workspace_current', '')
    if (route.query.id) router.replace({query: {}}).catch(() => {})
    setupCanvas()
    newSize.value = {width: editorData.value.width, height: editorData.value.height}
    scheduleDraw()
    toast.success(t('c_PXEditor.deleted'))
  }
  deleting.value = false
}

const PUBLISH_STATUSES = computed(() => [
  {value: 'public', label: t('c_PXEditor.publicListedInTheGallery'), action: 'publish'},
  {value: 'draft', label: t('c_PXEditor.privateDraftOnlyYouCanSee'), action: 'saveDraft'},
] as const)
const publishStatus = ref<'public' | 'draft'>('draft')
const publishLicense = ref('')
// Offer the piece as a base others can start from (public pieces only).
const publishBase = ref(false)
// The publish form starts from what was picked last time: status, license
// and, for staff, publishing as a bot. Saved when the visitor changes one.
const PUBLISH_PREFS_KEY = 'publish_prefs'
function readPublishPrefs(): {status?: 'public' | 'draft', license?: string, boost?: boolean} {
  try { return JSON.parse(localStorage.getItem(PUBLISH_PREFS_KEY) || '{}') || {} } catch { return {} }
}
function rememberPublishPrefs() {
  try {
    localStorage.setItem(PUBLISH_PREFS_KEY, JSON.stringify({
      status: publishStatus.value, license: publishLicense.value,
      // Only staff see the bot toggle; nobody else may clear their choice.
      boost: isAdmin.value ? boostOnPublish.value : readPublishPrefs().boost,
    }))
  } catch {  }
}

/* Staff only: publish the piece under one of the bot accounts instead of
   this one, so the creator board has something to rank before the site has
   real accounts. A small drip of likes and follows rides along. */
const isAdmin = computed(() => !!auth.logged?.is_staff)
const boostOnPublish = ref(false)
const publishAction = computed(() =>
    t('common.' + (PUBLISH_STATUSES.value.find(s => s.value === publishStatus.value)?.action || 'save')))

function openPublish() {
  if (!auth.isLogged) {
    showLoginPrompt.value = true
    return
  }
  // The button that opens this says Publish, so that is what it does unless
  // the piece was published before and later made private again.
  // A piece published before keeps its own status and license (no license
  // means all rights reserved); a first publish starts from the last choices.
  const meta = editorData.value.meta as any
  const prefs = meta?.published_at ? {} : readPublishPrefs()
  publishStatus.value = editorData.value.is_public || !meta?.published_at ? (prefs.status || 'public') : 'draft'
  boostOnPublish.value = isAdmin.value && !!readPublishPrefs().boost
  publishLicense.value = meta?.license || prefs.license || ''
  publishBase.value = !!editorData.value.is_base
  publishStep.value = 'edit'
  showPublishModal.value = true
  loadEconomyForPublish()
}

const aiMeta = ref<{ enabled: boolean; cost: number; balance: number } | null>(null)
const aiBusy = ref(false)

async function loadEconomyForPublish() {
  try {
    const res = await useNativeFetch<any>('/coloring/economy/')
    aiMeta.value = {
      enabled: !!res.ai_enabled,
      cost: res.actions?.gen_meta ?? 1,
      balance: res.balance ?? 0,
    }
  } catch { aiMeta.value = null }
}

async function genMetaWithAI() {
  if (aiBusy.value || !aiMeta.value?.enabled) return
  aiBusy.value = true
  try {
    const tmp = document.createElement('canvas')
    tmp.width = editorData.value.width
    tmp.height = editorData.value.height
    drawThumbnail(tmp, editorData.value, 1)
    const res = await useNativeFetch<{ title: string; description: string; tags: string[]; slug?: string; balance: number }>(
        '/coloring/economy/gen-meta/', {
          method: 'POST',
          body: {
            image: tmp.toDataURL('image/png'),
            width: editorData.value.width,
            height: editorData.value.height,
            colors: editorData.value.colors,
            tags: editorData.value.tags || [],
            // What the artist has already typed. The model rewrites these
            // rather than replacing them, so a piece they have named and
            // described comes back as their listing, tidied.
            name: editorData.value.name || '',
            desc: editorData.value.desc || '',
          },
        })
    editorData.value.name = res.title
    editorData.value.desc = res.description
    if (res.tags?.length) editorData.value.tags = res.tags
    if (res.slug && !editorData.value.is_public) editorData.value.id_string = res.slug
    if (aiMeta.value) aiMeta.value.balance = res.balance
    toast.success(t('c_PXEditor.filledByAi', {count: aiMeta.value?.cost ?? 1}))
  } catch (e: any) {
    const s = e?.status ?? e?.response?.status
    if (s === 402) toast.error(t('c_AgentChat.notEnoughCredits'))
    /* A rate limit spends nothing -- it is refused before the view runs --
       so the refund line would be a lie, and the real answer is how long
       to wait. The header is authoritative; the body carries the same
       number for the case where the header is stripped in between. */
    else if (s === 429) toast.error(t('c_PXEditor.tooManyAiRequests', {time: retryMinutes(e)}))
    else if (s === 503) toast.error(t('c_PXEditor.aiSwitchedOff'))
    else toast.error(t('c_PXEditor.aiCouldNotRead'))
  } finally {
    aiBusy.value = false
  }
}

function retryMinutes(e: any) {
  const header = Number(e?.response?.headers?.get?.('retry-after'))
  const body = Number(String(e?.response?._data?.detail || '').match(/(\d+) second/)?.[1])
  const secs = header || body
  if (!secs) return t('c_PXEditor.aFewMinutes')
  const mins = Math.max(1, Math.ceil(secs / 60))
  return t('c_PXEditor.nMinutes', {count: mins}, mins)
}

/* A publish can come back held: the rights filter downgrades public to
   pending when a name, description or tag matches something protected. */
const heldForReview = computed(() => editorData.value.status === 'pending')

const BOOST_ERRORS: Record<string, string> = {
  PAGE_NOT_PUBLIC: 'Saved, but held for review — a tag flagged it. Approve it in /admin, then hand it over.',
  NO_BOTS_AVAILABLE: 'No bot accounts available',
}

async function boostArt() {
  const id = editorData.value.id
  // id_string only exists once the server has the page: without it `id` is
  // still the local draft key and the request would address the wrong row.
  if (!id || !editorData.value.id_string) {
    toast.error('Saved, but the boost needs the artwork on the server first')
    return
  }
  try {
    const res = await useNativeFetch<{creator: string | null}>(
        `/coloring/shared-pages/${id}/boost/`, {method: 'POST', body: {}})
    toast.success(res.creator ? `Published as @${res.creator}` : 'Queued for bot activity')
  } catch (e: any) {
    const code = e?.response?._data?.[0] || e?.data?.[0]
    /* PAGE_NOT_PUBLIC is the one that actually happens: a tag like a game
       name trips the rights filter and the piece is held for review, so it
       is not public at the moment the box is ticked. */
    toast.error(BOOST_ERRORS[code] || `Could not hand this over to a bot account${code ? ` (${code})` : ''}`)
  }
}

// The server refuses a blank piece (ART_EMPTY): say so on the form, before the click.
const publishBlank = computed(() => publishStatus.value === 'public' && store.isBlank())

// The toolbar's Save: autosave already runs, but with Publish the only
// button there, people pressed it to save and published by mistake.
async function saveDraftNow() {
  try {
    await store.flush()
  } catch {
    return
  }
  if (store.saveError) return
  const key = !auth.isLogged ? 'savedInBrowser' : editorData.value.is_public ? 'saved' : 'savedPrivate'
  toast.success(t(`c_PXEditor.${key}`))
}

const titleNeeded = computed(() =>
    publishStatus.value === 'public' && isPlaceholderTitle(editorData.value.name))

async function saveArt() {
  if (titleNeeded.value) return
  if (publishStatus.value === 'public' && store.isBlank()) {
    toast.error(t('c_PXEditor.drawBeforePublishing'))
    track('publish_failed', {reason: 'ART_EMPTY'})
    return
  }
  const wasPublic = !!editorData.value.is_public
  editorData.value.is_public = publishStatus.value === 'public'
  if (editorData.value.is_public && !editorData.value.meta?.published_at && isAutoSlug(editorData.value.id_string)) {
    const slug = slugify(editorData.value.name || '')
    if (slug) editorData.value.id_string = slug
  }
  editorData.value.is_base = editorData.value.is_public && publishBase.value
  if (editorData.value.is_public) {
    const meta: any = {...(editorData.value.meta || {})}
    if (publishLicense.value) meta.license = publishLicense.value
    else delete meta.license
    editorData.value.meta = meta
  }
  store.saveState(false)
  await store.saveNow()
  // The store already said so in a toast; stay on the form instead of
  // showing "published" for a save that never reached the server.
  if (store.saveError) {
    if (editorData.value.is_public) track('publish_failed', {reason: store.saveError})
    return
  }
  if (editorData.value.is_public && !wasPublic) {
    track('publish', {width: editorData.value.width, height: editorData.value.height})
    sendToolUsage('publish')
  }
  if (isAdmin.value && boostOnPublish.value && heldForReview.value) {
    toast.error(BOOST_ERRORS.PAGE_NOT_PUBLIC)
  } else if (isAdmin.value && boostOnPublish.value && editorData.value.is_public) {
    await boostArt()
  }
  if (editorData.value.id_string) {
    publishStep.value = 'done'
  } else {
    showPublishModal.value = false
    toast.success(t('c_PXEditor.saved'))
  }
}

function copyLink() {
  const url = `${config.public.siteUrl || 'https://simplepixelart.com'}/art/${editorData.value.id_string}`
  navigator.clipboard.writeText(url)
  toast.success(t('c_PXEditor.linkCopied'))
}

const EDITOR_SIZE = ref(384)
const MINIMAP_SIZE = ref(80)
const newSize = ref({width: 16, height: 16})
const zoom = ref(29);
const cam = ref({x: 0, y: 0});
const stageW = ref(384);
const stageH = ref(384);
let dpr = 1;
const ZOOM_MIN = 0.1;
const ZOOM_MAX = 64;
const BOARD_ACTIVE = '#4f46e5';
const DOT_W = 18, DOT_H = 16;

const coarsePointer = ref(false);

const boardMenu = ref<{ id: string; x: number; y: number } | null>(null);

const DESK_BG = { dark: '#1b1b1f', light: '#eceef1' };
const deskBg = ref(DESK_BG.dark);
const deskGrid = ref(true);
const deskGridStyle = ref<'solid' | 'dashed' | 'dots'>('solid');
/** How a painted pixel is drawn on the board. 'square' keeps the fast path --
 *  one scaled drawImage of the whole 1:1 buffer -- and the other two cost a
 *  per-cell loop, so they stay opt-in. */
const cellStyle = ref<'square' | 'x' | 'bead'>('square');
const CELL_STYLES = [
  {id: 'square', label: t('c_PXEditor.square'), icon: 'icon-square'},
  {id: 'x', label: t('c_PXEditor.cross'), icon: 'icon-close'},
  {id: 'bead', label: t('c_PXEditor.bead'), icon: 'icon-circle-outline'},
] as const;
const deskGridShape = ref<'square' | 'iso'>('square');
const deskGridColor = ref('');
const deskGridCell = ref({ width: 1, height: 1 });
watch(cellStyle, (v) => {
  try { localStorage.setItem('editor_cell_style', v); } catch {  }
  scheduleDraw();
});

const isCustomDeskBg = computed(() => {
  const c = deskBg.value.toLowerCase();
  return c !== DESK_BG.dark && c !== DESK_BG.light;
});
function setDeskCell(axis: 'width' | 'height', v: string) {
  const n = Math.max(1, Math.min(64, Math.round(Number(v) || 1)));
  deskGridCell.value = { ...deskGridCell.value, [axis]: n };
}

function deskIsLight(): boolean {
  const h = deskBg.value.replace('#', '');
  if (h.length < 6) return false;
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 140;
}
// A board's look -- checker size and colours, guide colour -- is its own
// (meta.board), like its grid mode and guides. A board that never set one
// shows the look chosen before it became per board.
const boardLookFallback = {size: 1, a: '', b: '', guide: ''};
type BoardLook = typeof boardLookFallback;

function lookOf(data: any): BoardLook {
  const l = data?.meta?.board || {};
  return {
    size: Number.isFinite(l.checker?.size) ? l.checker.size : boardLookFallback.size,
    a: l.checker?.a ?? boardLookFallback.a,
    b: l.checker?.b ?? boardLookFallback.b,
    guide: l.guideColor ?? boardLookFallback.guide,
  };
}

let lookSaveTimer: ReturnType<typeof setTimeout> | null = null;
function setLook(patch: Partial<BoardLook>) {
  const meta: any = editorData.value.meta || (editorData.value.meta = {} as any);
  const next = {...lookOf(editorData.value), ...patch};
  meta.board = {checker: {size: next.size, a: next.a, b: next.b}, guideColor: next.guide};
  boardBuffers.delete(String(store.activeBoardId));
  scheduleDraw();
  // A colour input fires on every step of a drag: one history entry for it.
  if (lookSaveTimer) clearTimeout(lookSaveTimer);
  lookSaveTimer = setTimeout(() => store.saveState(), 400);
}

const checkerSize = computed({get: () => lookOf(editorData.value).size, set: (v: number) => setLook({size: v})});
const checkerA = computed({get: () => lookOf(editorData.value).a, set: (v: string) => setLook({a: v})});
const checkerB = computed({get: () => lookOf(editorData.value).b, set: (v: string) => setLook({b: v})});
const guideColor = computed({get: () => lookOf(editorData.value).guide, set: (v: string) => setLook({guide: v})});

// Light, dark and mid-grey canvas backgrounds, one tap apart: white art was
// hard to see on the default white/grey checker, and the colour pickers for
// it sit deep in the settings sheet.
const CHECKER_PRESETS = [['', ''], ['#2b2b2b', '#3a3a3a'], ['#8c8c8c', '#a0a0a0']] as const;
const checkerPreset = computed(() => Math.max(0, CHECKER_PRESETS.findIndex(([a, b]) => a === checkerA.value && b === checkerB.value)));
function cycleChecker() {
  const [a, b] = CHECKER_PRESETS[(checkerPreset.value + 1) % CHECKER_PRESETS.length]!;
  setLook({a, b});
}

function setCheckerSize(v: string | number) {
  checkerSize.value = Math.max(1, Math.min(64, Math.round(Number(v) || 1)));
}

const draggingGuide = ref<{ axis: 'v' | 'h'; index: number } | null>(null);
const hoverGuide = ref<{ axis: 'v' | 'h'; index: number } | null>(null);
const GUIDE_HIT_PX = 5;

function boardGuides(): { v: number[]; h: number[] } {
  const meta: any = editorData.value.meta || (editorData.value.meta = {} as any);
  if (!meta.guides) meta.guides = {v: [], h: []};
  if (!Array.isArray(meta.guides.v)) meta.guides.v = [];
  if (!Array.isArray(meta.guides.h)) meta.guides.h = [];
  return meta.guides;
}

function addGuide(axis: 'v' | 'h') {
  const g = boardGuides();
  const max = axis === 'v' ? editorData.value.width : editorData.value.height;
  g[axis].push(Math.round(max / 2));
  store.saveState();
  scheduleDraw();
}

function addGuidePreset(kind: 'center' | 'thirds') {
  const g = boardGuides();
  const w = editorData.value.width, h = editorData.value.height;
  const want = kind === 'center'
      ? {v: [w / 2], h: [h / 2]}
      : {v: [w / 3, (2 * w) / 3], h: [h / 3, (2 * h) / 3]};
  let added = 0;
  for (const axis of ['v', 'h'] as const) {
    for (const p of want[axis]) {
      const pos = Math.round(p);
      if (!g[axis].includes(pos)) { g[axis].push(pos); added++; }
    }
  }
  if (!added) return;
  store.saveState();
  scheduleDraw();
}

function clearGuides() {
  const g = boardGuides();
  if (!g.v.length && !g.h.length) return;
  g.v = [];
  g.h = [];
  store.saveState();
  scheduleDraw();
}

const guideCount = computed(() => {
  const g: any = editorData.value.meta?.guides;
  return (g?.v?.length || 0) + (g?.h?.length || 0);
});

function artPos(e: MouseEvent | TouchEvent): { x: number; y: number } {
  const rect = canvas.value!.getBoundingClientRect();
  const {x: cx, y: cy} = getClientPos(e);
  const {x: ox, y: oy} = artOffset.value;
  return {x: (cx - rect.left - ox) / zoom.value, y: (cy - rect.top - oy) / zoom.value};
}

function guideAt(e: MouseEvent | TouchEvent): { axis: 'v' | 'h'; index: number } | null {
  if (store.currentTool !== 'select') return null;
  const g: any = editorData.value.meta?.guides;
  if (!g || (!g.v?.length && !g.h?.length)) return null;
  const p = artPos(e);
  const z = zoom.value;
  const w = editorData.value.width, h = editorData.value.height;
  const m = (GUIDE_HIT_PX + 3) / z;
  if (p.x < -m || p.x > w + m || p.y < -m || p.y > h + m) return null;
  const tol = GUIDE_HIT_PX / z;
  for (let i = 0; i < (g.v || []).length; i++) {
    if (Math.abs(g.v[i] - p.x) <= tol) return {axis: 'v', index: i};
  }
  for (let i = 0; i < (g.h || []).length; i++) {
    if (Math.abs(g.h[i] - p.y) <= tol) return {axis: 'h', index: i};
  }
  return null;
}

function doGuideDrag(e: MouseEvent) {
  const d = draggingGuide.value;
  if (!d) return;
  const g = boardGuides();
  const p = artPos(e);
  g[d.axis][d.index] = Math.round(d.axis === 'v' ? p.x : p.y);
  scheduleDraw();
}

function endGuideDrag() {
  const d = draggingGuide.value;
  if (!d) return;
  const g = boardGuides();
  const max = d.axis === 'v' ? editorData.value.width : editorData.value.height;
  const pos = g[d.axis][d.index]!;
  if (pos < 0 || pos > max) g[d.axis].splice(d.index, 1);
  draggingGuide.value = null;
  window.removeEventListener('mousemove', doGuideDrag);
  store.saveState();
  scheduleDraw();
}

function deskGridColorEff(): string {
  if (deskGridColor.value) return deskGridColor.value;
  return deskIsLight() ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.13)';
}
const referenceImage = ref<HTMLImageElement | null>(null);
const referenceVisible = ref(true);
const referenceOpacity = 0.5;
const showBoardChrome = ref(true);
const spacePressed = ref(false);
const panStart = ref({x: 0, y: 0});
const initialDistance = ref(0);
const initialZoom = ref(0);
const isMoving = ref(false);
// Move tool with two or more layers picked: they all shift together.
const isMovingLayers = ref(false);
let movingLayerIdx: number[] = [];
// K3: Tab hides every window for a clear canvas, Tab again brings them back.
const panelsHidden = ref(false);
const isDrawing = ref(false);
const isShaping = ref(false);
let shapeStart: Pt = {x: 0, y: 0};
const lassoPath = shallowRef<Pt[]>([]);
const isStarted = ref(false);
const isPanning = ref(false);
const linkResize = ref(false);
const isPinching = ref(false);
const moveStart = ref({x: 0, y: 0});
// Last pointer position of a content move, to tell where it was dropped.
let moveLastClient: { clientX: number, clientY: number } | null = null;
// While content is dragged: the other board under the pointer (drawn
// highlighted, it is where a drop lands) and whether Alt asks for a copy.
const dropTargetId = ref('');
const boardBtnTip = ref('');
// A board is dragged by its band and frame like any other window: the hand
// over them, whatever the tool. '' leaves the tool's own cursor.
const chromeCursor = ref('');
const boardCursor = computed(() =>
    isMovingBoard.value ? 'grabbing' : isTransforming.value ? chromeCursor.value.replace(/^grab$/, 'grabbing') : spacePressed.value ? '' : boardBtnTip.value ? 'pointer' : chromeCursor.value);
const isTransforming = ref(false);
let moveCopy = false;
const needSave = ref(false);
const canvasReady = ref(false);
const hoverPos = ref<{ x: number; y: number } | null>(null);
watch(hoverPos, (p) => { store.hoverCell = p ? {x: p.x, y: p.y} : null; });
const hoverInSelection = computed(() =>
    store.currentTool === 'select' &&
    store.selectionState.bounds.active &&
    !!hoverPos.value &&
    store.checkKeyInSelection(`${hoverPos.value.x}_${hoverPos.value.y}`)
);
const bgImage = ref<HTMLImageElement | null>(null);
let bgImageUrlCache = '';

const settingsView = ref<'main' | 'resize' | 'bg' | 'canvas' | 'board' | 'cell' | 'tint' | 'copyTo' | 'moveTo'>('main');
const bgTab = ref<'none' | 'transparent' | 'solid' | 'art'>('none');
const bgSolidColor = ref('#FFFFFF');
const myArts = ref<Array<{id: string; name: string; thumb: string}>>([]);
const loadingMyArts = ref(false);
const myArtsLoaded = ref(false);
const failedBgThumb = reactive<Record<string, boolean>>({});

function openBgPicker() {
  const cfg = store.bgConfig;
  bgTab.value = cfg.type;
  bgSolidColor.value = cfg.color || '#FFFFFF';
  if (auth.isLogged && !myArtsLoaded.value) loadMyArts();
  settingsView.value = 'bg';
}

function openResize() {
  newSize.value = {
    width: editorData.value.width,
    height: editorData.value.height,
  };
  linkResize.value = editorData.value.width === editorData.value.height;
  settingsView.value = 'resize';
}

function applyPreset(p: EditorPreset) {
  const d = store.editorData
  if (p.w && p.h && (d.width !== p.w || d.height !== p.h)) {
    store.resize({width: clampDim(p.w), height: clampDim(p.h)})
  }
  if (p.colors?.length) store.applyPalette(p.colors, 'replace')
  if (p.frames && p.frames > 1 && store.frameCount < p.frames) {
    // Not animated yet, the piece counts no frames; the first addFrame turns
    // the drawing into frame 1 and adds frame 2. Re-read the count each time,
    // with a cap so a full timeline cannot loop forever.
    const want = Math.min(p.frames, 64)
    for (let guard = 0; store.frameCount < want && guard < 64; guard++) store.addFrame(false)
    store.setActiveFrame(0)
  }
}

function clampDim(v: unknown): number {
  const n = Math.round(Number(v) || 0);
  return Math.min(128, Math.max(1, n));
}

function onResizeWidth(v: unknown) {
  const w = clampDim(v);
  newSize.value.width = w;
  if (linkResize.value) newSize.value.height = w;
}

function onResizeHeight(v: unknown) {
  const h = clampDim(v);
  newSize.value.height = h;
  if (linkResize.value) newSize.value.width = h;
}

function setResizePreset(s: number) {
  newSize.value = {width: s, height: s};
}

function applyResize() {
  const width = clampDim(newSize.value.width);
  const height = clampDim(newSize.value.height);
  if (width !== editorData.value.width || height !== editorData.value.height) {
    store.resize({width, height, anchor: {x: resizeAnchor.value % 3, y: Math.floor(resizeAnchor.value / 3)}});
  }
  settingsView.value = 'main';
}

// Which part of the art stays put, 0-8 from the top left.
const resizeAnchor = ref(0);

const resizeShrinks = computed(() =>
    clampDim(newSize.value.width) < editorData.value.width ||
    clampDim(newSize.value.height) < editorData.value.height,
);

async function loadMyArts() {
  if (!auth.logged?.username) return;
  loadingMyArts.value = true;
  try {
    const res = await useNativeFetch<{results: Array<{id_string: string; name: string}>}>(
        '/coloring/shared-pages/',
        {
          params: {
            user: auth.logged.username,
            page_size: 24,
            ordering: '-updated',
            is_tile: false,
          },
        }
    );
    myArts.value = res.results.map(r => ({
      id: r.id_string,
      name: r.name || r.id_string,
      thumb: artImage(r),
    }));
    myArtsLoaded.value = true;
  } catch {


  } finally {
    loadingMyArts.value = false;
  }
}

const showArtPicker = ref(false);
const loadingArtInsert = ref(false);
const pickerArts = ref<Array<{id: string; name: string; thumb: string; status?: string; updated?: string}>>([]);
const pickerLoading = ref(false);

async function fetchPickerArts() {
  if (!auth.logged?.username) return;
  pickerLoading.value = true;
  try {
    const res = await useNativeFetch<{results: Array<{id_string: string; name: string; status?: string; updated?: string}>}>(
        '/coloring/shared-pages/',
        {params: {user: auth.logged.username, page_size: 100, ordering: '-updated', is_tile: false}}
    );
    pickerArts.value = (res.results || []).map(r => ({
      id: r.id_string,
      name: r.name || r.id_string,
      status: r.status,
      updated: r.updated,
      thumb: artImage(r),
    }));
  } catch {
    pickerArts.value = [];
  } finally {
    pickerLoading.value = false;
  }
}

function openArtPicker() {
  showArtPicker.value = true;
  if (auth.isLogged) fetchPickerArts();
  else buildLocalBoards();
}

async function loadArtIntoBoard(art: {id: string; name: string}) {
  if (loadingArtInsert.value) return;
  loadingArtInsert.value = true;
  try {
    const res = await useNativeFetch<any>(`/coloring/shared-pages/${art.id}/`);
    const mine = auth.logged?.id === res?.user?.id;
    const data = sharedPage2EditorData(res, mine
        ? {id: res.id, id_string: res.id_string, template: null}
        : {id: generateUUID(), id_string: '', template: res.id});
    store.addBoardWithData(data);
    fitAllBoards();
    showArtPicker.value = false;
    toast.success(t('c_PXEditor.addedToCanvas', {name: data.name || t('common.untitled')}));
  } catch (e) {
    toast.error(t('c_StampPicker.couldNotLoadArt'));
  } finally {
    loadingArtInsert.value = false;
  }
}

// Bases: public pieces offered as starting points (is_base). Picking one
// adds a copy as a new board -- the base itself is never edited -- and the
// copy's `template` points back, so the base's remix count is its use count.
const showBasePicker = ref(false);
const baseLoading = ref(false);
const baseItems = ref<Array<{id: string; name: string; previewImgs: string[]}>>([]);

async function openBasePicker() {
  showBasePicker.value = true;
  if (baseItems.value.length) return;
  baseLoading.value = true;
  try {
    const res = await useNativeFetch<{results: Array<{id_string: string; name: string}>}>(
        '/coloring/shared-pages/',
        {params: {is_base: true, status: 'public', page_size: 100, ordering: '-id', lite: 1}}
    );
    baseItems.value = (res.results || []).map(r => ({id: r.id_string, name: r.name || r.id_string, previewImgs: [artImage(r)]}));
  } catch {
    baseItems.value = [];
  } finally {
    baseLoading.value = false;
  }
}

async function onPickBase(id: string) {
  if (loadingArtInsert.value) return;
  loadingArtInsert.value = true;
  try {
    const res = await useNativeFetch<any>(`/coloring/shared-pages/${id}/`);
    const data = sharedPage2EditorData(res, {id: generateUUID(), id_string: '', template: res.id, desc: '', is_base: false});
    data.status = 'draft';
    data.is_public = false;
    const meta: any = {...(data.meta || {})};
    delete meta.license;
    data.meta = meta;
    store.addBoardWithData(data);
    fitAllBoards();
    showBasePicker.value = false;
    track('base_use', {base: res.id_string});
    toast.success(t('c_PXEditor.addedToCanvas', {name: data.name || t('common.untitled')}));
  } catch (e) {
    toast.error(t('c_StampPicker.couldNotLoadArt'));
  } finally {
    loadingArtInsert.value = false;
  }
}

const TILESET_BOARDS_MAX = 60;

function stampTileset(ed: any, tsId: string, tid: number | string | null) {
  ed.meta = {...(ed.meta || {}), tileset: {id: tsId, ...(tid != null ? {tid} : {})}};
  return ed;
}

async function collectTilesetEds(tsId: string): Promise<any[]> {
  if (tsId.startsWith('local:')) {
    const ts = useLocalTilesets().get(tsId);
    return (ts?.tiles || []).slice(0, TILESET_BOARDS_MAX)
        .map(t => stampTileset(JSON.parse(JSON.stringify(t.ed)), tsId, t.tid));
  }
  try {
    const t = await useNativeFetch<any>(`/coloring/tilesets/${tsId}/`);
    const slugs = ([...new Set(Object.values(t?.meta?.registry || {}))] as string[]).slice(0, TILESET_BOARDS_MAX);
    const settled = await Promise.all(slugs.map(async (slug) => {
      try {
        const res = await useNativeFetch<any>(`/coloring/shared-pages/${slug}/`);
        const mine = auth.logged?.id === res?.user?.id;
        const ed = sharedPage2EditorData(res, mine
            ? {id: res.id, id_string: res.id_string, template: null}
            : {id: generateUUID(), id_string: '', template: res.id});
        return stampTileset(ed, tsId, res.id);
      } catch {
        return null;
      }
    }));
    return settled.filter(Boolean);
  } catch {
    return [];
  }
}

async function loadTilesetBoards(tsId: string) {
  const eds = await collectTilesetEds(tsId);
  if (!eds.length) { await store.load(undefined); return; }
  const cols = Math.ceil(Math.sqrt(eds.length));
  const cellW = Math.max(...eds.map(e => e.width || 16));
  const cellH = Math.max(...eds.map(e => e.height || 16));
  const padX = Math.max(2, Math.round(cellW * 0.25));
  const padY = Math.max(2, Math.round(cellH * 0.25));
  const boards = eds.map((data, i) => ({
    x: (i % cols) * (cellW + padX),
    y: Math.floor(i / cols) * (cellH + padY),
    data,
  }));
  try {
    const ws = JSON.parse(localStorage.getItem('workspaces') || '{}');
    ws[String(eds[0].id)] = eds[0];
    localStorage.setItem('workspaces', JSON.stringify(ws));
    localStorage.setItem('workspace_current', String(eds[0].id));
  } catch {  }
  await saveWorkspaceFull({boards, activeIndex: 0});
  await store.load(undefined);
}

const localBoards = ref<Array<{id: string; name: string; status?: string; updated?: string; previewImgs: string[]}>>([]);

function boardThumb(ed: any): string {
  try {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, ed.width || 16);
    cv.height = Math.max(1, ed.height || 16);
    drawThumbnail(cv, ed, 1);
    return cv.toDataURL('image/png');
  } catch { return ''; }
}

function buildLocalBoards() {
  let ws: Record<string, any> = {};
  try { ws = JSON.parse(localStorage.getItem('workspaces') || '{}'); } catch { ws = {}; }
  localBoards.value = Object.values(ws)
      .filter((ed: any) => ed && Array.isArray(ed.layers))
      .sort((a: any, b: any) => String(b.updated || '').localeCompare(String(a.updated || '')))
      .map((ed: any) => {
        const t = boardThumb(ed);
        return {
          id: String(ed.id), name: ed.name || 'Untitled',
          status: ed.is_public ? 'public' : 'draft', updated: ed.updated,
          previewImgs: t ? [t] : [],
        };
      });
}

const browseBoards = computed(() =>
    auth.isLogged
        ? pickerArts.value.map(a => ({id: a.id, name: a.name, status: a.status, updated: a.updated, previewImgs: [a.thumb]}))
        : localBoards.value,
);

function onPickBoard(id: string) {
  if (auth.isLogged) {
    const a = pickerArts.value.find(x => x.id === id);
    if (a) loadArtIntoBoard(a);
    return;
  }
  let ws: Record<string, any> = {};
  try { ws = JSON.parse(localStorage.getItem('workspaces') || '{}'); } catch {  }
  const ed = ws[id];
  if (!ed) { toast.error(t('c_PXEditor.couldNotOpenBoard')); return; }
  store.addBoardWithData(JSON.parse(JSON.stringify(ed)));
  fitAllBoards();
  showArtPicker.value = false;
  toast.success(t('c_PXEditor.addedToCanvas', {name: ed.name || t('common.untitled')}));
}

function onNewBlankBoard() {
  onAddBoard(16);
  showArtPicker.value = false;
}

function applyBgNone() {
  store.setBg({type: 'none', color: '', artId: '', artUrl: ''});
  bgTab.value = 'none';
}

function applyBgTransparent() {
  store.setBg({type: 'transparent', color: '', artId: '', artUrl: ''});
  bgTab.value = 'transparent';
}

function applyBgSolid() {
  store.setBg({type: 'solid', color: bgSolidColor.value.toUpperCase()});
  bgTab.value = 'solid';
}

function applyBgArt(art: {id: string; thumb: string}) {
  store.setBg({type: 'art', artId: art.id, artUrl: art.thumb});
  bgTab.value = 'art';
}

const SIZE_PRESETS = [8, 16, 24, 32, 48, 64];
const COLOR_PRESETS: Record<number, string[]> = {
  2: ['#000000', '#FFFFFF'],
  4: ['#000000', '#FFFFFF', '#FF004D', '#00E436'],
  8: ['#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF'],
  16: ['#000000', '#1D2B53', '#7E2553', '#008751', '#AB5236', '#5F574F', '#C2C3C7', '#FFF1E8', '#FF004D', '#FFA300', '#FFEC27', '#00E436', '#29ADFF', '#83769C', '#FF77A8', '#FFCCAA'],
  32: ['#000000', '#222034', '#45283C', '#663931', '#8F563B', '#DF7126', '#D9A066', '#EEC39A', '#FBF236', '#99E550', '#6ABE30', '#37946E', '#4B692F', '#524B24', '#323C39', '#3F3F74', '#306082', '#5B6EE1', '#639BFF', '#5FCDE4', '#CBDBFC', '#FFFFFF', '#9BADB7', '#847E87', '#696A6A', '#595652', '#76428A', '#AC3232', '#D95763', '#D77BBA', '#8F974A', '#8A6F30']
};
const COLOR_COUNTS = Object.keys(COLOR_PRESETS).map(Number);

const showOnboarding = ref(false);
const onbSize = ref(16);
const onbColorCount = ref(16);
const onbRefImage = ref<HTMLImageElement | null>(null);

function pickOnbReference() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => { onbRefImage.value = img; };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

function finishOnboarding() {
  editorData.value.width = onbSize.value;
  editorData.value.height = onbSize.value;
  editorData.value.colors = [...COLOR_PRESETS[onbColorCount.value]!];
  if (onbRefImage.value) {
    referenceImage.value = onbRefImage.value;
    referenceVisible.value = true;
  }
  showOnboarding.value = false;
  store.saveState();
  setupCanvas();
}

function openOnboarding() {
  onbSize.value = editorData.value.width;
  const currentCount = editorData.value.colors?.length || 8;
  const closest = COLOR_COUNTS.reduce((a, b) =>
      Math.abs(b - currentCount) < Math.abs(a - currentCount) ? b : a
  );
  onbColorCount.value = closest;
  onbRefImage.value = referenceImage.value;
  showOnboarding.value = true;
}

const editorData = computed(() => store.editorData)

const paletteRef = ref<{ addColor: () => void; toggleModify: () => void; removeColor: () => void } | null>(null)
const paletteModify = ref(false)
const paletteMerge = ref(false)
const showPalettePicker = ref(false)
const showStripImport = ref(false)

let drawRafId: number | null = null;
function scheduleDraw() {
  if (drawRafId !== null) return;
  if (typeof requestAnimationFrame === 'undefined') return;
  drawRafId = requestAnimationFrame(() => {
    drawRafId = null;
    drawEditor();
  });
}

let miniMapRafId: number | null = null;
function scheduleMiniMap() {
  if (miniMapRafId !== null) return;
  if (typeof requestAnimationFrame === 'undefined') return;
  miniMapRafId = requestAnimationFrame(() => {
    miniMapRafId = null;
    drawMiniMap();
  });
}

function cancelScheduledDraw() {
  if (drawRafId !== null) {
    cancelAnimationFrame(drawRafId);
    drawRafId = null;
  }
}

watch(
    () => [store.bgConfig.type, store.bgConfig.artUrl] as const,
    ([type, url]) => {
      if (typeof window === 'undefined') return;
      if (type !== 'art' || !url) {
        bgImage.value = null;
        bgImageUrlCache = '';
        scheduleDraw();
        scheduleMiniMap();
        return;
      }
      if (url === bgImageUrlCache && bgImage.value) {
        scheduleDraw();
        scheduleMiniMap();
        return;
      }
      bgImageUrlCache = url;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (bgImageUrlCache === url) {
          bgImage.value = img;
          scheduleDraw();
          scheduleMiniMap();
        }
      };
      img.src = url;
    },
    {immediate: true}
);

watch(() => [store.bgConfig.type, store.bgConfig.color], () => {
  if (typeof window === 'undefined') return;
  scheduleDraw();
  scheduleMiniMap();
});

let artCanvas: HTMLCanvasElement | null = null;
let artCtx: CanvasRenderingContext2D | null = null;
let artImg: ImageData | null = null;
let artTurn = -1;
// The cells the last redraw touched, when it wasn't the whole art.
let artPatch: {from: number; keys: Set<string>} | null = null;
let artW = -1;
let artH = -1;

function topColorIndexAt(ed: any, cx: number, cy: number): number {
  const layers = ed.layers;
  for (let i = layers.length - 1; i >= 0; i--) {
    const L = layers[i];
    if (L.hidden) continue;
    const v = L.pixels[`${cx - L.x}_${cy - L.y}`];
    if (v !== undefined && v !== -1) return v;
  }
  return -1;
}

function ensureArtBuffer(): HTMLCanvasElement | null {
  const ed = toRaw(editorData.value);
  const w = ed.width;
  const h = ed.height;
  let sizeChanged = false;
  if (!artCanvas) {
    artCanvas = document.createElement('canvas');
    artCtx = artCanvas.getContext('2d');
  }
  if (!artCtx) return null;
  if (artW !== w || artH !== h || !artImg) {
    artCanvas.width = w;
    artCanvas.height = h;
    artW = w;
    artH = h;
    artImg = artCtx.createImageData(w, h);
    sizeChanged = true;
  }
  if (artTurn === store.drawTurn && !sizeChanged) return artCanvas;

  const {full, keys} = store.consumeRenderDirty();
  const data = artImg.data;
  const rgb = ed.colors.map(c => hexToRgb(c));

  if (full || sizeChanged) {
    data.fill(0);
    paintLayers(data, ed.layers, w, h, ed.colors);
    artPatch = null;
  } else {
    artPatch = {from: artTurn, keys};
    for (const k of keys) {
      const sep = k.indexOf('_');
      const x = +k.slice(0, sep);
      const y = +k.slice(sep + 1);
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const ci = topColorIndexAt(ed, x, y);
      const c = ci >= 0 ? rgb[ci] : null;
      const off = (y * w + x) * 4;
      if (c) {
        data[off] = c[0];
        data[off + 1] = c[1];
        data[off + 2] = c[2];
        data[off + 3] = 255;
      } else {
        data[off] = 0;
        data[off + 1] = 0;
        data[off + 2] = 0;
        data[off + 3] = 0;
      }
    }
  }
  artCtx.putImageData(artImg, 0, 0);
  artTurn = store.drawTurn;
  return artCanvas;
}

function getArtCanvas(): HTMLCanvasElement | null {
  return ensureArtBuffer();
}

let bgCanvas: HTMLCanvasElement | null = null;
let bgCtx: CanvasRenderingContext2D | null = null;
let bgCacheKey = '';
let sharedBgCanvas: HTMLCanvasElement | null = null;

let isoPathCache: Path2D | null = null;
let isoCacheKey = '';

const ISO_MIN_CELL_PX = 6;

function getIsoPath(): Path2D | null {
  const iso = editorData.value.meta?.iso;
  if (!iso || iso.mode !== 'iso') return null;
  if (iso.cell.width * zoom.value < ISO_MIN_CELL_PX) return null;
  const w = editorData.value.width;
  const h = editorData.value.height;
  const key = `${iso.cell.width}_${iso.cell.height}_${zoom.value}_${w}_${h}`;
  if (isoCacheKey === key && isoPathCache) return isoPathCache;
  const path = new Path2D();
  buildIsoPath(path, zoom.value, w, h, iso.cell.width, iso.cell.height);
  isoPathCache = path;
  isoCacheKey = key;
  return path;
}

const activeBoard = computed(() => store.boards.find(b => b.id === store.activeBoardId) || null)

const artOffset = computed(() => {
  const b = activeBoard.value
  const bx = b ? b.x : 0
  const by = b ? b.y : 0
  // Whole screen px, as the pixels are drawn (drawPixels rounds): the hit
  // test and the brush preview read the same origin, so the pixel under
  // the pointer is the one that gets painted, at any zoom or pan.
  return {x: Math.round(cam.value.x + bx * zoom.value), y: Math.round(cam.value.y + by * zoom.value)}
})

function boardScreen(bx: number, by: number) {
  return {x: Math.round(cam.value.x + bx * zoom.value), y: Math.round(cam.value.y + by * zoom.value)}
}

// K3 board windows: the title bar's buttons, right to left -- delete, then
// hide (from the workspace). No options dots: those two were all its menu
// held (right-click still opens it). Screen-space rects.
const K3_BTN = 20; // window keys on a band
function k3BoardBtns(b: any): { del: Rect4; close: Rect4 } | null {
  const bw = k3WinW(b);
  if (!bw) return null;
  const {x: sx, y: sy} = boardScreen(b.x, b.y);
  // The band sits 4 above the pixels (k3 frame: 2 ink + 4 cream, band 24).
  const by = Math.round(sy) - 4 - K3_BAR_H, right = k3WinLeft(b, Math.round(sx), bw) + Math.round(bw) - 2;
  const del = {x: right - K3_BTN, y: by + 2, w: K3_BTN, h: K3_BTN};
  const close = {x: del.x - 4 - K3_BTN, y: by + 2, w: K3_BTN, h: K3_BTN};
  return {del, close};
}
type Rect4 = { x: number; y: number; w: number; h: number };

function boardBtnAt(e: MouseEvent | TouchEvent): { b: any; kind: 'del' | 'close' } | null {
  if (!props.k3) return null;
  const {x: clientX, y: clientY} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  const px = clientX - rect.left, py = clientY - rect.top;
  const pad = coarsePointer.value ? 6 : 1;
  const inside = (r: Rect4) => px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
  for (let i = store.boards.length - 1; i >= 0; i--) {
    const b = store.boards[i]!;
    const r = k3BoardBtns(b);
    if (!r) continue;
    if (inside(r.del)) return {b, kind: 'del'};
    if (inside(r.close)) return {b, kind: 'close'};
  }
  return null;
}

function boardDotRect(b: any): { x: number; y: number; w: number; h: number } | null {
  if (props.k3) return null;
  const bw = b.data.width * zoom.value;
  if (bw < 44) return null;
  const {x: sx, y: sy} = boardScreen(b.x, b.y);
  return {x: sx + bw - DOT_W, y: sy - DOT_H - 2, w: DOT_W, h: DOT_H};
}

function boardDotHitRect(b: any): { x: number; y: number; w: number; h: number } | null {
  const r = boardDotRect(b);
  if (!r || !coarsePointer.value) return r;
  const padX = 16, padY = 20;
  return {x: r.x - padX, y: r.y - padY, w: r.w + padX, h: r.h + padY};
}

function boardDotAt(e: MouseEvent | TouchEvent): any {
  // K3 boards are windows: their bar (and its buttons) is always there.
  if (!showBoardChrome.value && !props.k3) return null;
  const {x: clientX, y: clientY} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  const px = clientX - rect.left, py = clientY - rect.top;
  for (let i = store.boards.length - 1; i >= 0; i--) {
    const b = store.boards[i]!;
    const r = boardDotHitRect(b);
    if (r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return b;
  }
  return null;
}

function openBoardMenu(id: string, clientX: number, clientY: number) {
  const x = typeof window !== 'undefined' ? Math.min(clientX, window.innerWidth - 190) : clientX;
  const y = typeof window !== 'undefined' ? Math.min(clientY, window.innerHeight - 90) : clientY;
  boardMenu.value = {id, x, y};
}

function closeBoardMenu() { boardMenu.value = null; }

function onContextMenu(e: MouseEvent) {
  if (!canvas.value) return;
  if (rightPaints(e)) { e.preventDefault(); return; }
  // Ctrl + click on a Mac also fires contextmenu: that click picks a board.
  if (e.ctrlKey && e.button === 0) { e.preventDefault(); return; }
  const b = boardAt(e) || boardChromeAt(e);
  if (!b) return;
  e.preventDefault();
  openBoardMenu(b.id, e.clientX, e.clientY);
}

function hideBoard(id: string) {
  closeBoardMenu();
  if (store.boards.length <= 1) {
    toast.info(t('c_PXEditor.cantHideOnlyBoard'));
    return;
  }
  const b = store.boards.find(x => x.id === id);
  store.removeBoard(id);
  toast.success(t('c_PXEditor.hidBoard', {name: b?.data?.name || t('common.untitled')}));
}

// Delete a board's art for good: make it the active board, then the usual
// delete confirm (destroyCurrent), which takes the board off the workspace.
function askDeleteBoard(id: string) {
  closeBoardMenu();
  if (id !== store.activeBoardId) store.setActiveBoard(id);
  showDeleteConfirm.value = true;
}

// Several boards picked with Ctrl / Cmd + click, to hide or delete at once.
// A plain click on a board goes back to the single active board.
const pickedBoards = ref<string[]>([]);
const deleteIds = ref<string[]>([]);

function toggleBoardPick(id: string) {
  const cur = pickedBoards.value.length ? [...pickedBoards.value] : [store.activeBoardId];
  const i = cur.indexOf(id);
  if (i >= 0) cur.splice(i, 1);
  else cur.push(id);
  pickedBoards.value = cur.length > 1 ? cur : [];
  if (i < 0 && id !== store.activeBoardId) store.setActiveBoard(id);
  scheduleDraw();
}

function clearBoardPick() {
  if (!pickedBoards.value.length) return;
  pickedBoards.value = [];
  scheduleDraw();
}

// Hide every picked board, but always leave one on the workspace.
function hidePickedBoards() {
  const ids = pickedBoards.value.filter(id => store.boards.some(b => b.id === id));
  let hidden = 0;
  for (const id of ids) {
    if (store.boards.length <= 1) break;
    store.removeBoard(id);
    hidden++;
  }
  pickedBoards.value = [];
  scheduleDraw();
  if (hidden) toast.success(t('c_PXEditor.hidNBoards', {count: hidden}, hidden));
}

function askDeletePickedBoards() {
  deleteIds.value = [...pickedBoards.value];
  showDeleteConfirm.value = true;
}

// One delete confirm for one board or for all the picked ones.
async function confirmDelete() {
  const ids = deleteIds.value;
  if (!ids.length) return destroyCurrent();
  let done = 0;
  for (const id of ids) {
    if (!store.boards.some(b => b.id === id)) continue;
    if (id !== store.activeBoardId) store.setActiveBoard(id);
    const before = store.boards.length;
    await destroyCurrent(true);
    if (store.boards.length < before || before === 1) done++;
  }
  deleteIds.value = [];
  pickedBoards.value = [];
  showDeleteConfirm.value = false;
  scheduleDraw();
  if (done) toast.success(t('c_PXEditor.deletedNBoards', {count: done}, done));
}

const isResizingBoard = ref(false);
const resizeMode = ref<'' | 'e' | 's' | 'se'>('');
const HANDLE_HIT = 11;

function activeBoardRect(): { sx: number; sy: number; bw: number; bh: number } | null {
  const b = activeBoard.value;
  if (!b) return null;
  const z = zoom.value;
  const {x: sx, y: sy} = boardScreen(b.x, b.y);
  return {sx, sy, bw: b.data.width * z, bh: b.data.height * z};
}

/** The board whose K3 corner grip is under the pointer. Every board wears
 *  one, so it works on every board, selected or not. */
function k3GripAt(e: MouseEvent | TouchEvent): any {
  if (!props.k3) return null;
  const {x: clientX, y: clientY} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  const px = clientX - rect.left, py = clientY - rect.top;
  for (let i = store.boards.length - 1; i >= 0; i--) {
    const b = store.boards[i]!;
    const bw = b.data.width * zoom.value, bh = b.data.height * zoom.value;
    if (bw < K3_BAR_MIN_W || bh < 36) continue;
    const {x: sx, y: sy} = boardScreen(b.x, b.y);
    if (px < sx + bw - 16 || px > sx + bw + 4 || py < sy + bh - 2 || py > sy + bh + 14) continue;
    const over = boardAt(e);
    if (!over || over.id === b.id) return b;
  }
  return null;
}

function handleAt(e: MouseEvent | TouchEvent): '' | 'e' | 's' | 'se' {
  if (k3GripAt(e)) return 'se';
  if (store.nothingSelected) return '';
  const r = activeBoardRect();
  if (!r || r.bw < 36 || r.bh < 36) return '';
  const {x: clientX, y: clientY} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  const px = clientX - rect.left, py = clientY - rect.top;
  const near = (hx: number, hy: number) => Math.abs(px - hx) <= HANDLE_HIT && Math.abs(py - hy) <= HANDLE_HIT;
  if (near(r.sx + r.bw, r.sy + r.bh)) return 'se';
  if (near(r.sx + r.bw, r.sy + r.bh / 2)) return 'e';
  if (near(r.sx + r.bw / 2, r.sy + r.bh)) return 's';
  return '';
}

/* Handles on the selection, with the select tool: eight to stretch it, a
   round one to turn it. They sit just outside its outline so that a small
   selection can still be dragged, and never leave the board, whose own grip
   and title band stay free. */
type SelHandle = { id: string; x: number; y: number };
const coarseSel = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const SEL_OUT = coarseSel ? 9 : 5, SEL_HIT = coarseSel ? 16 : 8, SEL_TURN = coarseSel ? 34 : 24;
const SEL_CURSORS: Record<string, string> = {
  nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', turn: 'grab',
};

function selHandles(): SelHandle[] {
  const {active, minX, minY, maxX, maxY} = store.selectionState.bounds;
  if (!active || store.selectionState.selecting || store.currentTool !== 'select' || store.nothingSelected) return [];
  const z = zoom.value, {x: ox, y: oy} = artOffset.value;
  const right = ox + editorData.value.width * z, bottom = oy + editorData.value.height * z;
  const keepX = (x: number) => Math.max(ox + 6, Math.min(right - 6, x));
  const keepY = (y: number) => Math.max(oy + 6, Math.min(bottom - 6, y));
  const l = keepX(ox + minX * z - SEL_OUT), r = keepX(ox + (maxX + 1) * z + SEL_OUT);
  const t = keepY(oy + minY * z - SEL_OUT), b = keepY(oy + (maxY + 1) * z + SEL_OUT);
  const mx = (l + r) / 2, my = (t + b) / 2;
  const out: SelHandle[] = [{id: 'nw', x: l, y: t}, {id: 'ne', x: r, y: t}, {id: 'sw', x: l, y: b}, {id: 'se', x: r, y: b}];
  if (r - l >= SEL_HIT * 5) out.push({id: 'n', x: mx, y: t}, {id: 's', x: mx, y: b});
  if (b - t >= SEL_HIT * 5) out.push({id: 'w', x: l, y: my}, {id: 'e', x: r, y: my});
  out.push({id: 'turn', x: mx, y: t - SEL_TURN >= oy + 6 ? t - SEL_TURN : b + SEL_TURN <= bottom - 6 ? b + SEL_TURN : t + SEL_TURN});
  return out;
}

function selHandleAt(e: MouseEvent | TouchEvent): SelHandle | null {
  const all = selHandles();
  if (!all.length || (e as MouseEvent).altKey || boardAt(e)?.id !== store.activeBoardId || k3GripAt(e)) return null;
  const {x, y} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  let best: SelHandle | null = null, near = SEL_HIT;
  for (const h of all) {
    const d = Math.max(Math.abs(x - rect.left - h.x), Math.abs(y - rect.top - h.y));
    if (d <= near) { near = d; best = h; }
  }
  return best;
}

let selGrab = {id: '', x: 0, y: 0, cx: 0, cy: 0, box: {x: 0, y: 0, w: 1, h: 1}, done: ''};
let selLabel = '';

function startTransform(h: SelHandle, e: MouseEvent | TouchEvent) {
  const {minX, minY, maxX, maxY} = store.selectionState.bounds;
  const p = worldPos(e), b = activeBoard.value!;
  const box = {x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1};
  selGrab = {id: h.id, x: p.x, y: p.y, cx: b.x + box.x + box.w / 2, cy: b.y + box.y + box.h / 2, box, done: ''};
  selLabel = '';
  chromeCursor.value = SEL_CURSORS[h.id]!;
  store.liftSelection();
  isTransforming.value = true;
  isStarted.value = true;
}

/** Shift keeps the proportions at a corner, and turns by steps of 15°. */
function doTransform(e: MouseEvent | TouchEvent) {
  const p = worldPos(e), {id, box} = selGrab, shift = !!e.shiftKey;
  let step: string;
  if (id === 'turn') {
    const angle = (x: number, y: number) => Math.atan2(y - selGrab.cy, x - selGrab.cx) * 180 / Math.PI;
    let deg = Math.round(angle(p.x, p.y) - angle(selGrab.x, selGrab.y));
    if (shift) deg = Math.round(deg / 15) * 15;
    deg = ((deg + 540) % 360) - 180;
    step = `${deg}°`;
    if (step === (selGrab.done || '0°')) return;
    store.spinLifted(deg);
    needSave.value = deg !== 0;
  } else {
    const dx = Math.round(p.x - selGrab.x), dy = Math.round(p.y - selGrab.y);
    const cap = (v: number, room: number, was: number) => Math.max(1, Math.min(Math.max(room * 2, was), v));
    let w = cap(box.w + (id.includes('e') ? dx : id.includes('w') ? -dx : 0), editorData.value.width, box.w);
    let h = cap(box.h + (id.includes('s') ? dy : id.includes('n') ? -dy : 0), editorData.value.height, box.h);
    if (shift && id.length === 2) {
      const f = Math.min(Math.max(w / box.w, h / box.h), Math.max(editorData.value.width * 2, box.w) / box.w, Math.max(editorData.value.height * 2, box.h) / box.h);
      w = Math.max(1, Math.round(box.w * f));
      h = Math.max(1, Math.round(box.h * f));
    }
    step = `${w}×${h}`;
    if (step === (selGrab.done || `${box.w}×${box.h}`)) return;
    store.stretchLifted({x: id.includes('w') ? box.x + box.w - w : box.x, y: id.includes('n') ? box.y + box.h - h : box.y, w, h});
    needSave.value = w !== box.w || h !== box.h;
  }
  selGrab.done = selLabel = step;
}

/** Esc, or a second finger: the selection goes back to what it was. */
function cancelTransform() {
  if (!isTransforming.value) return;
  isTransforming.value = false;
  store.dropLifted(true);
  needSave.value = false;
  isStarted.value = false;
  endOutsideDrag();
  scheduleDraw();
}

function drawSelHandles() {
  if (!ctx || !store.selectionState.bounds.active) return;
  ctx.save();
  if (isTransforming.value) {
    if (selLabel) {
      const {minX, minY} = store.selectionState.bounds;
      const x = Math.max(4, artOffset.value.x + minX * zoom.value), y = Math.max(20, artOffset.value.y + minY * zoom.value - 8);
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(x, y - 13, ctx.measureText(selLabel).width + 10, 18);
      ctx.fillStyle = '#fff';
      ctx.fillText(selLabel, x + 5, y);
    }
    ctx.restore();
    return;
  }
  const all = selHandles(), size = coarseSel ? 12 : 8;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'red';
  ctx.lineWidth = 2;
  for (const h of all) {
    ctx.beginPath();
    if (h.id === 'turn') ctx.arc(h.x, h.y, size / 2 + 1, 0, Math.PI * 2);
    else ctx.rect(Math.round(h.x - size / 2), Math.round(h.y - size / 2), size, size);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function doResizeBoard(e: MouseEvent | TouchEvent) {
  const b = activeBoard.value;
  if (!b) return;
  const {x: clientX, y: clientY} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  const worldX = (clientX - rect.left - cam.value.x) / zoom.value;
  const worldY = (clientY - rect.top - cam.value.y) / zoom.value;
  let w = editorData.value.width;
  let h = editorData.value.height;
  if (resizeMode.value === 'e' || resizeMode.value === 'se') w = Math.round(worldX - resizeGrab.x - b.x);
  if (resizeMode.value === 's' || resizeMode.value === 'se') h = Math.round(worldY - resizeGrab.y - b.y);
  w = Math.max(1, Math.min(256, w));
  h = Math.max(1, Math.min(256, h));
  if (w !== editorData.value.width || h !== editorData.value.height) {
    editorData.value.width = w;
    editorData.value.height = h;
    scheduleDraw();
    scheduleMiniMap();
  }
}

let resizeStartSize = {w: 0, h: 0};
// Where the pointer took hold, relative to the board's far corner (world px):
// the K3 grip sits in a strip under the pixels, and without this the board
// jumped by that offset on the first move.
let resizeGrab = {x: 0, y: 0};

function endResizeFromWindow() {
  window.removeEventListener('mousemove', doResizeBoard);
  stopResizeBoard();
}

function stopResizeBoard() {
  const active = isResizingBoard.value;
  isResizingBoard.value = false;
  resizeMode.value = '';
  window.removeEventListener('mousemove', doResizeBoard);
  if (active && (editorData.value.width !== resizeStartSize.w || editorData.value.height !== resizeStartSize.h)) {
    store.resize({width: editorData.value.width, height: editorData.value.height});
  }
}

function boardAt(e: MouseEvent | TouchEvent): any {
  const {x: clientX, y: clientY} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  const wx = (clientX - rect.left - cam.value.x) / zoom.value;
  const wy = (clientY - rect.top - cam.value.y) / zoom.value;
  for (let i = store.boards.length - 1; i >= 0; i--) {
    const b = store.boards[i]!;
    if (wx >= b.x && wx < b.x + b.data.width && wy >= b.y && wy < b.y + b.data.height) return b;
  }
  return null;
}

function boardChromeAt(e: MouseEvent | TouchEvent): any {
  const {x: clientX, y: clientY} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  const px = clientX - rect.left, py = clientY - rect.top;
  for (let i = store.boards.length - 1; i >= 0; i--) {
    const b = store.boards[i]!;
    const {x: sx, y: sy} = boardScreen(b.x, b.y);
    const bh = b.data.height * zoom.value;
    // K3 board windows: band above (34 with the frame), grip strip below.
    const ww = props.k3 ? k3WinW(b) : 0;
    const k3bar = ww > 0;
    const bw = k3bar ? ww : b.data.width * zoom.value;
    const lx = k3bar ? k3WinLeft(b, sx, ww) : sx;
    const top = k3bar ? 6 + K3_BAR_H + 4 : 20, bottom = k3bar ? 14 : 6;
    if (px >= lx - 6 && px <= lx + bw + 6 && py >= sy - top && py <= sy + bh + bottom) return b;
  }
  return null;
}

const isMovingBoard = ref(false);
const moveBoardId = ref('');
const boardMoveStart = ref({mx: 0, my: 0, bx: 0, by: 0});
let boardDidMove = false;
let pickOnUp = ''; // Ctrl + press on a board's band: picked if it wasn't a drag
const BOARD_TAP = 4; // px of travel below which a press on a board is a click
/** Like the panels: a dragged board keeps its whole title band on the stage,
 *  and 64px of it across, or there is nothing left to take it back by. A
 *  board that was already past an edge is only kept from going further. */
function keepBoardOnStage(id: string, x: number, y: number): {x: number, y: number} {
  const b = store.boards.find(bb => bb.id === id);
  if (!props.k3 || !b) return {x, y};
  const z = zoom.value, from = boardMoveStart.value;
  const band = 4 + K3_BAR_H, w = b.data.width * z, keep = Math.min(64, w);
  const hold = (v: number, start: number, lo: number, hi: number, c: number) => {
    const s = c + start * z;
    return (Math.max(Math.min(lo, s), Math.min(c + v * z, Math.max(hi, s))) - c) / z;
  };
  return {
    x: hold(x, from.bx, keep - w, stageW.value - keep, cam.value.x),
    y: hold(y, from.by, band, stageH.value, cam.value.y),
  };
}

const isMarquee = ref(false);
const marqueeStart = ref({x: 0, y: 0});
const marqueeCur = ref({x: 0, y: 0});
const MARQUEE_MIN = 3;

function worldPos(e: MouseEvent | TouchEvent): { x: number, y: number } {
  const {x: clientX, y: clientY} = getClientPos(e);
  const rect = canvas.value!.getBoundingClientRect();
  return {
    x: (clientX - rect.left - cam.value.x) / zoom.value,
    y: (clientY - rect.top - cam.value.y) / zoom.value,
  };
}

function getClientPos(event: MouseEvent | TouchEvent): { x: number, y: number } {
  const clientX = 'touches' in event ? event!.touches[0]!.clientX : event.clientX;
  const clientY = 'touches' in event ? event!.touches[0]!.clientY : event.clientY;
  return {x: clientX, y: clientY};
}

function getPixelPos(event: MouseEvent | TouchEvent): { x: number, y: number } {
  const {x: clientX, y: clientY} = getClientPos(event);
  const rect = canvas.value!.getBoundingClientRect();
  return {
    x: Math.floor((clientX - rect.left - artOffset.value.x) / zoom.value),
    y: Math.floor((clientY - rect.top - artOffset.value.y) / zoom.value),
  };
}

function toggleSelect() {
  if (store.currentTool === 'select' && store.selectionState.bounds.active) {
    store.selectionState.bounds.active = false;
    scheduleDraw();
  } else {
    store.setTool('select')
  }
}

/** The K3 panels in stage px, each grown by `gap`. */
function panelRects(stage: DOMRect, gap: number) {
  return Array.from(deskEl.value?.querySelectorAll<HTMLElement>('.k3-win') ?? [])
      .map(el => el.getBoundingClientRect())
      .filter(r => r.width > 0 && r.height > 0)
      .map(r => ({
        l: r.left - stage.left - gap, t: r.top - stage.top - gap,
        r: r.right - stage.left + gap, b: r.bottom - stage.top + gap,
      }));
}

/** Height of the title band drawn over a board (drawK3BoardChrome), less the fit's margin. */
const K3_BAND = 24;
/** The blank board's setup button and the space under it (.board-setup). */
const SETUP_H = 44;
/** The part of the stage the K3 windows leave free, in stage px: of the
 *  rectangles bounded by the stage and window edges that no window overlaps,
 *  the one that shows `w` x `h` world px the largest. The whole stage when
 *  the windows are off, or when what they leave is under a third of it (in
 *  the Windows app, which has less room: under an eighth). A anchor ad, the art's own title band and the setup button count as taken. */
function freeView(w: number, h: number): {x: number, y: number, w: number, h: number} {
  const all = {x: 0, y: 0, w: stageW.value, h: stageH.value};
  const stage = canvas.value?.getBoundingClientRect();
  if (!props.k3 || !deskEl.value || !stage) return all;
  // The app's fit counts the band itself (fitBox).
  const band = isWindowsApp() ? 0 : K3_BAND;
  all.y = band;
  all.h = Math.max(1, all.h - band - bottomCovered.value - (boardSetup.value ? SETUP_H : 0));
  const wins = panelRects(stage, 8);
  if (!wins.length) return all;
  const edges = (lo: number, hi: number, k: 'l' | 't', k2: 'r' | 'b') => [...new Set([lo, hi,
    ...wins.flatMap(r => [r[k], r[k2]]).filter(v => v > lo && v < hi)])].sort((a, b) => a - b);
  const xs = edges(0, all.w, 'l', 'r');
  const ys = edges(all.y, all.y + all.h, 't', 'b');
  let best = all, bestZ = 0;
  // Of equal ones the app takes the largest, so the art sits in its middle.
  const roomier = (x: number, y: number) => isWindowsApp() && x * y > best.w * best.h;
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    const x0 = xs[i]!, x1 = xs[j]!;
    if ((x1 - x0) / w < bestZ) continue;
    for (let m = 0; m < ys.length; m++) for (let n = m + 1; n < ys.length; n++) {
      const y0 = ys[m]!, y1 = ys[n]!;
      const z = Math.min((x1 - x0) / w, (y1 - y0) / h);
      if (z < bestZ || (z === bestZ && !roomier(x1 - x0, y1 - y0))) continue;
      if (wins.some(r => r.l < x1 && r.r > x0 && r.t < y1 && r.b > y0)) continue;
      bestZ = z;
      best = {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
    }
  }
  return best.w * best.h * (isWindowsApp() ? 8 : 3) < all.w * all.h ? all : best;
}

/** Zoom and pan so the world box sits centred in the free part of the stage. */
function fitBox(bx: number, by: number, w: number, h: number, pad: number) {
  const v = freeView(w, h);
  // The app counts the board's own window: band above, grip strip below.
  const app = props.k3 && isWindowsApp();
  const [top, bottom, side] = app ? [34, 14, 6] : [0, 0, 0];
  if (app) pad = 8;
  let z = Math.min((v.w - pad - 2 * side) / w, (v.h - pad - top - bottom) / h);
  z = z >= 1 ? Math.floor(z) : z;
  z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
  if (!isFinite(z) || z <= 0) z = 1;
  zoom.value = z;
  cam.value = {
    x: Math.round(v.x + (v.w - w * z) / 2 - bx * z),
    y: Math.round(v.y + (v.h - h * z + top - bottom) / 2 - by * z),
  };
  fitted = {...cam.value, z};
}

// The view the last fit left. While the visitor hasn't panned or zoomed away
// from it, the app fits again when its window or a panel changes size.
let fitted: {x: number, y: number, z: number} | null = null;
const isFitted = () => !!fitted && fitted.x === cam.value.x && fitted.y === cam.value.y && fitted.z === zoom.value;
function refit() {
  if (isFitted()) fitAllBoards();
}
/** A smaller window can leave the active board's title band past the edge or
 *  under a panel, with nothing to drag the board by. Pans as little as brings
 *  a good stretch of the band back into the open. */
function keepBandInReach() {
  const b = activeBoard.value;
  const stage = canvas.value?.getBoundingClientRect();
  if (!props.k3 || !b || !stage || isStarted.value || isPanning.value) return;
  const {x: sx, y: sy} = boardScreen(b.x, b.y);
  const ww = k3WinW(b), l = k3WinLeft(b, sx, ww), t = sy - 4 - K3_BAR_H;
  const W = stageW.value, H = stageH.value;
  // Zoomed in past the stage with the band above it: a close-up, left alone.
  if (t < 0 && b.data.height * zoom.value + K3_BAR_H > H) return;
  const grab = ww - 2 * K3_BTN - 8; // the band without its two keys
  const wins = panelRects(stage, 4);
  // The nearest pan that leaves n px of the band free, null when there is none.
  const panFor = (n: number) => {
    let best: {dx: number, dy: number} | null = null;
    const xs = [l, l + grab - n, 4, W - n - 4, ...wins.flatMap(r => [r.l - n, r.r])];
    const ys = [t, 8, H - K3_BAR_H - 8, ...wins.flatMap(r => [r.t - K3_BAR_H, r.b])];
    for (const x of xs) for (const y of ys) {
      if (x < 0 || x + n > W || y < 0 || y + K3_BAR_H > H) continue;
      if (wins.some(r => r.l < x + n && r.r > x && r.t < y + K3_BAR_H && r.b > y)) continue;
      const dx = x < l ? x - l : Math.max(0, x + n - l - grab), dy = y - t;
      if (!best || Math.abs(dx) + Math.abs(dy) < Math.abs(best.dx) + Math.abs(best.dy)) best = {dx, dy};
    }
    return best;
  };
  const now = panFor(Math.min(grab, 120));
  if (now && !now.dx && !now.dy) return;
  const to = panFor(Math.min(grab, 320)) ?? now;
  if (!to) return;
  const fit = isFitted();
  cam.value = {x: cam.value.x + Math.round(to.dx), y: cam.value.y + Math.round(to.dy)};
  if (fit) fitted = {...cam.value, z: zoom.value};
}

function saveCamera() {
  localStorage.setItem('workspace_camera', JSON.stringify({x: cam.value.x, y: cam.value.y, z: zoom.value, ...(isWindowsApp() && isFitted() ? {fit: 1} : {})}));
}

function centerView() {
  const b = activeBoard.value;
  fitBox(b ? b.x : 0, b ? b.y : 0, editorData.value.width, editorData.value.height, 40);
}

function focusActiveBoard() {
  const b = activeBoard.value;
  if (!b) return;
  const w = b.data.width;
  const h = b.data.height;
  const z = zoom.value;
  const v = freeView(w, h);
  cam.value = {
    x: Math.round(v.x + (v.w - w * z) / 2 - b.x * z),
    y: Math.round(v.y + (v.h - h * z) / 2 - b.y * z),
  };
  scheduleDraw();
  scheduleMiniMap();
}

/** Is the active board wholly inside the viewport right now? */
function activeBoardInView(): boolean {
  const b = activeBoard.value;
  if (!b) return true;
  const z = zoom.value;
  const {x: sx, y: sy} = boardScreen(b.x, b.y);
  const bw = b.data.width * z, bh = b.data.height * z;
  return sx >= 0 && sy >= 0 && sx + bw <= stageW.value && sy + bh <= stageH.value;
}

function fitAllBoards() {
  const bs = store.boards;
  if (bs.length <= 1) { centerView(); scheduleDraw(); scheduleMiniMap(); return; }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of bs) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.data.width);
    maxY = Math.max(maxY, b.y + b.data.height);
  }
  fitBox(minX, minY, maxX - minX, maxY - minY, 64);
  scheduleDraw();
  scheduleMiniMap();
}

function onAddBoard(size: number) {
  store.addBoard(size, size);
  track('new_canvas', {width: size, height: size, placement: 'menu'});
  fitAllBoards();
}

const showImportModal = ref(false);
const importPicked = ref<File[]>([]);
const importProcess = ref<'filter' | 'original'>('filter');
const importDest = ref<'boards' | 'frames' | 'replace'>('boards');
const importBusy = ref(false);

function onImportFiles() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.aseprite,.ase,image/*';
  input.multiple = true;
  input.onchange = (e) => {
    const files = Array.from((e.target as HTMLInputElement).files || []);
    if (!files.length) return;
    importPicked.value = files;
    importProcess.value = 'filter';
    importDest.value = files.length === 1 ? 'replace' : 'boards';
    showImportModal.value = true;
  };
  input.click();
}

async function confirmImport() {
  if (importBusy.value) return;
  importBusy.value = true;
  try {
    const dest = importDest.value;
    const picked = importPicked.value;
    const before = new Set(store.boards.map(b => b.id));
    let res: {added: number; skipped: number};
    try {
      res = await store.importFiles(importPicked.value, {process: importProcess.value, dest});
    } catch (e) {
      console.error(e);
      track('import_failed', {dest, files: importPicked.value.length, reason: failReason(e)});
      toast.error(t('c_PXEditor.nothingImported'));
      return;
    }
    showImportModal.value = false;
    importPicked.value = [];
    if (res.added) {
      for (const b of store.boards) if (!before.has(b.id)) importedBoards.add(b.id);
      if (dest !== 'boards') importedBoards.add(store.activeBoardId);
      if (dest === 'boards' && store.boards.length > 1) fitAllBoards();
      const imported = dest === 'frames'
          ? t('c_PXEditor.importedNFrames', {count: res.added}, res.added)
          : t('c_PXEditor.importedNFiles', {count: res.added}, res.added);
      toast.success(res.skipped && dest !== 'frames'
          ? t('c_PXEditor.importedWithSkipped', {imported, count: res.skipped})
          : imported);
    } else {
      // The file type, so the next report says which formats still fail.
      const first = picked[0];
      const ext = (first?.name.match(/\.([a-z0-9]{1,6})$/i)?.[1] || first?.type || 'none').toLowerCase();
      track('import_failed', {dest, files: res.skipped, reason: res.skipped ? 'unreadable' : 'empty', ext});
      toast.error(res.skipped === 1 && first
          ? t('c_PXEditor.cantReadFile', {name: first.name})
          : res.skipped ? t('c_PXEditor.nothingImportedSkipped', {count: res.skipped}, res.skipped) : t('c_PXEditor.nothingImported'));
    }
  } finally {
    importBusy.value = false;
  }
}

function updateCanvasSize() {
  const el = canvas.value;
  if (!el) return;
  const box = el.parentElement;
  const w = box?.clientWidth || EDITOR_SIZE.value;
  const h = box?.clientHeight || w;
  dpr = Math.max(1, Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
  stageW.value = w;
  stageH.value = h;
  el.width = Math.round(w * dpr);
  el.height = Math.round(h * dpr);
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function setZoomAnchored(newZoom: number, ax: number, ay: number) {
  const nz = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, newZoom));
  const f = nz / zoom.value;
  cam.value = {
    x: ax - (ax - cam.value.x) * f,
    y: ay - (ay - cam.value.y) * f,
  };
  zoom.value = nz;
  scheduleMiniMap();
  scheduleDraw();
}

function zoomBy(factor: number) {
  let nz = zoom.value * factor;
  nz = nz >= 1 ? Math.max(1, Math.round(nz)) : nz;
  setZoomAnchored(nz, stageW.value / 2, stageH.value / 2);
}

function zoomIn() { zoomBy(1.5); }
function zoomOut() { zoomBy(1 / 1.5); }
function zoomTo100() { setZoomAnchored(1, stageW.value / 2, stageH.value / 2); }

const isMacUA = ref(false);
const modK = computed(() => isMacUA.value ? '⌘' : 'Ctrl+');
const shiftK = computed(() => isMacUA.value ? '⇧' : 'Shift+');

const FS_KEY = 'editor_fullscreen';
const editorRoot = ref<HTMLElement | null>(null);
useNoTranslate();

const deskEl = ref<HTMLElement | null>(null);
// The toolbar renders in place on the server and moves into the head row
// once mounted: Nuxt only serialises teleports aimed at #teleports, so an
// SSR teleport to #k3-head would hydrate against nothing.
const k3Mounted = ref(false);
onMounted(() => { k3Mounted.value = true });
// Phones and tablets draw with the dock under the desk (.k3-mdock) instead of
// the Tools and Colours windows. Same test as the dock's rules in k3-editor.css.
const DOCK_MQ = '(max-width: 767px), (pointer: coarse)'
const docked = () => typeof window !== 'undefined' && window.matchMedia(DOCK_MQ).matches
// What a bottom anchor ad covers of the desk (plugins/ad-anchor.client.ts).
// The ad and the page stay as they are; only the windows keep clear of it.
const adBottom = useAdBottom()
function deskCovered() {
  const r = deskEl.value?.getBoundingClientRect()
  return r && adBottom.value ? Math.max(0, r.bottom - (window.innerHeight - adBottom.value)) : 0
}
// What an ad takes off the bottom of the desk: the dock slides up over it by
// the ad's height (k3-editor.css), without a dock the ad covers it directly.
const bottomCovered = ref(0)
function readCovered() {
  bottomCovered.value = props.k3 && adBottom.value ? (docked() ? adBottom.value : deskCovered()) : 0
}
watch(adBottom, readCovered, {flush: 'post'})
onMounted(readCovered)
// Default K3 layout. Colours sit at the top right with every swatch showing,
// where neither another window nor an anchor ad reaches them. Wide desks
// (>= 840px, the app's tablet break) also open tools top-left and layers /
// preview / tileset under the colours. Animation is a chip under the tools
// until the art has a second frame, then opens along the bottom. Narrow desks
// and touch screens fold the rest to a row of chips along the top.
const k3desk = props.k3 ? provideK3Desk(deskEl, (desk, sizes) => {
    const G = 8
    const CHIP = 48
    const ANIM_APP_W = 640
    const COLOURS_W = 220 // as the windows it is stacked with
    const out: Record<string, {x: number, y: number, folded?: boolean, w?: number}> = {}
    const sz = (id: string) => sizes[id] || {w: 0, h: 0}
    out.tools = {x: G, y: G}
    if (desk.w >= 840 && !docked()) {
      let y = G
      for (const id of ['colours', 'layers', 'stamp', 'preview', 'tileset']) {
        if (!sizes[id]) continue
        out[id] = {x: desk.w - sz(id).w - G, y}
        y += sz(id).h + G
      }
      if (out.colours) out.colours.w = COLOURS_W
      const right = out.colours?.x ?? desk.w
      const anim = sz('animation')
      out.animation = anim.w <= CHIP
          ? {x: G, y: G + sz('tools').h + G}
          // Centred, but short of the column on the right.
          : {x: Math.max(G, Math.min((desk.w - anim.w) / 2, right - G - anim.w)), y: Math.max(G, desk.h - deskCovered() - anim.h - G)}
      out.animation.folded = !store.isAnimated
      // The app: wide enough for its controls on one row, which leaves the
      // art more height, and clear of the tools and the right-hand stack.
      if (isWindowsApp() && store.isAnimated && anim.w > CHIP) {
        const top = desk.h - anim.h - G
        const left = top < G + sz('tools').h + G ? sz('tools').w + 2 * G : G
        const end = right - G
        const w = Math.max(260, Math.min(ANIM_APP_W, end - left))
        out.animation = {x: Math.max(left, Math.min((desk.w - w) / 2, end - w)), y: top, w, folded: false}
      }
    } else {
      out.colours = {x: desk.w - COLOURS_W - G, y: G + CHIP + G, w: COLOURS_W}
      let x = desk.w - G - CHIP
      for (const id of ['animation', 'layers', 'tileset', 'stamp', 'preview']) {
        if (!sizes[id]) continue
        out[id] = {x, y: G, folded: true}
        x -= CHIP + G
      }
    }
    return out
  }, (id, el) => {
    // Resize stops: one cell of whatever the window lays out.
    const gapOf = (sel: string) => parseFloat(getComputedStyle(el.querySelector(sel) || el).rowGap) || 0
    const hOf = (sel: string, fb: number) => (el.querySelector(sel) as HTMLElement | null)?.offsetHeight || fb
    const wOf = (sel: string, fb: number) => (el.querySelector(sel) as HTMLElement | null)?.offsetWidth || fb
    switch (id) {
      case 'tools': {
        // Steps of one tool cell; never narrower than two columns.
        const gap = gapOf('.tools-rail')
        const c = wOf('.tools-rail .square', 32) + gap
        const grid = el.querySelector('.tools-rail') as HTMLElement | null
        const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 2
        return {x: c, y: hOf('.tools-rail .square', 32) + gap, minW: el.offsetWidth - (cols - 2) * c}
      }
      case 'colours': {
        // One swatch per step; the swatches wrap, so the height follows.
        const c = wOf('.palette .item', 28) + 2
        return {x: c, y: c, autoH: true, minW: 2 * c + 24}
      }
      case 'layers': return {x: 24, y: hOf('.layers li', 32) + 2}
      case 'animation': return {x: wOf('.tl-cel', 24) + 2, y: hOf('.tl-lrow', 34)}
      case 'preview': return {x: 16, y: 16, square: true}
      default: return {x: 16, y: 16}
    }
  }) : null

// The timeline opens with the second frame and lands along the bottom, clear
// of an anchor ad. Windows the visitor has moved stay where they are.
if (k3desk) {
  watch(() => [store.isAnimated, adBottom.value, k3desk.places.animation?.folded], () => k3desk.reflow(), {flush: 'post'})
  // Opening over the art, it makes room for itself: the art is fitted above it
  // once. Not on a view brought back from the last visit.
  watch(() => k3desk.places.animation?.folded, (folded, was) => {
    if (was !== true || folded !== false || docked() || (camRestored && !store.canUndo)) return
    setTimeout(() => {
      const tl = deskEl.value?.querySelector('.timeline')?.getBoundingClientRect()
      const stage = canvas.value?.getBoundingClientRect()
      const b = activeBoard.value
      if (!tl || !stage || !b) return
      const {x, y} = boardScreen(b.x, b.y)
      const l = stage.left + x, t = stage.top + y
      if (l < tl.right && l + b.data.width * zoom.value > tl.left
          && t < tl.bottom && t + b.data.height * zoom.value > tl.top) fitAllBoards()
    }, 60)
  })
  // The ad usually lands a moment after the editor. Nothing drawn yet: fit
  // again above it. Once there is a stroke the canvas never moves by itself.
  watch(adBottom, () => {
    if (!camRestored && !store.canUndo && !isDrawing.value) nextTick(fitAllBoards)
  }, {flush: 'post'})
}

// The first fit can run before the windows land on the desk, centring the
// art under them. Fit once more when they have, unless the visitor's own
// view was brought back.
let camRestored = false
if (k3desk) {
  const stop = watch(() => {
    const ps = Object.values(k3desk.places)
    return ps.length > 0 && ps.every(p => p.placed)
  }, placed => {
    if (!placed) return
    stop()
    if (!camRestored) nextTick(fitAllBoards)
  })
}

// K3: the preview window opens, folds and resizes on the desk, so its canvas
// is re-fitted whenever the stage changes size (sizeMiniMap ran only on
// setup and window resizes, leaving a 0x0 preview after a chip opened).
let previewStageRo: ResizeObserver | null = null
onMounted(() => {
  if (!props.k3 || typeof ResizeObserver === 'undefined') return
  const stage = miniMap.value?.parentElement
  if (!stage) return
  previewStageRo = new ResizeObserver(() => { sizeMiniMap(); scheduleMiniMap() })
  previewStageRo.observe(stage)
})
onBeforeUnmount(() => previewStageRo?.disconnect())

// The folded Preview chip shows a live thumbnail of the art.
const previewChip = ref<HTMLCanvasElement | null>(null)
function drawPreviewChip() {
  const c = previewChip.value
  const art = getArtCanvas()
  if (!c || !art) return
  const g = c.getContext('2d')
  if (!g) return
  const w = editorData.value.width, h = editorData.value.height
  const s = Math.min(c.width / w, c.height / h)
  g.clearRect(0, 0, c.width, c.height)
  g.imageSmoothingEnabled = false
  g.drawImage(art, 0, 0, w, h, (c.width - w * s) / 2, (c.height - h * s) / 2, w * s, h * s)
}

// The chip of a folded Tools window shows the tool in hand.
const TOOL_ICONS: Record<string, string> = {
  brush: 'pencil', 'iso-line': 'rhombus', bucket: 'bucket', stamp: 'stamp', shape: 'crop-square', shade: 'contrast',
  move: 'move', select: 'select', eraser: 'eraser', picker: 'eyedropper',
}
const toolChipIcon = computed(() => `icon-${TOOL_ICONS[store.currentTool] || 'square'}`)
const chipColor = computed(() => editorData.value?.colors?.[store.currentColorIndex] || 'transparent')
const fsMode = ref<'off' | 'os' | 'window'>('off');
// The Windows app already is the editor in a window, and it shares this
// setting with Edge, where the site may be open too.
if (typeof window !== 'undefined' && !isWindowsApp()) {
  try { const v = localStorage.getItem(FS_KEY); if (v && v !== 'off') fsMode.value = 'window'; } catch {  }
}
const isFullscreen = computed(() => fsMode.value !== 'off');
// Set after mount: the server renders the same page for the site and the app.
const inApp = ref(false);
const handover = useEditorHandover();
watch(handover.busy, (busy) => { document.body.inert = busy; });
onMounted(() => { inApp.value = isWindowsApp(); });

const editorBoot = useEditorBoot();
const fsBootAt = typeof performance !== 'undefined' ? performance.now() : 0;
const FS_BOOT_MIN_MS = 400;

watch(isFullscreen, (v) => {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('editor-fullscreen', v);
}, {immediate: true});

function enterOsFullscreen() {
  const el = editorRoot.value;
  if (el?.requestFullscreen) {
    el.requestFullscreen().catch(() => { fsMode.value = 'window'; });
  }
  fsMode.value = 'os';
}

function enterWindowFullscreen() {
  fsMode.value = 'window';
}

function exitFullscreen() {
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen();
  } else {
    fsMode.value = 'off';
  }
}

function onFsChange() {
  if (!document.fullscreenElement && fsMode.value === 'os') fsMode.value = 'off';
}

const hasPreviousScreen = ref(false);
function goBack() {
  if (hasPreviousScreen.value) router.back();
  else router.push(localePath('/'));
}

watch(fsMode, (m) => {
  try { localStorage.setItem(FS_KEY, m); } catch {  }
});

/* Arrow keys nudge what is in hand by 1px (Shift: 8), one undo step each:
   the selection, the picked layers, the current layer, or -- with the
   board itself selected -- the board's place on the desk. Returns whether
   anything moved (so the page doesn't scroll on a key that did nothing). */
function nudge(dx: number, dy: number): boolean {
  if (store.nothingSelected || isStarted.value) return false;
  const scope = store.activeScope;
  if (scope !== 'board' && blockedByLock()) return true;
  if (scope === 'board') {
    const b = activeBoard.value;
    if (!b) return false;
    store.moveBoard(b.id, b.x + dx, b.y + dy);
    store.saveWorkspaceLayout();
  } else if (scope !== 'selection' && selectedLayers.value.size >= 2) {
    store.translateLayers([...selectedLayers.value], dx, dy);
    store.saveState();
  } else {
    store.immigrateVirtualLayer();
    store.move(dx, dy);
    if (store.selectionState.bounds.active) {
      store.selectionState.bounds.minX += dx;
      store.selectionState.bounds.maxX += dx;
      store.selectionState.bounds.minY += dy;
      store.selectionState.bounds.maxY += dy;
    }
    store.mergeVirtualLayer();
    store.saveState();
  }
  scheduleDraw();
  scheduleMiniMap();
  return true;
}

// Double-click a K3 board's title band: rename it in place.
const renaming = ref<{id: string, x: number, y: number, w: number, name: string} | null>(null);
const renameInput = ref<HTMLInputElement | null>(null);

function k3BandAt(e: MouseEvent): any {
  if (!props.k3) return null;
  const rect = canvas.value!.getBoundingClientRect();
  const px = e.clientX - rect.left, py = e.clientY - rect.top;
  for (let i = store.boards.length - 1; i >= 0; i--) {
    const b = store.boards[i]!;
    const bw = k3WinW(b);
    if (!bw) continue;
    const {x: sx, y: sy} = boardScreen(b.x, b.y);
    const by = sy - 4 - K3_BAR_H, lx = k3WinLeft(b, sx, bw);
    if (px >= lx && px <= lx + bw && py >= by && py <= by + K3_BAR_H) return b;
  }
  return null;
}

function startRename(b: any) {
  if (b.id !== store.activeBoardId) store.setActiveBoard(b.id);
  const {x: sx, y: sy} = boardScreen(b.x, b.y);
  const ww = k3WinW(b);
  const bw = ww || b.data.width * zoom.value;
  const lx = ww ? k3WinLeft(b, sx, ww) : sx;
  // The input sits in the canvas's container, which the canvas may not fill
  // from its corner: offset by where the canvas actually is.
  const cr = canvas.value!.getBoundingClientRect();
  const host = canvas.value!.closest('.square') as HTMLElement | null;
  const hr = host?.getBoundingClientRect() ?? cr;
  const ox = cr.left - hr.left, oy = cr.top - hr.top;
  // Leave the band's tick and its two keys uncovered.
  renaming.value = {id: b.id, x: ox + lx + 14, y: oy + sy - 4 - K3_BAR_H + 2, w: Math.max(80, bw - 14 - 2 * K3_BTN - 12), name: editorData.value.name || ''};
  nextTick(() => { renameInput.value?.focus(); renameInput.value?.select(); });
}

function commitRename() {
  const r = renaming.value;
  if (!r) return;
  renaming.value = null;
  const name = r.name.trim();
  if (r.id === store.activeBoardId && name !== (editorData.value.name || '')) {
    editorData.value.name = name;
    store.saveState();
  }
  scheduleDraw();
}

function onDblClick(e: any) {
  if (!canvas.value) return;
  const band = k3BandAt(e);
  if (band) { startRename(band); return; }
  const hit = boardAt(e);
  if (!hit) return;
  if (hit.id !== store.activeBoardId) store.setActiveBoard(hit.id);
  store.activateLayer(0);
}

const FIRST_PRESS_PAINTS = new Set(['brush', 'eraser', 'bucket', 'picker', 'stamp', 'iso-line', 'shape', 'shade']);
const ALT_PICKS = new Set(['brush', 'eraser', 'bucket', 'iso-line', 'shape']);
// The tools the right button works with: it erases (Shade: goes the other
// way). The board's menu stays on its name and with every other tool.
const RIGHT_PAINTS = new Set(['brush', 'eraser', 'bucket', 'iso-line', 'shape', 'shade']);
const EDITS_LAYER = new Set([...RIGHT_PAINTS, 'stamp', 'move']);

/** Pointing at one of the copies round the board that seamless drawing shows. */
function onSeamlessCopy(e: MouseEvent | TouchEvent): boolean {
  if (!store.seamless || !RIGHT_PAINTS.has(store.currentTool) || boardAt(e) || boardChromeAt(e)) return false;
  const {x, y} = getPixelPos(e);
  const {width: w, height: h} = editorData.value;
  return x >= -w && x < 2 * w && y >= -h && y < 2 * h;
}

function rightPaints(e: MouseEvent): boolean {
  if (spacePressed.value || e.ctrlKey || e.metaKey || !RIGHT_PAINTS.has(store.currentTool)) return false;
  if (boardBtnAt(e) || boardDotAt(e) || handleAt(e)) return false;
  return boardAt(e)?.id === store.activeBoardId || onSeamlessCopy(e);
}

/* The menu event comes when the button goes up (on a Mac, down), wherever
   the pointer is by then: after a right stroke it opens nothing. */
function swallowMenu(e: Event) {
  e.preventDefault();
  e.stopPropagation();
}
function expectMenu(on: boolean) {
  window.removeEventListener('contextmenu', swallowMenu, true);
  if (on) window.addEventListener('contextmenu', swallowMenu, {capture: true, once: true});
}

function blockedByLock(): boolean {
  if (!store.layerLocked) return false;
  toast.info(t('c_PXEditor.layerIsLocked'), {id: 'layer-locked'});
  return true;
}

function drawShapeTo(pos: Pt, shift: boolean) {
  if (store.currentTool === 'bucket') {
    store.drawGradient(shapeStart, shift ? constrainShape('line', shapeStart, pos) : pos);
    return;
  }
  if (store.currentTool === 'iso-line') {
    store.drawShape(isoLineCells(shapeStart, pos), 1);
    return;
  }
  const kind = store.shapeKind;
  const filled = store.shapeFilled && kind !== 'line';
  const end = shift ? constrainShape(kind, shapeStart, pos) : pos;
  store.drawShape(shapeCells(kind, shapeStart, end, filled), filled ? 1 : store.brushSize);
}

let strokeButton = 1; // the bit of `buttons` that holds the stroke
const otherButtonUp = (e: MouseEvent) => isStarted.value && !!(e.buttons & strokeButton);

let selCombine: '' | 'add' | 'sub' = '';

function startDraw(e: any) {
  if (!canvas.value) return;
  if (spacePressed.value) return;
  // A second button pressed during a stroke changes nothing.
  if (isStarted.value && 'buttons' in e && e.buttons & strokeButton && e.button !== (strokeButton === 2 ? 2 : 0)) { e.preventDefault(); return; }
  const right = 'button' in e && e.button === 2 && !isStarted.value && rightPaints(e);
  if ('button' in e && e.button !== 0 && !right) return;
  expectMenu(right);
  strokeButton = right ? 2 : 1;
  store.erasing = right && store.currentTool !== 'shade';
  const btn = boardBtnAt(e);
  if (btn) {
    if (btn.kind === 'close') hideBoard(btn.b.id);
    else askDeleteBoard(btn.b.id);
    if ('preventDefault' in e) e.preventDefault();
    return;
  }
  pickOnUp = '';
  if (e.ctrlKey || e.metaKey) {
    const over = boardAt(e);
    const pb = over || boardChromeAt(e);
    if (pb && !k3GripAt(e)) {
      // On its title band or frame a drag still moves the board (a stuck
      // Ctrl key left boards that nothing could move): a click picks it.
      if (props.k3 && !over) pickOnUp = pb.id;
      else {
        toggleBoardPick(pb.id);
        if ('preventDefault' in e) e.preventDefault();
        return;
      }
    }
  }
  if (!pickOnUp) clearBoardPick();
  const dotBoard = boardDotAt(e);
  if (dotBoard) {
    const {x, y} = getClientPos(e);
    openBoardMenu(dotBoard.id, x, y);
    if ('preventDefault' in e) e.preventDefault();
    return;
  }
  const sh = selHandleAt(e);
  if (sh) {
    if ('preventDefault' in e) e.preventDefault();
    if (!blockedByLock()) startTransform(sh, e);
    return;
  }
  const hmode = handleAt(e);
  if (hmode) {
    const gb = k3GripAt(e);
    if (gb && gb.id !== store.activeBoardId) store.setActiveBoard(gb.id);
    store.nothingSelected = false;
    isResizingBoard.value = true;
    resizeMode.value = hmode;
    {
      const ab = activeBoard.value;
      const wp = worldPos(e);
      resizeGrab = ab ? {
        x: hmode === 's' ? 0 : wp.x - (ab.x + editorData.value.width),
        y: hmode === 'e' ? 0 : wp.y - (ab.y + editorData.value.height),
      } : {x: 0, y: 0};
    }
    resizeStartSize = {w: editorData.value.width, h: editorData.value.height};
    window.addEventListener('mousemove', doResizeBoard);
    window.addEventListener('mouseup', endResizeFromWindow, {once: true});
    if ('preventDefault' in e) e.preventDefault();
    return;
  }
  const ghit = guideAt(e);
  if (ghit) {
    draggingGuide.value = ghit;
    window.addEventListener('mousemove', doGuideDrag);
    window.addEventListener('mouseup', endGuideDrag, {once: true});
    if ('preventDefault' in e) e.preventDefault();
    return;
  }
  const hit = boardAt(e) || (onSeamlessCopy(e) ? activeBoard.value : null);
  if (!hit) {
    const chrome = boardChromeAt(e);
    if (chrome) {
      isMovingBoard.value = true;
      moveBoardId.value = chrome.id;
      const w = worldPos(e);
      boardMoveStart.value = {mx: w.x, my: w.y, bx: chrome.x, by: chrome.y};
      boardDidMove = false;
      isStarted.value = true;
      if ('preventDefault' in e) e.preventDefault();
      return;
    }
    isMarquee.value = true;
    marqueeStart.value = worldPos(e);
    marqueeCur.value = {...marqueeStart.value};
    isStarted.value = true;
    if ('preventDefault' in e) e.preventDefault();
    return;
  }
  if (hit.id !== store.activeBoardId) {
    store.setActiveBoard(hit.id);
    return;
  }
  if (store.nothingSelected) {
    store.nothingSelected = false;
    store.activateLayer();
    scheduleDraw();
    // A painting tool paints with the same press: the editor opens with
    // nothing selected, and a first stroke that only picked the board read
    // as the pen not working. Move and select still just pick it first.
    if (!FIRST_PRESS_PAINTS.has(store.currentTool)) return;
  }
  const {x, y} = store.wrapPt(getPixelPos(e));
  noteStroke(store.erasing ? 'eraser' : store.currentTool);
  // Alt + click with a painting tool picks the colour under the pointer and
  // keeps the tool, as in most pixel editors: no trip to the eyedropper.
  if (store.currentTool === 'picker' || (e.altKey && ALT_PICKS.has(store.currentTool))) {
    const ci = store.colorIndexAt(x, y);
    if (ci >= 0) store.pickColorAt(ci);
    return;
  }
  if (EDITS_LAYER.has(store.currentTool) && store.activeScope !== 'board' && blockedByLock()) return;
  let resetSelection = false
  // Shift adds to the selection, Alt takes out of it.
  selCombine = store.currentTool !== 'select' || !store.selectionState.bounds.active ? '' : e.shiftKey ? 'add' : e.altKey ? 'sub' : '';
  if (store.selectionState.bounds.active && store.currentTool == 'select') {
    if (!selCombine && store.checkKeyInSelection(`${x}_${y}`)) {
      if (blockedByLock()) return;
      isMoving.value = true;
      store.immigrateVirtualLayer();
      const cp = getClientPos(e);
      moveStart.value = {x: cp.x, y: cp.y};
      scheduleDraw();
      isStarted.value = true;
      return;
    }
    if (!selCombine) {
      store.selectionState.bounds.active = false;
      resetSelection = true
    }
  }
  switch (store.currentTool) {
    case "select":
      if (store.selectMode === 'color') {
        store.selectColorAt({x, y}, selCombine);
      } else if (!resetSelection) {
        lassoPath.value = store.selectMode === 'lasso' ? [{x, y}] : [];
        store.selectionState.selecting = true;
        store.selectionState.start = {x, y};
        store.selectionState.current = {x, y};
      }
      break;
    case "move": {
      if (store.activeScope === 'board') {
        const b = store.boards.find(bb => bb.id === store.activeBoardId);
        isMovingBoard.value = true;
        moveBoardId.value = store.activeBoardId;
        const w = worldPos(e);
        boardMoveStart.value = {mx: w.x, my: w.y, bx: b?.x ?? 0, by: b?.y ?? 0};
        boardDidMove = false;
        isStarted.value = true;
        break;
      }
      if (store.activeScope === 'selection' && !store.checkKeyInSelection(`${x}_${y}`)) break;
      if (store.activeScope !== 'selection' && selectedLayers.value.size >= 2) {
        isMovingLayers.value = true;
        movingLayerIdx = [...selectedLayers.value];
        const lp = getClientPos(e);
        moveStart.value = {x: lp.x, y: lp.y};
        isStarted.value = true;
        break;
      }
      isMoving.value = true;
      store.immigrateVirtualLayer();
      const cp = getClientPos(e);
      moveStart.value = {x: cp.x, y: cp.y};
      break;
    }
    case "bucket":
      if (store.fillMode === 'gradient' && !right) {
        isShaping.value = true;
        shapeStart = {x, y};
        store.beginGradient(shapeStart);
        store.drawGradient(shapeStart, shapeStart);
        break;
      }
      const rootColorIndex = editorData.value.layers[store.currentLayerIndex]!.pixels[`${x}_${y}`] ?? -1;
      store.bucketFill(x, y, rootColorIndex);
      break;
    case "stamp":
      if (!store.stampData) return;
      isDrawing.value = true;
      if (!isPanning.value) {
        const cell = store.brushCellAt(x, y);
        if (cell) {
          store.placeTile(cell.c, cell.r);
          lastTile = cell;
        } else {
          store.stampAt({x, y});
          lastStamp = {x, y};
        }
      }
      break;
    case "iso-line":
    case "shape":
      isShaping.value = true;
      shapeStart = getPixelPos(e);
      drawShapeTo(shapeStart, false);
      break;
    default:
      isDrawing.value = true;
      if (isPanning.value) break;
      if (store.currentTool === 'shade') {
        store.beginShade(right !== !!e.shiftKey ? (store.shadeDir === 1 ? -1 : 1) : store.shadeDir);
        lastPaint = getPixelPos(e);
        store.paint(lastPaint);
        break;
      }
      cleanStroke = pixelPerfect.value && store.brushSize === 1;
      cleanFrom = null;
      cleanNext = null;
      // Shift + click draws a straight line on from where the last stroke
      // ended (on this board), as in most pixel editors.
      if (e.shiftKey && lastStrokeEnd && lastStrokeEnd.board === store.activeBoardId) {
        lastPaint = {x: lastStrokeEnd.x, y: lastStrokeEnd.y};
        paintStroke(getPixelPos(e));
      } else {
        lastPaint = getPixelPos(e);
        store.paint(lastPaint);
      }
      cleanFrom = lastPaint;
      break;
  }
  if (store.currentTool !== 'select') {
    needSave.value = true;
    drewThisVisit = true;
  }
  scheduleDraw();
  isStarted.value = true;
}

function draw(e: any) {
  // Let go where the page could not see it (another window came to the front).
  if ((isTransforming.value || isMoving.value) && e.type === 'mousemove' && !e.buttons) {
    endOutsideDrag();
    stopDraw();
    return;
  }
  // The page transition unmounts this component (canvas ref -> null) while its
  // DOM stays on screen for the leave animation, and the canvas's own
  // listeners still fire there.
  if (!canvas.value) return;
  // K3 board-bar buttons: a tooltip and a pointer while hovering them.
  if (props.k3 && !isStarted.value && !('touches' in e)) {
    const btn = boardBtnAt(e);
    const tip = btn ? (btn.kind === 'close' ? t('c_PXEditor.hideBoard') : t('c_PXEditor.delete')) : '';
    if (tip !== boardBtnTip.value) boardBtnTip.value = tip;
  }
  if (!isStarted.value && !isResizingBoard.value && !('touches' in e)) {
    const sh = selHandleAt(e);
    const grip = sh ? '' : handleAt(e);
    chromeCursor.value = sh ? SEL_CURSORS[sh.id]! : grip ? {e: 'ew-resize', s: 'ns-resize', se: 'nwse-resize'}[grip]
        : !guideAt(e) && !boardAt(e) && boardChromeAt(e) ? 'grab' : '';
  }
  if (isResizingBoard.value) {
    if ('touches' in e) e.preventDefault();
    doResizeBoard(e);
    return;
  }
  if (isMarquee.value) {
    if ('touches' in e) e.preventDefault();
    marqueeCur.value = worldPos(e);
    scheduleDraw();
    return;
  }
  if (isMovingBoard.value) {
    if ('touches' in e) e.preventDefault();
    const w = worldPos(e);
    const dx = w.x - boardMoveStart.value.mx;
    const dy = w.y - boardMoveStart.value.my;
    if (!boardDidMove && Math.hypot(dx, dy) * zoom.value < BOARD_TAP) return;
    boardDidMove = true;
    const snapped = snapBoard(moveBoardId.value, boardMoveStart.value.bx + dx, boardMoveStart.value.by + dy, !!(e as MouseEvent).altKey);
    const kept = keepBoardOnStage(moveBoardId.value, snapped.x, snapped.y);
    store.moveBoard(moveBoardId.value, kept.x, kept.y);
    scheduleDraw();
    return;
  }
  if (props.k3 && !isStarted.value && !('touches' in e)) {
    const hb = (boardAt(e) || boardChromeAt(e))?.id || '';
    if (hb !== hoverBoardId.value) { hoverBoardId.value = hb; scheduleDraw(); }
  }
  if (!isStarted.value && !draggingGuide.value) {
    const gh = guideAt(e);
    const prev = hoverGuide.value;
    if ((gh?.axis !== prev?.axis) || (gh?.index !== prev?.index)) hoverGuide.value = gh;
  }
  const pos = getPixelPos(e);
  const inBounds = pos.x >= 0 && pos.x < editorData.value.width && pos.y >= 0 && pos.y < editorData.value.height
  if (inBounds) {
    if (!hoverPos.value || hoverPos.value.x !== pos.x || hoverPos.value.y !== pos.y) {
      hoverPos.value = pos;
      scheduleDraw();
    }
  } else if (onSeamlessCopy(e)) {
    hoverPos.value = store.wrapPt(pos);
    scheduleDraw();
  } else if (hoverPos.value) {
    hoverPos.value = null;
    scheduleDraw();
  }

  if (!isStarted.value) return;
  if ('touches' in e) e.preventDefault();
  if (store.selectionState.selecting) {
    const {x, y} = pos;
    if (x >= 0 && x < editorData.value.width && y >= 0 && y < editorData.value.height) {
      store.selectionState.current = {x, y};
    }
    if (lassoPath.value.length) {
      const p = {
        x: Math.max(0, Math.min(editorData.value.width - 1, x)),
        y: Math.max(0, Math.min(editorData.value.height - 1, y)),
      };
      const last = lassoPath.value[lassoPath.value.length - 1]!;
      if (p.x !== last.x || p.y !== last.y) lassoPath.value = [...lassoPath.value, p];
    }
  } else if (isTransforming.value) {
    doTransform(e);
  } else if (isMovingLayers.value) {
    const {x: clientX, y: clientY} = getClientPos(e);
    const dx = Math.round((clientX - moveStart.value.x) / zoom.value);
    const dy = Math.round((clientY - moveStart.value.y) / zoom.value);
    if (dx || dy) {
      needSave.value = true;
      store.translateLayers(movingLayerIdx, dx, dy);
      moveStart.value = {x: moveStart.value.x + dx * zoom.value, y: moveStart.value.y + dy * zoom.value};
    }
  } else if (isMoving.value) {
    const {x: clientX, y: clientY} = getClientPos(e);
    moveLastClient = {clientX, clientY};
    moveCopy = !!(e as MouseEvent).altKey;
    const over = boardAt(e);
    const tid = over && over.id !== store.activeBoardId ? over.id : '';
    if (tid !== dropTargetId.value) { dropTargetId.value = tid; scheduleDraw(); }
    const dx = Math.round((clientX - moveStart.value.x) / zoom.value);
    const dy = Math.round((clientY - moveStart.value.y) / zoom.value);
    if (dx !== 0 || dy !== 0) {
      needSave.value = true;
      if (store.selectionState.bounds.active) {
        store.move(dx, dy);
        store.selectionState.bounds.minX += dx;
        store.selectionState.bounds.minY += dy;
        store.selectionState.bounds.maxX += dx;
        store.selectionState.bounds.maxY += dy;
      } else {
        store.move(dx, dy);
      }
      // Advance by what was applied, not to the pointer: resetting to the
      // pointer threw away each step's rounding, so a slow or diagonal drag
      // drifted (half-pixel steps all rounded up).
      moveStart.value = {x: moveStart.value.x + dx * zoom.value, y: moveStart.value.y + dy * zoom.value};
    }
  } else if (isShaping.value) {
    drawShapeTo(pos, !!e.shiftKey);
  } else if (isDrawing.value) {
    if (!isPanning.value) {
      if (store.currentTool === 'stamp') {
        if (store.brushGrid) dragTile(pos);
        else dragStamp(pos);
      }
      else if (store.currentTool !== 'bucket') paintStroke(pos);
    }
  }
  scheduleDraw();
}

// A quick brush stroke moves several pixels between two pointer events;
// painting only where the events landed left dotted gaps. Every pixel on
// the way from the last one is painted, so a stroke is always unbroken.
let lastPaint: { x: number; y: number } | null = null;
let lastStrokeEnd: { x: number; y: number; board: string } | null = null;
const shiftHeld = ref(false);
function paintStroke(pos: { x: number; y: number }) {
  const from = lastPaint;
  lastPaint = pos;
  if (!from) { store.paint(pos); return; }
  if (from.x === pos.x && from.y === pos.y) return;
  for (const c of cellsBetween(from.x, from.y, pos.x, pos.y).slice(1)) {
    const p = {x: c.c, y: c.r};
    if (cleanStroke && store.currentTool !== 'shade') cleanPaint(p);
    else store.paint(p);
  }
}

/* A clean (pixel-perfect) line: a hand-drawn curve turns corners in little
   L steps, two pixels thick there. Each pixel waits for the next one, and is
   left out when it turns out to be the corner of an L. */
const pixelPerfect = ref(false);
const CLEAN_KEY = 'spa_clean_line';
onMounted(() => { try { pixelPerfect.value = localStorage.getItem(CLEAN_KEY) === '1' } catch {} });
function toggleCleanLine() {
  pixelPerfect.value = !pixelPerfect.value;
  try { localStorage.setItem(CLEAN_KEY, pixelPerfect.value ? '1' : '0') } catch {}
}
let cleanStroke = false;
let cleanFrom: Pt | null = null;
let cleanNext: Pt | null = null;
function cleanPaint(p: Pt) {
  if (cleanNext && !(cleanFrom && isCorner(cleanFrom, cleanNext, p))) {
    store.paint(cleanNext);
    cleanFrom = cleanNext;
  }
  cleanNext = p;
}

let lastStamp = {x: 0, y: 0};
let lastTile: { c: number; r: number } | null = null;

// On a grid, a drag lays every cell it crosses, so a quick swipe leaves no
// holes; the whole stroke is one undo (saved on pointer up).
function dragTile(pos: { x: number; y: number }) {
  const cell = store.brushCellAt(pos.x, pos.y);
  if (!cell || !lastTile || (cell.c === lastTile.c && cell.r === lastTile.r)) return;
  for (const t of cellsBetween(lastTile.c, lastTile.r, cell.c, cell.r).slice(1)) store.placeTile(t.c, t.r);
  lastTile = cell;
}

function dragStamp(pos: { x: number; y: number }) {
  const s = store.stampData;
  if (!s) return;
  const stepX = Math.trunc((pos.x - lastStamp.x) / s.w);
  const stepY = Math.trunc((pos.y - lastStamp.y) / s.h);
  if (!stepX && !stepY) return;
  const p = {x: lastStamp.x + stepX * s.w, y: lastStamp.y + stepY * s.h};
  store.stampAt(p);
  lastStamp = p;
}

function stopDraw() {
  if (isResizingBoard.value) {
    stopResizeBoard();
    isStarted.value = false;
    return;
  }
  if (isMarquee.value) {
    isMarquee.value = false;
    isStarted.value = false;
    const x0 = Math.min(marqueeStart.value.x, marqueeCur.value.x);
    const y0 = Math.min(marqueeStart.value.y, marqueeCur.value.y);
    const w = Math.abs(marqueeCur.value.x - marqueeStart.value.x);
    const h = Math.abs(marqueeCur.value.y - marqueeStart.value.y);
    if (w >= MARQUEE_MIN && h >= MARQUEE_MIN) {
      store.addBoard(Math.round(w), Math.round(h), {x: Math.round(x0), y: Math.round(y0)});
      track('new_canvas', {width: Math.round(w), height: Math.round(h), placement: 'draw'});
    } else {
      store.selectNothing();
    }
    cancelScheduledDraw();
    drawEditor();
    drawMiniMap();
    return;
  }
  if (isMovingBoard.value) {
    isMovingBoard.value = false;
    boardSnapLines.value = {x: null, y: null};
    isStarted.value = false;
    needSave.value = false;
    const id = moveBoardId.value;
    moveBoardId.value = '';
    if (boardDidMove) {
      // Placed by hand: the next resize or visit must not centre it again.
      fitted = null;
      try { saveCamera(); } catch {  }
      store.saveWorkspaceLayout();
    } else if (pickOnUp) {
      toggleBoardPick(pickOnUp);
    } else if (id !== store.activeBoardId) {
      store.setActiveBoard(id);
    } else {
      store.layerActive = false;
      store.nothingSelected = false;
    }
    cancelScheduledDraw();
    drawEditor();
    drawMiniMap();
    return;
  }
  if (store.selectionState.selecting) {
    store.selectionState.selecting = false;
    if (lassoPath.value.length) {
      store.combineSelection(lassoCells(lassoPath.value, editorData.value.width, editorData.value.height), selCombine);
      lassoPath.value = [];
    } else {
    const minX = Math.min(store.selectionState.start.x, store.selectionState.current.x);
    const maxX = Math.max(store.selectionState.start.x, store.selectionState.current.x);
    const minY = Math.min(store.selectionState.start.y, store.selectionState.current.y);
    const maxY = Math.max(store.selectionState.start.y, store.selectionState.current.y);
    if (selCombine) {
      const box = new Set<string>();
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) box.add(`${x}_${y}`);
      store.combineSelection(box, selCombine);
    } else store.selectionState.bounds = {
      active: true,
      minX, minY, maxX, maxY
    };
    }
  } else if (isTransforming.value) {
    isTransforming.value = false;
    store.dropLifted();
  } else if (isMovingLayers.value) {
    isMovingLayers.value = false;
    movingLayerIdx = [];
  } else if (isMoving.value) {
    isMoving.value = false;
    // Dropped over another board: the content moves there.
    const over = moveLastClient ? boardAt(moveLastClient as any) : null;
    moveLastClient = null;
    dropTargetId.value = '';
    if (over && over.id !== store.activeBoardId) {
      const scope = store.activeScope;
      const copy = moveCopy;
      const n = store.dropVirtualOnBoard(over.id, copy);
      needSave.value = false;
      if (n) toast.success(t(copy ? 'c_PXEditor.copiedScopeTo' : 'c_PXEditor.movedScopeTo', {scope: t('common.scope_' + scope), name: store.editorData.name || t('common.untitled')}));
    } else {
      store.mergeVirtualLayer()
    }
  } else if (isShaping.value) {
    isShaping.value = false;
    store.endShape();
  } else {
    isDrawing.value = false;
    if (cleanNext) store.paint(cleanNext);
    cleanFrom = cleanNext = null;
    if (lastPaint) lastStrokeEnd = {...lastPaint, board: store.activeBoardId};
    lastPaint = null;
  }
  if (needSave.value) store.saveState();
  needSave.value = false;
  cancelScheduledDraw();
  drawEditor();
  drawMiniMap();
  isStarted.value = false;
  store.erasing = false;
}

/* A drag that moves something (a board, the move tool, a selection, the
   marquee) keeps going when the pointer leaves the canvas: on the K3 desk the
   windows float over it, and crossing one used to end the drag right there
   (mouseleave -> stopDraw), dropping the board or the moved pixels short of
   where the pointer was headed. The window carries it until the button is
   let go; the canvas's own handlers still take the events that land on it.
   Painting strokes still end at the edge, as before. */
let outsideDrag = false;
function dragKeepsGoing(): boolean {
  return isMovingBoard.value || isMarquee.value || isMoving.value || isTransforming.value || isMovingLayers.value || isShaping.value || !!store.selectionState.selecting;
}
function onOutsideMove(e: MouseEvent) {
  if (e.target === canvas.value) return;
  draw(e);
}
function onOutsideUp(e: MouseEvent) {
  if (otherButtonUp(e)) return;
  endOutsideDrag();
  if (e.target === canvas.value) return;
  stopDraw();
}
function endOutsideDrag() {
  if (!outsideDrag) return;
  outsideDrag = false;
  window.removeEventListener('mousemove', onOutsideMove);
  window.removeEventListener('mouseup', onOutsideUp);
}

function leaveCanvas() {
  if (isResizingBoard.value) {
    if (hoverPos.value) { hoverPos.value = null; scheduleDraw(); }
    return;
  }
  if (isStarted.value && dragKeepsGoing()) {
    if (!outsideDrag) {
      outsideDrag = true;
      window.addEventListener('mousemove', onOutsideMove);
      window.addEventListener('mouseup', onOutsideUp);
    }
    return;
  }
  stopDraw();
  if (hoverPos.value) {
    hoverPos.value = null;
    scheduleDraw();
  }
  if (hoverBoardId.value) {
    hoverBoardId.value = '';
    scheduleDraw();
  }
}

function startPan(e: any) {
  if (spacePressed.value) {
    isPanning.value = true;
    panStart.value = getClientPos(e);
    e.preventDefault();
  }
}

function pan(e: any) {
  if ('touches' in e) e.preventDefault();
  if (isPanning.value) {
    const {x: clientX, y: clientY} = getClientPos(e);
    const dx = clientX - panStart.value.x;
    const dy = clientY - panStart.value.y;
    cam.value = {x: cam.value.x + dx, y: cam.value.y + dy};
    panStart.value = {x: clientX, y: clientY};
    scheduleMiniMap();
    scheduleDraw();
  }
}

function stopPan() {
  isPanning.value = false;
}

/* Wheel and pinch zoom glide through any scale, but a fractional zoom
   draws the art's pixels at uneven sizes (some 7 screen px, some 8). When
   the gesture ends the zoom settles on the nearest whole step (above
   100%), anchored where it was aimed, as the zoom buttons and Fit do. */
let wheelSnapTimer: ReturnType<typeof setTimeout> | null = null;
// The step the gesture was heading for, not the nearest one: rounding to
// the nearest pulled a slow zoom (1.0 -> 1.4) back to where it started.
let zoomStartedAt = 1;
function snapZoom(ax: number, ay: number) {
  const z = zoom.value;
  if (z < 1 || Number.isInteger(z)) return;
  const nz = z > zoomStartedAt ? Math.ceil(z) : Math.max(1, Math.floor(z));
  setZoomAnchored(nz, ax, ay);
}

function onWheel(e: WheelEvent) {
  if (!canvas.value) return;
  e.preventDefault();
  const rect = canvas.value.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) {
    const ax = e.clientX - rect.left;
    const ay = e.clientY - rect.top;
    if (wheelSnapTimer) clearTimeout(wheelSnapTimer);
    else zoomStartedAt = zoom.value;
    setZoomAnchored(zoom.value * Math.exp(-e.deltaY * 0.0015), ax, ay);
    wheelSnapTimer = setTimeout(() => { wheelSnapTimer = null; snapZoom(ax, ay); }, 300);
  } else {
    cam.value = {x: cam.value.x - e.deltaX, y: cam.value.y - e.deltaY};
    scheduleMiniMap();
    scheduleDraw();
  }
}

let pinchMid = {x: 0, y: 0};
function startPinch(e: TouchEvent) {
  if (e.touches.length === 2) {
    const t1 = e.touches[0];
    const t2 = e.touches[1];
    initialDistance.value = Math.sqrt((t1!.clientX - t2!.clientX) ** 2 + (t1!.clientY - t2!.clientY) ** 2);
    initialZoom.value = zoom.value;
    zoomStartedAt = zoom.value;
    pinchMid = {x: (t1!.clientX + t2!.clientX) / 2, y: (t1!.clientY + t2!.clientY) / 2};
    isPinching.value = true;
    e.preventDefault();
  }
}

function pinch(e: TouchEvent) {
  if (isPinching.value && e.touches.length === 2) {
    const t1 = e.touches[0]!;
    const t2 = e.touches[1]!;
    const newDistance = Math.sqrt((t1.clientX - t2.clientX) ** 2 + (t1.clientY - t2.clientY) ** 2);
    if (initialDistance.value < 1) return;
    const ratio = newDistance / initialDistance.value;
    const rect = canvas.value!.getBoundingClientRect();
    // The fingers moving together pan, as they spread they zoom.
    const mx = (t1.clientX + t2.clientX) / 2, my = (t1.clientY + t2.clientY) / 2;
    cam.value = {x: cam.value.x + mx - pinchMid.x, y: cam.value.y + my - pinchMid.y};
    pinchMid = {x: mx, y: my};
    setZoomAnchored(initialZoom.value * ratio, mx - rect.left, my - rect.top);
    scheduleMiniMap();
    scheduleDraw();
    e.preventDefault();
  }
}

function stopPinch() {
  isPinching.value = false;
  const rect = canvas.value?.getBoundingClientRect();
  if (rect) snapZoom(pinchMid.x - rect.left, pinchMid.y - rect.top);
}

/* Two fingers never land at once: the first one has already started a
   stroke when the second arrives to pinch. That stroke is taken back (a
   brush, eraser or fill leaves no stray dot behind the zoom); any other
   gesture the first finger began is ended where it was. */
let touchUndo: { board: string; layer: number; pixels: Record<string, number> } | null = null;
const TOUCH_UNDOABLE = new Set(['brush', 'eraser', 'bucket', 'iso-line', 'shape', 'shade']);

function handleTouchStart(e: TouchEvent) {
  if (!canvas.value) return;
  if (e.touches.length === 2) {
    if (touchUndo && (isDrawing.value || isShaping.value) && touchUndo.board === store.activeBoardId) {
      const layer = editorData.value.layers[touchUndo.layer];
      if (layer) layer.pixels = markRaw(touchUndo.pixels);
      store.dropShape();
      store.markFullRedraw();
      isShaping.value = false;
      cleanFrom = cleanNext = null;
      isDrawing.value = false;
      isStarted.value = false;
      needSave.value = false;
      lastPaint = null;
    } else if (isTransforming.value) {
      cancelTransform();
    } else if (isStarted.value) {
      stopDraw();
    }
    touchUndo = null;
    startPinch(e);
  } else if (e.touches.length === 1) {
    const layer = editorData.value.layers[store.currentLayerIndex];
    touchUndo = TOUCH_UNDOABLE.has(store.currentTool) && layer
        ? {board: store.activeBoardId, layer: store.currentLayerIndex, pixels: {...layer.pixels}}
        : null;
    startDraw(e);
  }
}

function handleTouchMove(e: TouchEvent) {
  if (!canvas.value) return;
  if ('touches' in e) e.preventDefault();
  if (isPinching.value) {
    pinch(e);
  } else {
    draw(e);
  }
}

function handleTouchEnd(e: TouchEvent) {
  if (isPinching.value && e.touches.length < 2) {
    stopPinch();
  } else {
    stopDraw();
  }
}

function handleKeyUp(e: any) {
  if (e.code === 'Space') {
    spacePressed.value = false;
  }
  if (e.key === 'Shift' && shiftHeld.value) {
    shiftHeld.value = false;
    scheduleDraw();
  }
}

const TOOL_KEYS: Record<string, string> = {
  b: 'brush', u: 'shape', d: 'shade', l: 'iso-line', g: 'bucket', v: 'move', m: 'select', a: 'stamp', i: 'picker',
};

function handleKeyDown(e: any) {
  const activeElement = document.activeElement;
  const isInputActive = activeElement?.tagName === 'INPUT' ||
      activeElement?.tagName === 'TEXTAREA' ||
      activeElement?.hasAttribute('contenteditable');

  if (isInputActive) return;

  if (e.key === 'Escape' && isTransforming.value) {
    cancelTransform();
    e.preventDefault();
    return;
  }
  // Pixels in the air: an undo or a delete now would lose them.
  if (isTransforming.value || isMoving.value) {
    if (!['Shift', 'Alt', 'Control', 'Meta'].includes(e.key)) e.preventDefault();
    return;
  }

  if (e.key === 'Escape' && fsMode.value === 'window') {
    fsMode.value = 'off';
    e.preventDefault();
    return;
  }

  if (props.k3 && e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
      && (!activeElement || activeElement === document.body || activeElement === canvas.value)) {
    panelsHidden.value = !panelsHidden.value;
    e.preventDefault();
    return;
  }

  if (e.key === 'Escape') {
    clearBoardPick();
    if (boardMenu.value) closeBoardMenu();
    else store.selectNothing();
    scheduleDraw();
    e.preventDefault();
    return;
  }

  if (e.key === 'Shift' && !shiftHeld.value) {
    shiftHeld.value = true;
    if (lastStrokeEnd) scheduleDraw();
  }

  if (e.code === 'Space') {
    spacePressed.value = true;
    e.preventDefault();
    return;
  }

  const mod = e.ctrlKey || e.metaKey;
  const key = (e.key || '').toLowerCase();
  const onControl = activeElement instanceof HTMLButtonElement || activeElement instanceof HTMLSelectElement;

  // Mid-stroke no key does anything.
  if (isStarted.value) {
    if (mod || key.length === 1 || key === 'backspace' || key.startsWith('arrow')) e.preventDefault();
    return;
  }

  if (mod && key === 'z') {
    e.shiftKey ? doRedo() : doUndo();
    e.preventDefault();
  } else if (mod && key === 'y') {
    doRedo();
    e.preventDefault();
  } else if (mod && key === 's' && !e.shiftKey && !e.altKey) {
    // Saving is automatic; Ctrl / Cmd + S, pressed out of habit, saves now
    // and says so instead of opening the browser's "save page" dialog.
    e.preventDefault();
    void saveDraftNow();
  } else if (mod && key === 'c' && !e.shiftKey && !e.altKey) {
    onCopy();
    e.preventDefault();
  } else if (mod && key === 'c' && e.shiftKey && !e.altKey) {
    onCopy(true);
    e.preventDefault();
  } else if (mod && key === 'd' && !e.altKey) {
    e.shiftKey ? store.reselect() : store.deselect();
    scheduleDraw();
    e.preventDefault();
  } else if (mod && key === 'x' && !e.shiftKey && !e.altKey) {
    onCut();
    e.preventDefault();
  } else if (mod && key === 'a' && !e.shiftKey && !e.altKey) {
    store.setTool('select');
    store.selectAll();
    scheduleDraw();
    e.preventDefault();
  } else if (mod && key === 'i' && !e.shiftKey && !e.altKey) {
    store.setTool('select');
    store.invertSelection();
    scheduleDraw();
    e.preventDefault();
  } else if (mod && key === 'v' && !e.shiftKey && !e.altKey) {
    onPaste();
    e.preventDefault();
  } else if (!mod && !e.altKey && !onControl && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const step = e.shiftKey ? 8 : 1;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    if (nudge(dx, dy)) e.preventDefault();
  } else if (mod && (key === '=' || key === '+')) {
    zoomIn();
    e.preventDefault();
  } else if (mod && key === '-') {
    zoomOut();
    e.preventDefault();
  } else if (mod && key === '0' && !e.shiftKey && !e.altKey) {
    // Fit, as most editors bind it (and not the browser's page zoom reset).
    fitAllBoards();
    e.preventDefault();
  } else if (!mod && !e.altKey && e.shiftKey && (key === 'h' || key === 'v' || key === 'o')) {
    if (e.repeat || store.nothingSelected) return;
    if (key === 'o') onOutline();
    else editSelection(key === 'h' ? store.flipSelectionHorizontal : store.flipSelectionVertical);
    e.preventDefault();
  } else if (!mod && !e.altKey && key === 'x' && !e.repeat) {
    store.swapColors();
    e.preventDefault();
  } else if (!mod && e.key === '?') {
    showShortcuts.value = true;
    e.preventDefault();
  } else if (!mod && !e.altKey && !onControl && (e.key === 'Enter' || e.key === 'Home' || e.key === 'End') && store.isAnimated) {
    const was = store.isPlaying;
    store.isPlaying = e.key === 'Enter' && !was;
    if (e.key !== 'Enter') store.setActiveFrame(e.key === 'Home' ? 0 : store.frameCount - 1);
    e.preventDefault();
  } else if (!mod && !e.altKey && TOOL_KEYS[key] && !e.repeat && !(key === 'a' && isWindowsApp())) {
    if (key === 'm') toggleSelect();
    else store.setTool(TOOL_KEYS[key]!);
    e.preventDefault();
  } else if (!mod && !e.altKey && (key === 'q' || key === 'w') && !e.repeat) {
    pickSelectMode(key === 'q' ? 'lasso' : 'color');
    e.preventDefault();
  } else if (!mod && !e.altKey && key === 'e' && !e.repeat) {
    store.currentColorIndex = -1;
    e.preventDefault();
  } else if (!mod && !e.altKey && key >= '1' && key <= '5'
      && SIZED_TOOLS.has(store.currentTool)) {
    store.setBrushSize(Number(key));
    e.preventDefault();
  } else if (!mod && !e.altKey && (e.key === '[' || e.key === ']')
      && SIZED_TOOLS.has(store.currentTool)) {
    // Smaller / bigger brush, the usual keys in drawing apps.
    store.setBrushSize(store.brushSize + (e.key === ']' ? 1 : -1));
    scheduleDraw();
    e.preventDefault();
  } else if (!mod && !e.altKey && (key === ',' || key === '.') && store.isAnimated) {
    store.isPlaying = false;
    store.setActiveFrame(Math.max(0, store.currentFrameIndex) + (key === ',' ? -1 : 1));
    e.preventDefault();
  } else if (!mod && (e.key === 'Backspace' || e.key === 'Delete')) {
    if (store.nothingSelected) {
      // Nothing is selected, so there is nothing for Delete to act on.
    } else if (store.activeScope === 'board' && store.boards.length > 1) {
      hideBoard(store.activeBoardId);
    } else if (!blockedByLock()) {
      store.clearCurrentLayer();
    }
    e.preventDefault();
  }

}

function flushOnHide() {
  sendToolUsage('hide');
  if (camSaveTimer) { clearTimeout(camSaveTimer); camSaveTimer = null; }
  try { saveCamera(); } catch {  }
  store.flush();
}

function onVisibilityChange() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flushOnHide();
}

function onWindowBlur() {
  spacePressed.value = false;
  shiftHeld.value = false;
}

function setupKeyListeners() {
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', flushOnHide);
}

function clearListeners() {
  window.removeEventListener('keyup', handleKeyUp);
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('blur', onWindowBlur);
  document.removeEventListener('fullscreenchange', onFsChange);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('pagehide', flushOnHide);
}

const EDITOR_BG = '#1a1a1a';
const EDITOR_CELL_A = '#ffffff';
const EDITOR_CELL_B = '#cccccc';
const EDITOR_ART_BG_SOLID = '#ffffff';

function renderBackgroundCache(): HTMLCanvasElement | null {
  const w = editorData.value.width;
  const h = editorData.value.height;
  const mode = editorData.value.meta?.iso?.mode ?? 'square';
  const bg = store.bgConfig;
  const bgUrl = bg.type === 'art' && bgImage.value ? bgImageUrlCache : '';
  const showShared = store.sharedLayers.length > 0 && !store.editingShared;

  const key = `${w}_${h}|${mode}|${bg.type}|${bg.color}|${bgUrl}|ck${checkerSize.value}_${checkerA.value}_${checkerB.value}|sh${showShared ? store.sharedRev : 'x'}`;
  if (key === bgCacheKey && bgCanvas) return bgCanvas;

  if (!bgCanvas) {
    bgCanvas = document.createElement('canvas');
    bgCtx = bgCanvas.getContext('2d');
  }
  if (!bgCtx) return null;
  if (bgCanvas.width !== w || bgCanvas.height !== h) {
    bgCanvas.width = w;
    bgCanvas.height = h;
  }
  const c = bgCtx;
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, w, h);

  if (bg.type === 'solid') {
    c.fillStyle = bg.color;
    c.fillRect(0, 0, w, h);
  } else if (bg.type === 'art' && bgImage.value) {
    c.drawImage(bgImage.value, 0, 0, w, h);
  } else if (bg.type === 'transparent') {

  } else if (mode === 'square') {
    const cs = Math.max(1, checkerSize.value);
    const ca = checkerA.value || EDITOR_CELL_A;
    const cb = checkerB.value || EDITOR_CELL_B;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        c.fillStyle = (Math.floor(x / cs) + Math.floor(y / cs)) % 2 === 0 ? ca : cb;
        c.fillRect(x, y, 1, 1);
      }
    }
  } else {
    c.fillStyle = EDITOR_ART_BG_SOLID;
    c.fillRect(0, 0, w, h);
  }

  if (showShared) {
    if (!sharedBgCanvas) sharedBgCanvas = document.createElement('canvas');
    compositeFrame(sharedBgCanvas, toRaw(store.sharedLayers), w, h, toRaw(editorData.value.colors));
    c.imageSmoothingEnabled = false;
    c.drawImage(sharedBgCanvas, 0, 0, w, h, 0, 0, w, h);
  }

  bgCacheKey = key;
  return bgCanvas;
}

function drawDesk(): void {
  if (!ctx) return;
  const sw = stageW.value, sh = stageH.value;
  ctx.clearRect(0, 0, sw, sh);
  ctx.fillStyle = deskBg.value || EDITOR_BG;
  ctx.fillRect(0, 0, sw, sh);
  if (!deskGrid.value) return;
  const color = deskGridColorEff();
  if (deskGridShape.value === 'iso') { drawDeskGridIso(sw, sh, color); return; }
  let cw = Math.max(1, deskGridCell.value.width), ch = Math.max(1, deskGridCell.value.height);
  let sx = cw * zoom.value, sy = ch * zoom.value;
  while (sx > 0 && sx < 6) { cw *= 2; sx = cw * zoom.value; }
  while (sy > 0 && sy < 6) { ch *= 2; sy = ch * zoom.value; }
  if (!isFinite(sx) || !isFinite(sy) || sx < 4 || sy < 4) return;
  const baseX = Math.round(cam.value.x);
  const baseY = Math.round(cam.value.y);
  const ox = ((baseX % sx) + sx) % sx;
  const oy = ((baseY % sy) + sy) % sy;
  if (deskGridStyle.value === 'dots') {
    ctx.fillStyle = color;
    for (let x = ox; x <= sw; x += sx) {
      for (let y = oy; y <= sh; y += sy) {
        ctx.fillRect(Math.round(x) - 0.5, Math.round(y) - 0.5, 1.5, 1.5);
      }
    }
    return;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash(deskGridStyle.value === 'dashed' ? [3, 4] : []);
  ctx.beginPath();
  for (let x = ox; x <= sw; x += sx) {
    const px = Math.round(x) + 0.5;
    ctx.moveTo(px, 0); ctx.lineTo(px, sh);
  }
  for (let y = oy; y <= sh; y += sy) {
    const py = Math.round(y) + 0.5;
    ctx.moveTo(0, py); ctx.lineTo(sw, py);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawDeskGridIso(sw: number, sh: number, color: string): void {
  if (!ctx) return;
  let cw = Math.max(1, deskGridCell.value.width), ch = Math.max(1, deskGridCell.value.height);
  let W = cw * zoom.value, H = ch * zoom.value;
  while (W > 0 && (W < 8 || H < 6)) { cw *= 2; ch *= 2; W = cw * zoom.value; H = ch * zoom.value; }
  if (!isFinite(W) || !isFinite(H) || W < 6 || H < 4) return;
  const m = H / W;
  const cx = cam.value.x, cy = cam.value.y;
  if (deskGridStyle.value === 'dots') {
    ctx.fillStyle = color;
    const hx = W / 2, hy = H / 2;
    const p0 = Math.floor(-cx / hx) - 1, p1 = Math.ceil((sw - cx) / hx) + 1;
    const q0 = Math.floor(-cy / hy) - 1, q1 = Math.ceil((sh - cy) / hy) + 1;
    for (let p = p0; p <= p1; p++) {
      for (let q = q0; q <= q1; q++) {
        if (((p + q) & 1) !== 0) continue;
        ctx.fillRect(Math.round(cx + p * hx) - 0.5, Math.round(cy + q * hy) - 0.5, 1.5, 1.5);
      }
    }
    return;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash(deskGridStyle.value === 'dashed' ? [3, 4] : []);
  ctx.beginPath();
  const b0 = cy - m * cx;
  for (let b = b0 + Math.ceil((-m * sw - b0) / H) * H; b <= sh; b += H) {
    ctx.moveTo(0, Math.round(b) + 0.5);
    ctx.lineTo(sw, Math.round(m * sw + b) + 0.5);
  }
  const c0 = cy + m * cx;
  for (let c = c0 + Math.ceil((-c0) / H) * H; c <= sh + m * sw; c += H) {
    ctx.moveTo(0, Math.round(c) + 0.5);
    ctx.lineTo(sw, Math.round(-m * sw + c) + 0.5);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawSheet(sx: number, sy: number, bw: number, bh: number): void {
  if (!ctx) return;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(sx, sy, bw, bh);
  ctx.restore();
}

function drawBackground(): void {
  if (!ctx) return;
  const w = editorData.value.width;
  const h = editorData.value.height;
  const z = zoom.value;
  const ox = Math.round(artOffset.value.x);
  const oy = Math.round(artOffset.value.y);
  if (store.bgConfig.type !== 'transparent') drawSheet(ox, oy, w * z, h * z);
  const bg = renderBackgroundCache();
  if (bg) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bg, 0, 0, w, h, ox, oy, w * z, h * z);
  }
}

const boardBuffers = new Map<string, HTMLCanvasElement>();
let boardBufRev = -1;
function boardComposite(b: any): HTMLCanvasElement | null {
  if (store.boardsRev !== boardBufRev) { boardBuffers.clear(); boardBufRev = store.boardsRev; }
  const existing = boardBuffers.get(b.id);
  if (existing) return existing;
  const data = toRaw(b.data);
  const w = data.width, h = data.height;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d');
  if (!cx) return null;
  cx.imageSmoothingEnabled = false;
  const bg = data.meta?.bg;
  const mode = data.meta?.iso?.mode ?? 'square';
  if (bg?.type === 'solid') {
    cx.fillStyle = bg.color; cx.fillRect(0, 0, w, h);
  } else if (bg?.type === 'transparent') {

  } else if (mode === 'square') {
    const look = lookOf(data);
    const cs = Math.max(1, look.size);
    const ca = look.a || EDITOR_CELL_A;
    const cb = look.b || EDITOR_CELL_B;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        cx.fillStyle = (Math.floor(x / cs) + Math.floor(y / cs)) % 2 === 0 ? ca : cb;
        cx.fillRect(x, y, 1, 1);
      }
  } else {
    cx.fillStyle = EDITOR_ART_BG_SOLID; cx.fillRect(0, 0, w, h);
  }
  const scratch = document.createElement('canvas');
  compositeFrame(scratch, toRaw(data.layers), w, h, toRaw(data.colors));
  cx.drawImage(scratch, 0, 0);
  boardBuffers.set(b.id, c);
  return c;
}

function drawInactiveBoards(): void {
  if (!ctx) return;
  const z = zoom.value;
  for (const b of store.boards) {
    if (b.id === store.activeBoardId) continue;
    const w = b.data.width, h = b.data.height;
    const {x: sx, y: sy} = boardScreen(b.x, b.y);
    if (b.data.meta?.bg?.type !== 'transparent') drawSheet(sx, sy, w * z, h * z);
    const comp = boardComposite(b);
    if (comp) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(comp, 0, 0, w, h, sx, sy, w * z, h * z);
    }
    drawBoardIsoOverlay(b.data, sx, sy);
  }
}

function drawBoardIsoOverlay(data: any, sx: number, sy: number): void {
  if (!ctx) return;
  const iso = data?.meta?.iso;
  if (!iso || iso.mode !== 'iso') return;
  const w = data.width, h = data.height;
  const cell = iso.cell ?? {width: 2, height: 1};
  if (cell.width * zoom.value < ISO_MIN_CELL_PX) return;
  const bw = w * zoom.value, bh = h * zoom.value;
  if (sx + bw < 0 || sy + bh < 0 || sx > stageW.value || sy > stageH.value) return;
  const path = new Path2D();
  buildIsoPath(path, zoom.value, w, h, cell.width, cell.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx, sy, w * zoom.value, h * zoom.value);
  ctx.clip();
  ctx.translate(sx, sy);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke(path);
  ctx.restore();
}

// K3: each board is drawn as a window on the desk -- cream frame with a 2px
// ink edge, a title bar (checker tick, name, size, the options dots) and an
// ink inset around the art. Painted around the board, never over it.
const K3_INK = '#2A2B30', K3_CREAM = '#E8E2D0', K3_BAR = '#CDB88E', K3_ACCENT = '#D2B477', K3_MUTED = '#857C6C';
const K3_BAR_H = 24; // the K3 title band (k3-design-system.md)
const K3_BAND_FONT = '16px "Micro 5", system-ui, sans-serif'; // as the windows' title bars
const K3_BAND_FONT_PLAIN = '700 12px Manrope, system-ui, sans-serif';
const NON_LATIN_UI = ['ja', 'ko', 'zh', 'ru'];
const k3BandFont = computed(() => NON_LATIN_UI.includes(locale.value) ? K3_BAND_FONT_PLAIN : K3_BAND_FONT);

// Board names cut to the bar, cached: the chrome redraws every frame and the
// cut used to re-measure the name letter by letter each time.
const k3NameCache = new Map<string, string>();
function k3FitName(name: string, room: number): string {
  const key = `${name}|${Math.round(room)}`;
  const hit = k3NameCache.get(key);
  if (hit !== undefined) return hit;
  let out = name;
  if (ctx!.measureText(out).width > room) {
    while (out.length > 1 && ctx!.measureText(out + '…').width > room) out = out.slice(0, -1);
    out += '…';
  }
  if (k3NameCache.size > 200) k3NameCache.clear();
  k3NameCache.set(key, out);
  return out;
}

function k3Ticks(x: number, y: number): void {
  // 6x12 checker tick, 2px cells
  for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) {
    if ((r + c) % 2) continue;
    ctx!.fillRect(x + c * 2, y + r * 2, 2, 2);
  }
}

// Below this on-screen width a board is too small for a title bar: it keeps
// a plain 2px ink edge (tan when active) and no head.
const K3_BAR_MIN_W = 96;

/* How wide a board's K3 window is on screen, 0 for none (a plain edge).
   A board narrower than the band still gets one -- a compact window,
   K3_BAR_MIN_W wide, the art centred in it -- whenever it has room: no
   other board under the window. Shown only on hover, it popped in and out
   as the pointer crossed the art, and the frame jumped with it. Where
   boards sit close (a zoomed-out grid of tiles) the window still appears
   only for the active board or the one under the pointer, so the grid
   stays clean and small boards keep a way to drag, hide, delete or
   rename them. */
const hoverBoardId = ref('');
// Art smaller than this on screen keeps the plain edge unless active or
// hovered: zoomed far out, a window per board would bury the art.
const K3_COMPACT_MIN = 12;
function k3WinW(b: any): number {
  const bw = b.data.width * zoom.value;
  if (bw >= K3_BAR_MIN_W) return bw;
  if (b.id === store.activeBoardId || b.id === hoverBoardId.value) return K3_BAR_MIN_W;
  return k3CompactHasRoom(b) ? K3_BAR_MIN_W : 0;
}

/** Screen x of a board window's inner left edge: the art's own x, or for a
 *  compact window, half the spare width to the art's left. */
function k3WinLeft(b: any, sx: number, ww: number): number {
  const bw = b.data.width * zoom.value;
  return ww > bw ? Math.round(sx - (ww - bw) / 2) : sx;
}

function k3CompactHasRoom(b: any): boolean {
  const z = zoom.value;
  const bw = b.data.width * z, bh = b.data.height * z;
  if (bw < K3_COMPACT_MIN || bh < K3_COMPACT_MIN) return false;
  // The compact window's outer box, in world units.
  const pad = (K3_BAR_MIN_W - bw) / 2 + 6;
  const l = b.x - pad / z, r = b.x + b.data.width + pad / z;
  const t = b.y - (6 + K3_BAR_H + 4) / z, btm = b.y + b.data.height + 14 / z;
  for (const o of store.boards) {
    if (o.id === b.id) continue;
    // The other board's art plus the room its own band and strip take.
    const ol = o.x - 6 / z, or = o.x + o.data.width + 6 / z;
    const ot = o.y - (6 + K3_BAR_H + 4) / z, ob = o.y + o.data.height + 14 / z;
    if (l < or && r > ol && t < ob && btm > ot) return false;
  }
  return true;
}

/* Icon glyphs for keys drawn on the canvas: the same SVGs the CSS icons
   mask with (public/icons/<set>/<name>.svg), turned into Path2D once per
   set and name. Null while loading; the board redraws when it lands. */
const k3Glyphs = new Map<string, {paths: Path2D[], vb: number, rule: CanvasFillRule, pixel: boolean} | null>();
const iconSetDefault = useRuntimeConfig().public.iconSet as string;
function k3Glyph(name: string) {
  const set = document.documentElement.dataset.icons || iconSetDefault || 'mdi';
  const key = `${set}/${name}`;
  if (k3Glyphs.has(key)) return k3Glyphs.get(key);
  k3Glyphs.set(key, null);
  fetch(`/icons/${key}.svg`).then(r => r.text()).then(svg => {
    const vb = Number(svg.match(/viewBox="[\d.-]+ [\d.-]+ ([\d.]+)/)?.[1]) || 24;
    const paths = [...svg.matchAll(/\sd="([^"]+)"/g)].map(m => new Path2D(m[1]));
    k3Glyphs.set(key, {paths, vb, rule: /evenodd/.test(svg) ? 'evenodd' : 'nonzero', pixel: /crispEdges/.test(svg)});
    scheduleDraw();
  }).catch(() => {});
  return null;
}
function k3DrawGlyph(c: CanvasRenderingContext2D, name: string, r: Rect4) {
  const g = k3Glyph(name);
  if (!g) return;
  // Pixel icons fill the key's 16px face at a whole 2px a cell; vector ones
  // sit at 14px with a pixel of room.
  const size = g.pixel ? 16 : 14;
  const x = r.x + (r.w - size) / 2, y = r.y + (r.h - size) / 2;
  c.save();
  c.translate(x, y);
  c.scale(size / g.vb, size / g.vb);
  for (const p of g.paths) c.fill(p, g.rule);
  c.restore();
}

function drawK3BoardChrome(b: any, sx: number, sy: number, bw: number, bh: number, active: boolean): void {
  const c = ctx!;
  const ww = k3WinW(b);
  if (!ww) {
    c.save();
    c.fillStyle = active ? K3_ACCENT : K3_INK;
    const x = Math.round(sx), y = Math.round(sy), w = Math.round(bw), h = Math.round(bh);
    c.fillRect(x - 2, y - 2, w + 4, 2);
    c.fillRect(x - 2, y + h, w + 4, 2);
    c.fillRect(x - 2, y, 2, h);
    c.fillRect(x + w, y, 2, h);
    c.restore();
    return;
  }
  // A K3 window: 2px ink edge, 4px cream frame, the band 4 from the top and
  // 4 above the pixels, and a 12px strip under them holding the resize grip.
  // A compact window (art narrower than the band) is wider than its art:
  // the art sits centred, cream either side, and it has no grip (the
  // resize dots sit on the art's own edge).
  const compact = ww > bw;
  const aw = Math.round(bw), ax = Math.round(sx);
  const x = k3WinLeft(b, ax, ww), y = Math.round(sy), w = Math.round(ww), h = Math.round(bh);
  const ox = x - 6, oy = y - 6 - K3_BAR_H - 4;
  const ow = w + 12, oh = (y + h + 14) - oy;
  c.save();
  // Ink, then cream inside it -- only around the pixels, never over them.
  c.fillStyle = K3_INK;
  c.fillRect(ox, oy, ow, y - oy);
  c.fillRect(ox, y + h, ow, oy + oh - (y + h));
  c.fillRect(ox, y, 6, h);
  c.fillRect(x + w, y, 6, h);
  c.fillStyle = K3_CREAM;
  c.fillRect(ox + 2, oy + 2, ow - 4, y - oy - 2);
  c.fillRect(ox + 2, y + h, ow - 4, 12);
  c.fillRect(ox + 2, y, 4, h);
  c.fillRect(x + w, y, 4, h);
  if (compact) {
    c.fillRect(x, y, ax - x, h);
    c.fillRect(ax + aw, y, x + w - ax - aw, h);
  }
  // Notched corners, in the desk's colour.
  c.fillStyle = deskBg.value || EDITOR_BG;
  c.fillRect(ox, oy, 2, 2);
  c.fillRect(ox + ow - 2, oy, 2, 2);
  c.fillRect(ox, oy + oh - 2, 2, 2);
  c.fillRect(ox + ow - 2, oy + oh - 2, 2, 2);
  // Grip: three steps of 2px dots in the strip's corner.
  if (!compact) {
    c.fillStyle = '#8C826E';
    const gx = x + w - 10, gy = y + h + 1;
    for (const [dx, dy] of [[8, 0], [4, 4], [8, 4], [0, 8], [4, 8], [8, 8]] as const) c.fillRect(gx + dx, gy + dy, 2, 2);
  }
  // Title band.
  const bx = x, by = oy + 6, bwid = w;
  c.fillStyle = active ? K3_ACCENT : K3_BAR;
  c.fillRect(bx, by, bwid, K3_BAR_H);
  c.fillStyle = K3_INK;
  k3Ticks(bx + 4, by + 6);
  // "Hide board labels" keeps the window, drops the name and size.
  if (bwid > 70 && showBoardChrome.value) {
    const bw0 = b.data.width, bh0 = b.data.height;
    // The band's pixel face, like the windows' title bars (k3-editor.css).
    c.font = k3BandFont.value;
    c.textBaseline = 'middle';
    const size = `${bw0}×${bh0}`;
    const dotsW = k3BoardBtns(b) ? 2 * K3_BTN + 10 : 6;
    const sizeW = c.measureText(size).width;
    const room = bwid - 16 - sizeW - dotsW - 8;
    const name = k3FitName((b.data.name || 'Untitled').toUpperCase(), room);
    if (room > 12) c.fillText(name, bx + 16, by + K3_BAR_H / 2 + 1);
    c.fillStyle = active || isWindowsApp() ? K3_INK : K3_MUTED;
    c.fillText(size, bx + bwid - dotsW - sizeW, by + K3_BAR_H / 2 + 1);
  }
  const btns = k3BoardBtns(b);
  if (btns) {
    // Hide and delete: cream squares with a 2px ink edge, like the
    // windows' title-bar buttons.
    for (const r of [btns.close, btns.del]) {
      c.fillStyle = K3_INK;
      c.fillRect(r.x, r.y, r.w, r.h);
      c.fillStyle = K3_CREAM;
      c.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    }
    // The app's own icons (eye-cross, trash), in whichever icon set is on,
    // so the keys match every other button. Drawn once their SVG is in.
    c.fillStyle = K3_INK;
    k3DrawGlyph(c, 'eye-cross', btns.close);
    k3DrawGlyph(c, 'trash', btns.del);
  }
  c.restore();
}

/* Boards snap while dragged (the K3 standard's snap reach, 8 screen px): to
   the other boards' edges, lined up or touching, so tiles butt together
   without gaps. Alt drags freely. The lines snapped to are kept in world
   px for drawing. */
const boardSnapLines = ref<{x: number | null, y: number | null}>({x: null, y: null});
function snapBoard(id: string, x: number, y: number, free: boolean): {x: number, y: number} {
  const b = store.boards.find(bb => bb.id === id);
  if (!b || free) { boardSnapLines.value = {x: null, y: null}; return {x, y}; }
  const w = b.data.width, h = b.data.height;
  const reach = 8 / zoom.value;
  let bx: {at: number, line: number} | null = null, by: {at: number, line: number} | null = null;
  const take = (cur: typeof bx, at: number, line: number, v: number) =>
    Math.abs(at - v) <= reach && (!cur || Math.abs(at - v) < Math.abs(cur.at - v)) ? {at, line} : cur;
  for (const o of store.boards) {
    if (o.id === id) continue;
    const ow = o.data.width, oh = o.data.height;
    bx = take(bx, o.x, o.x, x);                 // left edges lined up
    bx = take(bx, o.x + ow - w, o.x + ow, x);   // right edges lined up
    bx = take(bx, o.x + ow, o.x + ow, x);       // touching, on its right
    bx = take(bx, o.x - w, o.x, x);             // touching, on its left
    by = take(by, o.y, o.y, y);
    by = take(by, o.y + oh - h, o.y + oh, y);
    by = take(by, o.y + oh, o.y + oh, y);
    by = take(by, o.y - h, o.y, y);
  }
  boardSnapLines.value = {x: bx ? bx.line : null, y: by ? by.line : null};
  return {x: bx ? bx.at : x, y: by ? by.at : y};
}

function drawBoardGuides(): void {
  const g = boardSnapLines.value;
  if (!ctx || (g.x === null && g.y === null)) return;
  ctx.save();
  ctx.strokeStyle = props.k3 ? K3_ACCENT : BOARD_ACTIVE;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  if (g.x !== null) {
    const sx = Math.round(cam.value.x + g.x * zoom.value);
    ctx.moveTo(sx, 0); ctx.lineTo(sx, stageH.value);
  }
  if (g.y !== null) {
    const sy = Math.round(cam.value.y + g.y * zoom.value);
    ctx.moveTo(0, sy); ctx.lineTo(stageW.value, sy);
  }
  ctx.stroke();
  ctx.restore();
}

// The board a dragged piece of art would land on: a thick outline around it.
function drawDropTarget(): void {
  if (!ctx) return;
  drawBoardGuides();
  // Picked boards (Ctrl / Cmd + click) get the same outline.
  for (const id of pickedBoards.value) {
    const pb = store.boards.find(x => x.id === id);
    if (!pb) continue;
    const {x: px, y: py} = boardScreen(pb.x, pb.y);
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = props.k3 ? K3_ACCENT : BOARD_ACTIVE;
    ctx.strokeRect(Math.round(px) + 1.5, Math.round(py) + 1.5, Math.round(pb.data.width * zoom.value) - 3, Math.round(pb.data.height * zoom.value) - 3);
    ctx.restore();
  }
  if (!dropTargetId.value) return;
  const b = store.boards.find(x => x.id === dropTargetId.value);
  if (!b) return;
  const {x: sx, y: sy} = boardScreen(b.x, b.y);
  const bw = b.data.width * zoom.value, bh = b.data.height * zoom.value;
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = props.k3 ? K3_ACCENT : BOARD_ACTIVE;
  ctx.setLineDash(props.k3 ? [] : [6, 4]);
  ctx.strokeRect(Math.round(sx) + 1.5, Math.round(sy) + 1.5, Math.round(bw) - 3, Math.round(bh) - 3);
  ctx.restore();
}

function drawBoardChrome(): void {
  if (!ctx) return;
  drawDropTarget();
  const z = zoom.value;
  for (const b of store.boards) {
    if (props.k3) {
      const {x: kx, y: ky} = boardScreen(b.x, b.y);
      const kactive = b.id === store.activeBoardId && !store.nothingSelected;
      drawK3BoardChrome(b, kx, ky, b.data.width * z, b.data.height * z, kactive);
      if (kactive && b.data.width * z >= 36 && b.data.height * z >= 36 && b.data.width * z < K3_BAR_MIN_W) {
        const hs = 7;
        const kdot = (hx: number, hy: number) => {
          ctx!.fillStyle = K3_CREAM;
          ctx!.strokeStyle = K3_INK;
          ctx!.lineWidth = 2;
          ctx!.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
          ctx!.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
        };
        const kbw = b.data.width * z, kbh = b.data.height * z;
        kdot(kx + kbw, ky + kbh);
        kdot(kx + kbw, ky + kbh / 2);
        kdot(kx + kbw / 2, ky + kbh);
      }
      continue;
    }
    const w = b.data.width, h = b.data.height;
    const {x: sx, y: sy} = boardScreen(b.x, b.y);
    const bw = w * z, bh = h * z;
    const active = b.id === store.activeBoardId && !store.nothingSelected;
    if (b.data.meta?.bg?.type !== 'transparent') {
      ctx.strokeStyle = active ? BOARD_ACTIVE : 'rgba(0,0,0,0.35)';
      ctx.lineWidth = active ? 2 : 1;
      const inset = active ? 1 : 0.5;
      ctx.strokeRect(sx + inset, sy + inset, bw - inset * 2, bh - inset * 2);
    }
    if (showBoardChrome.value) {
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = active ? BOARD_ACTIVE : 'rgba(120,120,132,0.95)';
      ctx.textBaseline = 'bottom';
      const label = `${b.data.name || 'Untitled'}  ${w}×${h}`;
      ctx.fillText(label, sx, sy - 5);

      const dr = boardDotRect(b);
      if (dr) {
        const cx = dr.x + dr.w / 2, cy = dr.y + dr.h / 2;
        ctx.fillStyle = active ? BOARD_ACTIVE : 'rgba(120,120,132,0.95)';
        for (const dx of [-4, 0, 4]) {
          ctx.beginPath();
          ctx.arc(cx + dx, cy, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (active && bw >= 36 && bh >= 36) {
      const hs = 7;
      const dot = (hx: number, hy: number) => {
        ctx!.fillStyle = '#ffffff';
        ctx!.strokeStyle = BOARD_ACTIVE;
        ctx!.lineWidth = 1.5;
        ctx!.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
        ctx!.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
      };
      dot(sx + bw, sy + bh);
      dot(sx + bw, sy + bh / 2);
      dot(sx + bw / 2, sy + bh);
    }
  }
}

function drawMarquee(): void {
  if (!ctx || !isMarquee.value) return;
  const z = zoom.value;
  const x0 = Math.min(marqueeStart.value.x, marqueeCur.value.x);
  const y0 = Math.min(marqueeStart.value.y, marqueeCur.value.y);
  const w = Math.abs(marqueeCur.value.x - marqueeStart.value.x);
  const h = Math.abs(marqueeCur.value.y - marqueeStart.value.y);
  const {x: sx, y: sy} = boardScreen(x0, y0);
  const sw = w * z, sh = h * z;
  ctx.save();
  ctx.fillStyle = 'rgba(79,70,229,0.10)';
  ctx.fillRect(sx, sy, sw, sh);
  ctx.strokeStyle = BOARD_ACTIVE;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(sx + 0.5, sy + 0.5, sw, sh);
  ctx.setLineDash([]);
  ctx.font = '600 11px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = BOARD_ACTIVE;
  ctx.fillText(`${Math.round(w)}×${Math.round(h)}`, sx, sy - 4);
  ctx.restore();
}

/* Dimmed layers (Layer.dim) let the ones under them show through while
   drawing. Only on the board: the preview, the saved image and exports use
   the art buffer, at full colour. */
let dimCanvas: HTMLCanvasElement | null = null;
let dimPart: HTMLCanvasElement | null = null;
let dimTurn = -1;
function dimmedArt(): HTMLCanvasElement | null {
  const ed = toRaw(editorData.value);
  const layers = toRaw(ed.layers).map((l: any) => toRaw(l)).filter((l: any) => !l.hidden);
  if (!layers.some((l: any) => l.dim)) return null;
  dimCanvas ??= document.createElement('canvas');
  dimPart ??= document.createElement('canvas');
  const c = dimCanvas.getContext('2d', {willReadFrequently: true});
  if (!c) return null;
  if (dimTurn === artTurn && dimCanvas.width === ed.width && dimCanvas.height === ed.height) return dimCanvas;
  // A stroke changes a few cells: only those are mixed again.
  if (artPatch && dimTurn === artPatch.from && dimCanvas.width === ed.width && dimCanvas.height === ed.height) {
    dimTurn = artTurn;
    for (const key of artPatch.keys) {
      const sep = key.indexOf('_');
      const x = +key.slice(0, sep), y = +key.slice(sep + 1);
      c.clearRect(x, y, 1, 1);
      for (let i = 0; i < layers.length;) {
        let n = i, top: string | undefined;
        for (; n < layers.length && layers[n].dim === layers[i].dim; n++) {
          const v = layers[n].pixels[`${x - layers[n].x}_${y - layers[n].y}`];
          if (v !== undefined && v !== -1) top = ed.colors[v];
        }
        if (top) {
          c.globalAlpha = (layers[i].dim ?? 100) / 100;
          c.fillStyle = top;
          c.fillRect(x, y, 1, 1);
        }
        i = n;
      }
    }
    return dimCanvas;
  }
  dimTurn = artTurn;
  dimCanvas.width = ed.width;
  dimCanvas.height = ed.height;
  for (let i = 0; i < layers.length;) {
    let n = i + 1;
    while (n < layers.length && layers[n].dim === layers[i].dim) n++;
    compositeFrame(dimPart, layers.slice(i, n), ed.width, ed.height, toRaw(ed.colors));
    c.globalAlpha = (layers[i].dim ?? 100) / 100;
    c.drawImage(dimPart, 0, 0);
    i = n;
  }
  return dimCanvas;
}

function drawSeamlessCopies(): void {
  if (!ctx || !store.seamless) return;
  const art = getArtCanvas();
  if (!art) return;
  const w = artW * zoom.value, h = artH * zoom.value;
  const ox = Math.round(artOffset.value.x), oy = Math.round(artOffset.value.y);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    if (!i && !j) continue;
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox + i * w, oy + j * h, w, h);
    ctx.globalAlpha = 0.5;
    ctx.drawImage(art, 0, 0, artW, artH, ox + i * w, oy + j * h, w, h);
  }
  ctx.restore();
}

function drawPixelsShaped(ox: number, oy: number, z: number, data: Uint8ClampedArray): void {
  if (!ctx) return;
  const sw = stageW.value, sh = stageH.value;
  // Only the cells that land on screen. Without this the loop would run over
  // the whole board however little of it is in view.
  const x0 = Math.max(0, Math.floor((0 - ox) / z));
  const x1 = Math.min(artW, Math.ceil((sw - ox) / z));
  const y0 = Math.max(0, Math.floor((0 - oy) / z));
  const y1 = Math.min(artH, Math.ceil((sh - oy) / z));
  if (x1 <= x0 || y1 <= y0) return;

  const bead = cellStyle.value === 'bead';
  // One path per colour. Setting fillStyle per cell is what makes a per-cell
  // loop expensive, and a board holds a few dozen colours at most.
  const paths = new Map<string, Path2D>();
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const off = (y * artW + x) * 4;
      if (data[off + 3] === 0) continue;
      const key = `${data[off]},${data[off + 1]},${data[off + 2]},${data[off + 3]! / 255}`;
      let path = paths.get(key);
      if (!path) { path = new Path2D(); paths.set(key, path); }
      const px = ox + x * z, py = oy + y * z;
      if (bead) {
        const cx = px + z / 2, cy = py + z / 2, r = z / 2 * 0.94, hole = r * 0.32;
        // moveTo before each arc, or the sub-paths join up with a straight
        // line. Outer clockwise and inner counter-clockwise punch the hole.
        path.moveTo(cx + r, cy);
        path.arc(cx, cy, r, 0, Math.PI * 2);
        path.moveTo(cx + hole, cy);
        path.arc(cx, cy, hole, 0, Math.PI * 2, true);
      } else {
        const m = z * 0.2;
        path.moveTo(px + m, py + m);
        path.lineTo(px + z - m, py + z - m);
        path.moveTo(px + z - m, py + m);
        path.lineTo(px + m, py + z - m);
      }
    }
  }
  if (bead) {
    for (const [c, path] of paths) { ctx.fillStyle = `rgba(${c})`; ctx.fill(path); }
  } else {
    ctx.lineWidth = Math.max(1, z * 0.17);
    ctx.lineCap = 'round';
    for (const [c, path] of paths) { ctx.strokeStyle = `rgba(${c})`; ctx.stroke(path); }
  }
}

function drawPixels(): void {
  if (!ctx) return;
  const full = getArtCanvas();
  if (!full || !artImg) return;
  const dimmed = dimmedArt();
  const art = dimmed ?? full;
  const ox = Math.round(artOffset.value.x);
  const oy = Math.round(artOffset.value.y);
  const z = zoom.value;
  ctx.imageSmoothingEnabled = false;
  if (cellStyle.value === 'square') {
    ctx.drawImage(art, 0, 0, artW, artH, ox, oy, artW * z, artH * z);
    return;
  }
  drawPixelsShaped(ox, oy, z, dimmed ? dimmed.getContext('2d')!.getImageData(0, 0, artW, artH).data : artImg.data);
}

/** The outline of a selection that is not a rectangle, along its cells' edges. */
let maskPath: { mask: Set<string>; z: number; path: Path2D } | null = null;
function maskOutline(mask: Set<string>): Path2D {
  if (maskPath?.mask === mask && maskPath.z === zoom.value) return maskPath.path;
  const at: [number, number][] = [];
  let w = 0, h = 0;
  mask.forEach(key => {
    const i = key.indexOf('_'), x = +key.slice(0, i), y = +key.slice(i + 1);
    at.push([x, y]);
    w = Math.max(w, x + 1);
    h = Math.max(h, y + 1);
  });
  const cells = new Uint8Array(w * h);
  for (const [x, y] of at) cells[y * w + x] = 1;
  const path = cellsOutline(cells, w, h);
  maskPath = {mask, z: zoom.value, path};
  return path;
}

/** The edge round the cells that aren't 0, each straight run as one line. */
function cellsOutline(cells: ArrayLike<number>, w: number, h: number): Path2D {
  const z = zoom.value, path = new Path2D();
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && !!cells[y * w + x];
  for (let y = 0; y <= h; y++) for (let x = 0, from = -1; x <= w; x++) {
    const edge = x < w && on(x, y) !== on(x, y - 1);
    if (edge && from < 0) from = x;
    if (!edge && from >= 0) { path.moveTo(from * z, y * z); path.lineTo(x * z, y * z); from = -1; }
  }
  for (let x = 0; x <= w; x++) for (let y = 0, from = -1; y <= h; y++) {
    const edge = y < h && on(x, y) !== on(x - 1, y);
    if (edge && from < 0) from = y;
    if (!edge && from >= 0) { path.moveTo(x * z, from * z); path.lineTo(x * z, y * z); from = -1; }
  }
  return path;
}

function drawSelection(): void {
  if (!ctx) return;
  const ox = artOffset.value.x;
  const oy = artOffset.value.y;
  const {active, mask, minX: maskX, minY: maskY, maxX: maskMaxX, maxY: maskMaxY} = store.selectionState.bounds;
  // Adding to a selection or taking out of it: that one stays in view.
  if (store.selectionState.selecting && selCombine && active) {
    ctx.save();
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.6;
    ctx.translate(ox + maskX * zoom.value, oy + maskY * zoom.value);
    if (mask) ctx.stroke(maskOutline(mask));
    else ctx.strokeRect(0, 0, (maskMaxX - maskX + 1) * zoom.value, (maskMaxY - maskY + 1) * zoom.value);
    ctx.restore();
  }
  if (store.selectionState.selecting && lassoPath.value.length) {
    const z = zoom.value;
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 2;
    ctx.beginPath();
    lassoPath.value.forEach((p, i) => {
      const x = ox + (p.x + 0.5) * z, y = oy + (p.y + 0.5) * z;
      if (i) ctx!.lineTo(x, y);
      else ctx!.moveTo(x, y);
    });
    ctx.stroke();
  } else if (store.liftedShape && active) {
    const {box, at} = store.liftedShape;
    ctx.save();
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 2;
    ctx.lineCap = 'square';
    ctx.translate(ox + box.x * zoom.value, oy + box.y * zoom.value);
    ctx.stroke(cellsOutline(at, box.w, box.h));
    ctx.restore();
  } else if (!store.selectionState.selecting && active && mask) {
    ctx.save();
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 2;
    ctx.lineCap = 'square';
    ctx.translate(ox + maskX * zoom.value, oy + maskY * zoom.value);
    ctx.stroke(maskOutline(mask));
    ctx.restore();
  } else if (store.selectionState.selecting) {
    const minX = Math.min(store.selectionState.start.x, store.selectionState.current.x);
    const maxX = Math.max(store.selectionState.start.x, store.selectionState.current.x);
    const minY = Math.min(store.selectionState.start.y, store.selectionState.current.y);
    const maxY = Math.max(store.selectionState.start.y, store.selectionState.current.y);
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 2;
    ctx.strokeRect(
        ox + minX * zoom.value,
        oy + minY * zoom.value,
        (maxX - minX + 1) * zoom.value,
        (maxY - minY + 1) * zoom.value
    );
  } else if (store.selectionState.bounds.active) {
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 2;
    ctx.strokeRect(
        ox + store.selectionState.bounds.minX * zoom.value,
        oy + store.selectionState.bounds.minY * zoom.value,
        (store.selectionState.bounds.maxX - store.selectionState.bounds.minX + 1) * zoom.value,
        (store.selectionState.bounds.maxY - store.selectionState.bounds.minY + 1) * zoom.value
    );
  }
}

function drawReference(): void {
  if (!ctx || !referenceImage.value || !referenceVisible.value) return;
  const ox = artOffset.value.x;
  const oy = artOffset.value.y;
  const z = zoom.value;
  const w = editorData.value.width;
  const h = editorData.value.height;
  const img = referenceImage.value;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.min((w * z) / iw, (h * z) / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.globalAlpha = referenceOpacity;
  ctx.drawImage(img, ox + (w * z - dw) / 2, oy + (h * z - dh) / 2, dw, dh);
  ctx.globalAlpha = 1;
}

function drawCustomGuides(): void {
  const g: any = editorData.value.meta?.guides;
  if (!ctx || !g || (!g.v?.length && !g.h?.length)) return;
  const z = zoom.value;
  const w = editorData.value.width, h = editorData.value.height;
  const {x: ox, y: oy} = artOffset.value;
  const bw = w * z, bh = h * z;
  if (ox + bw < 0 || oy + bh < 0 || ox > stageW.value || oy > stageH.value) return;
  const d = draggingGuide.value;
  ctx.save();
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  const line = (axis: 'v' | 'h', pos: number, activeLine: boolean) => {
    ctx!.strokeStyle = activeLine ? '#F472B6' : (guideColor.value || '#38BDF8');
    ctx!.beginPath();
    if (axis === 'v') {
      const x = Math.round(ox + pos * z) + 0.5;
      ctx!.moveTo(x, oy);
      ctx!.lineTo(x, oy + bh);
    } else {
      const y = Math.round(oy + pos * z) + 0.5;
      ctx!.moveTo(ox, y);
      ctx!.lineTo(ox + bw, y);
    }
    ctx!.stroke();
  };
  (g.v || []).forEach((pos: number, i: number) => line('v', pos, d?.axis === 'v' && d.index === i));
  (g.h || []).forEach((pos: number, i: number) => line('h', pos, d?.axis === 'h' && d.index === i));
  if (d) {
    const pos = g[d.axis][d.index];
    const label = `${d.axis === 'v' ? 'x' : 'y'} = ${pos}`;
    const lx = d.axis === 'v' ? ox + pos * z + 6 : ox + 6;
    const ly = d.axis === 'h' ? oy + pos * z - 6 : oy + 14;
    ctx.font = '11px system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(lx - 3, ly - 11, tw + 6, 15);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, lx, ly);
  }
  ctx.restore();
}

function drawIsoOverlay(): void {
  if (!ctx) return;
  const path = getIsoPath();
  if (!path) return;
  const w = editorData.value.width;
  const h = editorData.value.height;
  ctx.save();
  ctx.beginPath();
  ctx.rect(artOffset.value.x, artOffset.value.y, w * zoom.value, h * zoom.value);
  ctx.clip();
  ctx.translate(artOffset.value.x, artOffset.value.y);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke(path);
  ctx.restore();
}

function drawBrushPreview(): void {
  if (!ctx || !hoverPos.value) return;
  const tool = store.currentTool;
  if (!SIZED_TOOLS.has(tool) && tool !== 'iso-line') return;
  if (isPanning.value || isShaping.value) return;

  const size = tool === 'iso-line' || (tool === 'shape' && store.shapeFilled && store.shapeKind !== 'line') ? 1 : store.brushSize;
  const offset = Math.floor((size - 1) / 2);
  const z = zoom.value;
  const ox = artOffset.value.x;
  const oy = artOffset.value.y;

  const startX = Math.max(0, hoverPos.value.x - offset);
  const startY = Math.max(0, hoverPos.value.y - offset);
  const endX = Math.min(editorData.value.width, hoverPos.value.x - offset + size);
  const endY = Math.min(editorData.value.height, hoverPos.value.y - offset + size);
  if (endX <= startX || endY <= startY) return;

  const px = ox + startX * z;
  const py = oy + startY * z;
  const w = (endX - startX) * z;
  const h = (endY - startY) * z;

  const isEraser = tool === 'eraser' || store.erasing;
  const currentColor = tool === 'shade' ? undefined : editorData.value.colors[store.currentColorIndex];

  ctx.save();
  if (isEraser) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
  } else if (currentColor) {
    ctx.fillStyle = currentColor;
    ctx.globalAlpha = 0.45;
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  }
  // Shift held: the straight line a Shift + click would paint, from the end
  // of the last stroke (one fill, so overlapping squares don't darken).
  const end = shiftHeld.value && (tool === 'brush' || tool === 'eraser') && !isStarted.value && lastStrokeEnd?.board === store.activeBoardId ? lastStrokeEnd : null;
  if (end) {
    const W = editorData.value.width, H = editorData.value.height;
    ctx.beginPath();
    for (const c of cellsBetween(end.x, end.y, hoverPos.value.x, hoverPos.value.y)) {
      const x0 = Math.max(0, c.c - offset), y0 = Math.max(0, c.r - offset);
      const x1 = Math.min(W, c.c - offset + size), y1 = Math.min(H, c.r - offset + size);
      if (x1 > x0 && y1 > y0) ctx.rect(ox + x0 * z, oy + y0 * z, (x1 - x0) * z, (y1 - y0) * z);
    }
    ctx.fill();
  }
  ctx.fillRect(px, py, w, h);
  ctx.globalAlpha = 1;

  ctx.strokeStyle = isEraser ? 'rgba(239, 68, 68, 0.95)' : 'rgba(0, 0, 0, 0.7)';
  ctx.lineWidth = 1.5;
  if (isEraser) ctx.setLineDash([4, 3]);
  ctx.strokeRect(px + 0.5, py + 0.5, w - 1, h - 1);
  ctx.restore();
}

let stampGhost: HTMLCanvasElement | null = null;
let stampGhostFor: object | null = null;

function stampGhostCanvas(s: NonNullable<typeof store.stampData>): HTMLCanvasElement {
  if (stampGhostFor === s && stampGhost) return stampGhost;
  const c = document.createElement('canvas');
  c.width = s.w;
  c.height = s.h;
  const g = c.getContext('2d')!;
  for (let y = 0; y < s.h; y++) {
    const row = s.cells[y];
    if (!row) continue;
    for (let x = 0; x < s.w; x++) {
      const hex = row[x];
      if (!hex) continue;
      g.fillStyle = hex;
      g.fillRect(x, y, 1, 1);
    }
  }
  stampGhost = c;
  stampGhostFor = s;
  return c;
}

function drawStampPreview(): void {
  if (!ctx || !hoverPos.value) return;
  if (store.currentTool !== 'stamp' || isPanning.value) return;
  const s = store.stampData;
  if (!s) return;

  const z = zoom.value;
  const w = editorData.value.width;
  const h = editorData.value.height;
  // Free: centred on the pointer. On a grid: where the tile will land, and
  // erasing on the square grid, the whole cell that will empty.
  const g = store.brushGrid;
  const cell = g ? store.brushCellAt(hoverPos.value.x, hoverPos.value.y) : null;
  const o = cell ? store.brushOrigin(cell.c, cell.r) : null;
  const left = o ? o.x : hoverPos.value.x - Math.floor((s.w - 1) / 2);
  const top = o ? o.y : hoverPos.value.y - Math.floor((s.h - 1) / 2);
  const px = artOffset.value.x + left * z;
  const py = artOffset.value.y + top * z;
  const erase = store.brushErase;
  const box = erase && g && !g.iso && cell
      ? {x: artOffset.value.x + cell.c * g.w * z, y: artOffset.value.y + cell.r * g.h * z, w: g.w * z, h: g.h * z}
      : {x: px, y: py, w: s.w * z, h: s.h * z};

  ctx.save();
  ctx.beginPath();
  ctx.rect(artOffset.value.x, artOffset.value.y, w * z, h * z);
  ctx.clip();
  if (!erase) {
    ctx.globalAlpha = 0.55;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(stampGhostCanvas(s), 0, 0, s.w, s.h, px, py, s.w * z, s.h * z);
    ctx.globalAlpha = 1;
  }
  // Erasing shows only an outline, in the danger colour.
  ctx.strokeStyle = erase ? 'rgba(220, 38, 38, 0.95)' : 'rgba(0, 0, 0, 0.7)';
  ctx.lineWidth = erase ? 2 : 1.5;
  ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
  ctx.restore();
}

let onionPrevCanvas: HTMLCanvasElement | null = null;
let onionNextCanvas: HTMLCanvasElement | null = null;

function drawOnion(): void {
  if (!ctx) return;
  if (!store.onionSkin || !store.isAnimated || (store.isPlaying && !playbackOnPreview) || isDrawing.value) return;
  const fr = store.frames;
  const cur = store.currentFrameIndex;
  const ox = Math.round(artOffset.value.x);
  const oy = Math.round(artOffset.value.y);
  const z = zoom.value;
  const w = editorData.value.width;
  const h = editorData.value.height;
  const colors = toRaw(editorData.value.colors);

  const ghost = (frame: any, scratch: HTMLCanvasElement, alpha: number, tint: string) => {
    if (!frame) return scratch;
    compositeFrame(scratch, toRaw(frame.layers), w, h, colors);
    const sctx = scratch.getContext('2d');
    if (sctx) {
      sctx.save();
      sctx.globalCompositeOperation = 'source-atop';
      sctx.fillStyle = tint;
      sctx.fillRect(0, 0, w, h);
      sctx.restore();
    }
    ctx!.save();
    ctx!.globalAlpha = alpha;
    ctx!.imageSmoothingEnabled = false;
    ctx!.drawImage(scratch, 0, 0, w, h, ox, oy, w * z, h * z);
    ctx!.restore();
    return scratch;
  };

  if (!onionPrevCanvas) onionPrevCanvas = document.createElement('canvas');
  if (!onionNextCanvas) onionNextCanvas = document.createElement('canvas');
  ghost(fr[cur - 1], onionPrevCanvas, 0.35, 'rgba(255, 70, 70, 0.45)');
  ghost(fr[cur + 1], onionNextCanvas, 0.28, 'rgba(70, 120, 255, 0.45)');
}

function drawEditor() {
  drawDesk();
  drawSeamlessCopies();
  drawInactiveBoards();
  drawBackground();
  drawReference();
  drawOnion();
  drawPixels();
  drawIsoOverlay();
  drawCustomGuides();
  drawBrushPreview();
  drawStampPreview();
  drawSelection();
  drawBoardChrome();
  drawSelHandles();
  drawMarquee();


}

let playbackBuffers: HTMLCanvasElement[] = [];
let playbackTimer: ReturnType<typeof setTimeout> | null = null;
let playbackIndex = 0;
let playbackOnPreview = false;

function buildPlaybackBuffers() {
  const ed = toRaw(editorData.value);
  const colors = toRaw(ed.colors);
  const list = store.frames.length ? store.frames : [{layers: ed.layers}];
  const shared = playbackOnPreview ? toRaw(store.sharedLayers) : [];
  playbackBuffers = (list as any[]).map((f) => {
    const c = document.createElement('canvas');
    compositeFrame(c, [...shared, ...toRaw(f.layers)], ed.width, ed.height, colors);
    return c;
  });
}

let playbackRefreshTimer: ReturnType<typeof setTimeout> | null = null;
function refreshPlaybackBuffer() {
  if (playbackRefreshTimer) clearTimeout(playbackRefreshTimer);
  playbackRefreshTimer = setTimeout(() => {
    playbackRefreshTimer = null;
    const i = Math.max(0, store.currentFrameIndex);
    const f = store.frames[i];
    const buf = playbackBuffers[i];
    if (!f || !buf) return;
    compositeFrame(
        buf,
        [...toRaw(store.sharedLayers), ...toRaw(f.layers)],
        editorData.value.width,
        editorData.value.height,
        toRaw(editorData.value.colors),
    );
  }, 120);
}

function renderPlaybackFrame(i: number) {
  const buf = playbackBuffers[i];
  if (playbackOnPreview) {
    if (!miniMap.value || !miniMapCtx || !buf) return;
    const mmW = miniMap.value.width;
    const mmH = miniMap.value.height;
    miniMapCtx.clearRect(0, 0, mmW, mmH);
    const bg = store.bgConfig;
    if (bg.type === 'solid') {
      miniMapCtx.fillStyle = bg.color;
      miniMapCtx.fillRect(0, 0, mmW, mmH);
    } else if (bg.type === 'art' && bgImage.value) {
      miniMapCtx.drawImage(bgImage.value, 0, 0, mmW, mmH);
    }
    miniMapCtx.imageSmoothingEnabled = false;
    miniMapCtx.drawImage(buf, 0, 0, editorData.value.width, editorData.value.height, 0, 0, mmW, mmH);
    return;
  }
  if (!ctx) return;
  drawDesk();
  drawInactiveBoards();
  drawBackground();
  drawReference();
  if (buf) {
    const ox = Math.round(artOffset.value.x);
    const oy = Math.round(artOffset.value.y);
    const z = zoom.value;
    const w = editorData.value.width;
    const h = editorData.value.height;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, 0, 0, w, h, ox, oy, w * z, h * z);
  }
  drawIsoOverlay();
  drawBoardChrome();
}

let pingpongDir: 1 | -1 = 1;

function playbackRange(): { lo: number; hi: number; dir: 'forward' | 'reverse' | 'pingpong' } {
  const t = store.activeTag;
  if (t && t.from <= t.to && t.to < store.frameCount) return {lo: t.from, hi: t.to, dir: t.direction};
  return {lo: 0, hi: store.frameCount - 1, dir: 'forward'};
}

function playbackNext(cur: number): number | null {
  const {lo, hi, dir} = playbackRange();
  if (hi <= lo) return store.loopAnimation ? lo : null;
  if (dir === 'forward') return cur + 1 > hi ? (store.loopAnimation ? lo : null) : cur + 1;
  if (dir === 'reverse') return cur - 1 < lo ? (store.loopAnimation ? hi : null) : cur - 1;
  let next = cur + pingpongDir;
  if (next > hi) {
    pingpongDir = -1;
    next = cur - 1;
  } else if (next < lo) {
    if (!store.loopAnimation) return null;
    pingpongDir = 1;
    next = cur + 1;
  }
  return Math.max(lo, Math.min(hi, next));
}

function playbackTick() {
  const dur = store.frames[playbackIndex]?.duration ?? Math.round(1000 / store.fps);
  playbackTimer = setTimeout(() => {
    if (!store.isPlaying) return;
    const next = playbackNext(playbackIndex);
    if (next === null) { store.isPlaying = false; return; }
    playbackIndex = next;
    if (!playbackOnPreview) store.currentFrameIndex = next;
    renderPlaybackFrame(next);
    playbackTick();
  }, dur);
}

function startPlayback() {
  if (!store.isAnimated) { store.isPlaying = false; return; }
  playbackOnPreview = !!(miniMap.value && miniMap.value.clientHeight > 0);
  buildPlaybackBuffers();
  const {lo, hi, dir} = playbackRange();
  pingpongDir = 1;
  let start = store.currentFrameIndex;
  if (start < lo || start > hi) start = dir === 'reverse' ? hi : lo;
  playbackIndex = start;
  if (!playbackOnPreview) {
    cancelScheduledDraw();
    store.currentFrameIndex = start;
  }
  renderPlaybackFrame(playbackIndex);
  playbackTick();
}

function stopPlayback() {
  if (playbackTimer) clearTimeout(playbackTimer);
  playbackTimer = null;
  if (playbackRefreshTimer) { clearTimeout(playbackRefreshTimer); playbackRefreshTimer = null; }
  playbackBuffers = [];
  if (playbackOnPreview) {
    playbackOnPreview = false;
    drawMiniMap();
    return;
  }
  store.setActiveFrame(store.currentFrameIndex);
}

watch(() => store.isPlaying, (v) => {
  if (v) startPlayback();
  else stopPlayback();
});

// Preview modes and their options (helper/previews), set in the preview
// settings modal. The board keeps them in meta.preview; previewRev tells a
// mode the art changed.
const previewModes = computed(() => previewModesFor(editorData.value));
const preview = computed(() => previewOf(editorData.value));
const previewMode = computed(() => preview.value.mode);
const previewRev = ref(0);
watch([previewRev, previewChip], () => { if (props.k3) nextTick(drawPreviewChip) });
const showPreviewSettings = ref(false);
let previewSaveTimer: ReturnType<typeof setTimeout> | null = null;
function setPreview(patch: Record<string, any> | null) {
  const meta: any = {...(editorData.value.meta || {})};
  if (patch) meta.preview = {...(meta.preview || {}), ...patch};
  else delete meta.preview;
  editorData.value.meta = meta;
  // Sliders send a stream of changes; one history step for the lot.
  if (previewSaveTimer) clearTimeout(previewSaveTimer);
  previewSaveTimer = setTimeout(() => store.saveState(), 400);
  nextTick(() => { sizeMiniMap(); scheduleMiniMap(); });
}
const previewBgStyle = computed(() => {
  const p = preview.value;
  if (p.mode === 'emote' || p.mode === 'icon') return {};
  if (p.bg === 'color') return {background: p.bgColor};
  if (p.bg === 'checker') return {background: 'repeating-conic-gradient(#d4d4d8 0% 25%, #f4f4f5 0% 50%) 0 0 / 16px 16px'};
  return {};
});

function drawMiniMap() {
  previewRev.value++;
  if (!miniMap.value || !canvas.value || !miniMapCtx) return;
  if (store.isPlaying && playbackOnPreview) return;

  const mmW = miniMap.value.width;
  const mmH = miniMap.value.height;
  const artW = editorData.value.width;
  const artH = editorData.value.height;
  const cellW = mmW / artW;
  const cellH = mmH / artH;

  miniMapCtx.clearRect(0, 0, mmW, mmH);
  const bg = store.bgConfig;
  if (bg.type === 'solid') {
    miniMapCtx.fillStyle = bg.color;
    miniMapCtx.fillRect(0, 0, mmW, mmH);
  } else if (bg.type === 'art' && bgImage.value) {
    miniMapCtx.drawImage(bgImage.value, 0, 0, mmW, mmH);
  }

  const art = getArtCanvas();
  if (art) {
    miniMapCtx.imageSmoothingEnabled = false;
    miniMapCtx.drawImage(art, 0, 0, artW, artH, 0, 0, mmW, mmH);
  }

  const visiblePixelX = (0 - artOffset.value.x) / zoom.value;
  const visiblePixelY = (0 - artOffset.value.y) / zoom.value;
  const visiblePixelW = stageW.value / zoom.value;
  const visiblePixelH = stageH.value / zoom.value;

  const showsEverything = visiblePixelW >= artW && visiblePixelH >= artH;
  if (showsEverything) return;

  const vx = Math.max(0, visiblePixelX) * cellW;
  const vy = Math.max(0, visiblePixelY) * cellH;
  const vw = Math.min(artW - Math.max(0, visiblePixelX), visiblePixelW) * cellW;
  const vh = Math.min(artH - Math.max(0, visiblePixelY), visiblePixelH) * cellH;

  if (vw > 0 && vh > 0) {
    miniMapCtx.strokeStyle = 'red';
    miniMapCtx.lineWidth = 1.5;
    miniMapCtx.strokeRect(vx + 0.5, vy + 0.5, vw - 1, vh - 1);
  }
}

function initCanvas() {
  ctx = canvas.value!.getContext("2d");
  ctx!.imageSmoothingEnabled = false;
  miniMapCtx = miniMap.value!.getContext('2d');
  miniMapCtx!.imageSmoothingEnabled = false;
}

function sizeMiniMap() {
  if (!miniMap.value) return;
  const parentW = miniMap.value.parentElement!.clientWidth;
  const parentH = miniMap.value.parentElement!.clientHeight || parentW;
  const artRatio = editorData.value.width / editorData.value.height;
  if (artRatio >= 1) {
    miniMap.value.width = parentW;
    miniMap.value.height = parentW / artRatio;
  } else {
    miniMap.value.height = parentH;
    miniMap.value.width = parentH * artRatio;
  }
  // Pixel-perfect: a whole number of screen pixels per art pixel.
  if (previewOf(editorData.value).pixelPerfect) {
    const k = Math.max(1, Math.floor(miniMap.value.width / editorData.value.width));
    miniMap.value.width = editorData.value.width * k;
    miniMap.value.height = editorData.value.height * k;
  }
  MINIMAP_SIZE.value = miniMap.value.width;
}

function setupCanvas() {
  updateCanvasSize();
  centerView();
  sizeMiniMap();
  drawEditor();
  drawMiniMap();
}

function importReferenceImage() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      const img = new Image();
      img.onload = () => {
        referenceImage.value = img;
        referenceVisible.value = true;
        trackFeature('reference');
        scheduleDraw();
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

function toggleReference() {
  referenceVisible.value = !referenceVisible.value;
  scheduleDraw();
}

function toggleBoardChrome() {
  showBoardChrome.value = !showBoardChrome.value;
  try { localStorage.setItem('editor_board_chrome', showBoardChrome.value ? '1' : '0'); } catch {  }
  scheduleDraw();
}

function clearReference() {
  referenceImage.value = null;
  scheduleDraw();
}

function onMergeBlock() {
  const res = store.mergeSelectedBlock()
  if (!res) { toast.info(t('c_PXEditor.selectAreaToMerge')); return }
  newSize.value = {width: res.w, height: res.h}
  centerView()
  scheduleDraw()
  toast.success(t('c_PXEditor.mergedCanvasNow', {w: res.w, h: res.h}))
}

function onSelectionToBoard() {
  if (!store.selectionToBoard()) { toast.info(t('c_PXEditor.selectionIsEmpty')); return }
  toast.success(t('c_PXEditor.selectionNowBoard', {w: editorData.value.width, h: editorData.value.height}))
}

const multiSelectLayers = ref(false)
// The agent takes over the right-hand rail; the button lives here, the panel
// is rendered by the page, so the state is shared.
const {open: agentOpen, toggle: toggleAgent} = useAgentPanel()

const selectedLayers = ref<Set<number>>(new Set())

// The floating-selection layer lives in editorData.layers while a selection is
// being moved, but it is not the user's — keep it out of the list while
// holding on to each row's real index, which every action here works from.
// Top of the stack first, like the canvas: the last layer is drawn on top.
const visibleLayers = computed(() => editorData.value.layers
    .map((layer, index) => ({layer, index}))
    .filter(row => !row.layer._virtual)
    .reverse())

// The current layer's row stays in view in a list taller than its window.
watch(() => [store.currentLayerIndex, visibleLayers.value.length], () => nextTick(() => {
  const row = layerList.value?.querySelector('li.active') as HTMLElement | null;
  scrollRowIntoView(row, row?.closest('.widget-body'));
}), {flush: 'post'});

// Reorder by dragging a row; pointer events so it works with touch as well
// as a mouse. The drag starts only once the pointer has moved a few pixels,
// so a plain click still selects the layer.
const layerList = ref<HTMLElement | null>(null)
const layerDrag = ref<{from: number, over: number} | null>(null)
let layerPress: {index: number, y: number, el: HTMLElement, id: number} | null = null

function onLayerGripDown(index: number, e: PointerEvent) {
  layerDragMoved = false
  layerPress = null
  if (e.button !== 0 || visibleLayers.value.length < 2) return
  // The row's buttons and its name being edited keep their own pointer.
  if ((e.target as HTMLElement).closest('button, .editable-text')) return
  layerPress = {index, y: e.clientY, el: e.currentTarget as HTMLElement, id: e.pointerId}
}

function onLayerGripMove(e: PointerEvent) {
  if (layerPress && !layerDrag.value && Math.abs(e.clientY - layerPress.y) > 4) {
    try { layerPress.el.setPointerCapture(layerPress.id) } catch {}
    layerDrag.value = {from: layerPress.index, over: layerPress.index}
  }
  const drag = layerDrag.value
  if (!drag || !layerList.value) return
  const rows = [...layerList.value.children] as HTMLElement[]
  let pos = rows.findIndex(r => e.clientY < r.getBoundingClientRect().bottom)
  if (pos === -1) pos = rows.length - 1
  const row = visibleLayers.value[pos]
  if (row) drag.over = row.index
}

// The click that ends a drag lands on whichever row now sits under the
// pointer; it must not select that row.
let layerDragMoved = false

function onLayerGripClick(e: MouseEvent) {
  if (!layerDragMoved) return
  layerDragMoved = false
  e.stopImmediatePropagation()
}

function onLayerGripCancel() {
  layerPress = null
  layerDrag.value = null
}

function onLayerGripUp() {
  layerPress = null
  const drag = layerDrag.value
  layerDrag.value = null
  layerDragMoved = !!drag && drag.from !== drag.over
  if (!drag || drag.from === drag.over) return
  // Dragging one of several picked layers moves the whole pick, in order.
  if (selectedLayers.value.size >= 2 && selectedLayers.value.has(drag.from)) {
    const pick = [...selectedLayers.value]
    // Land the block so the dragged row sits where it was dropped.
    const before = pick.filter(i => i < drag.from).length
    const n = editorData.value.layers.length
    const to = Math.max(0, Math.min(n - pick.length, drag.over - before))
    selectedLayers.value = new Set(store.moveLayersTo(pick, to))
    scheduleDraw()
    return
  }
  selectedLayers.value = new Set()
  store.moveLayer(drag.from, drag.over)
  scheduleDraw()
}

// Picked layers one step up / down the stack, as a block.
function shiftPickedLayers(dir: 1 | -1) {
  const pick = [...selectedLayers.value].sort((a, b) => a - b)
  if (pick.length < 1) return
  const n = editorData.value.layers.length
  const lo = pick[0]!
  const to = Math.max(0, Math.min(n - pick.length, lo + dir))
  selectedLayers.value = new Set(store.moveLayersTo(pick, to))
  scheduleDraw()
}

function clearLayerPick() {
  selectedLayers.value = new Set()
  multiSelectLayers.value = false
}

function toggleLayerHidden(index: number) {
  store.toggleLayerVisibility(index)
  scheduleDraw()
}

function onLayerClick(index: number, e: MouseEvent) {
  // Ctrl / Cmd + click (or Shift, or the checkmark mode) adds to the pick.
  if (multiSelectLayers.value || e.shiftKey || e.ctrlKey || e.metaKey) {
    const next = new Set(selectedLayers.value)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    selectedLayers.value = next
    store.activateLayer(index)
    return
  }
  if (selectedLayers.value.size) selectedLayers.value = new Set()
  store.activateLayer(index)
}

function toggleLayerMultiSelect() {
  multiSelectLayers.value = !multiSelectLayers.value
  if (!multiSelectLayers.value) selectedLayers.value = new Set()
}

// Merge a row into the one under it in the list, without going through
// multi-select first (users looked for it on the row and never found it).
function mergeLayerDown(index: number, below: number) {
  selectedLayers.value = new Set()
  multiSelectLayers.value = false
  if (!store.mergeLayers([index, below])) return
  scheduleDraw()
  toast.success(t('c_PXEditor.mergedLayers'))
}

function onMergeLayers() {
  if (!store.mergeLayers([...selectedLayers.value])) return
  selectedLayers.value = new Set()
  multiSelectLayers.value = false
  scheduleDraw()
  toast.success(t('c_PXEditor.mergedLayers'))
}

watch([() => editorData.value.layers, () => editorData.value.layers.length, () => store.currentFrameIndex],
    () => { if (selectedLayers.value.size) selectedLayers.value = new Set() })

function onOutline() {
  if (blockedByLock()) return
  if (store.outlineLayer()) scheduleDraw()
  else toast.info(t('c_PXEditor.nothingToOutline'))
}

/* Adjust colors: the art follows the sliders. Leaving the menu, however
   that happens, keeps what is shown as one undo step. */
const NO_TINT = {hue: 0, saturation: 0, lightness: 0}
const TINT_SLIDERS = [['hue', 180], ['saturation', 100], ['lightness', 100]] as const
const tintBy = reactive({...NO_TINT})
const settingsMenu = ref<{ close: () => void } | null>(null)

function openTint() {
  if (store.activeScope === 'selection' && blockedByLock()) return
  settingsView.value = 'tint'
}

function setTint(by: Partial<typeof NO_TINT>) {
  Object.assign(tintBy, by)
  store.tintColors(tintBy.hue, tintBy.saturation, tintBy.lightness)
}

function tintOutside(e: PointerEvent) {
  if (!(e.target as Element | null)?.closest?.('.settings-sub')) store.endTint()
}

watch(() => !!store.tint, on => {
  if (on) return window.addEventListener('pointerdown', tintOutside, true)
  window.removeEventListener('pointerdown', tintOutside, true)
  Object.assign(tintBy, NO_TINT)
})
watch(settingsView, () => store.endTint())
onBeforeUnmount(() => {
  store.endTint()
  window.removeEventListener('pointerdown', tintOutside, true)
})

function onCrop() {
  if (store.crop()) focusActiveBoard()
  else toast.info(t('c_PXEditor.nothingToCrop'))
}

function onCopy(merged = false) {
  const scope = store.copyActiveScope(merged)
  if (scope) toast.success(t('c_PXEditor.copiedScope', {scope: t('common.scope_' + scope)}))
  else toast.info(t('c_PXEditor.nothingToCopy'))
}

function onCut() {
  if (store.nothingSelected || store.activeScope === 'board') { onCopy(); return }
  if (blockedByLock() || !store.copyActiveScope()) return
  store.clearCurrentLayer()
  scheduleDraw()
}

/* Tools with a size, and what the strip under the tools (and the phone's
   "More") offers for the tool in hand. */
const SIZED_TOOLS = new Set(['brush', 'eraser', 'shape', 'shade'])
const showsSizes = computed(() => SIZED_TOOLS.has(store.currentTool)
    && !(store.currentTool === 'shape' && store.shapeFilled && store.shapeKind !== 'line'))

function pickShape(kind: ShapeKind) {
  store.shapeKind = kind
  store.setTool('shape')
}
function pickSelectMode(mode: 'rect' | 'lasso' | 'color') {
  store.selectMode = mode
  store.setTool('select')
}
function editSelection(fn: () => void) {
  if (blockedByLock()) return
  fn()
  scheduleDraw()
}

type ToolOption = { id: string; icon: string; label: string; active?: boolean; run: () => void }
const toolOptions = computed<ToolOption[]>(() => {
  const tool = store.currentTool
  const opt = (id: string, icon: string, key: string, active: boolean | undefined, run: () => void) =>
      ({id, icon, label: t(`c_PXEditor.${key}`), active, run})
  const everywhere = () => opt('everywhere', 'icon-apps', 'everywhere', store.colorEverywhere, () => { store.colorEverywhere = !store.colorEverywhere })
  if (tool === 'brush' || tool === 'eraser') {
    return [opt('clean', 'icon-stairs', 'cleanLine', pixelPerfect.value, toggleCleanLine)]
  }
  if (tool === 'shape' || tool === 'iso-line') {
    const on = (k: string) => tool === 'shape' && store.shapeKind === k
    return [
      opt('line', 'icon-line', 'shapeLine', on('line'), () => pickShape('line')),
      opt('iso', 'icon-rhombus', 'isoLineL', tool === 'iso-line', () => store.setTool('iso-line')),
      opt('rect', 'icon-crop-square', 'shapeRect', on('rect'), () => pickShape('rect')),
      opt('ellipse', 'icon-circle-outline', 'shapeEllipse', on('ellipse'), () => pickShape('ellipse')),
      opt('fill', 'icon-bucket', 'shapeFilled', store.shapeFilled, () => { store.shapeFilled = !store.shapeFilled }),
    ]
  }
  if (tool === 'bucket') {
    const gradient = store.fillMode === 'gradient'
    const list = [
      opt('gradient', 'icon-checkerboard', 'fillGradient', gradient, () => { store.fillMode = gradient ? 'solid' : 'gradient' }),
      everywhere(),
    ]
    if (gradient) list.push(opt('swap', 'icon-swap', 'swapColors', undefined, store.swapColors))
    return list
  }
  if (tool === 'shade') {
    return [
      opt('darker', 'icon-minus', 'shadeDarker', store.shadeDir === -1, () => { store.shadeDir = -1 }),
      opt('lighter', 'icon-plus', 'shadeLighter', store.shadeDir === 1, () => { store.shadeDir = 1 }),
    ]
  }
  if (tool === 'select') {
    const list = [
      opt('rect', 'icon-select', 'selectRect', store.selectMode === 'rect', () => pickSelectMode('rect')),
      opt('lasso', 'icon-lasso', 'selectLasso', store.selectMode === 'lasso', () => pickSelectMode('lasso')),
      opt('color', 'icon-auto-fix', 'selectColor', store.selectMode === 'color', () => pickSelectMode('color')),
      opt('invert', 'icon-swap', 'selectInvert', undefined, () => { store.invertSelection(); scheduleDraw() }),
    ]
    if (store.selectMode === 'color') list.push(everywhere())
    if (store.selectionState.bounds.active) {
      list.push(
          opt('grow', 'icon-plus', 'selectGrow', undefined, () => { store.resizeSelection(1); scheduleDraw() }),
          opt('shrink', 'icon-minus', 'selectShrink', undefined, () => { store.resizeSelection(-1); scheduleDraw() }),
          opt('bigger', 'icon-fullscreen', 'scaleUp', undefined, () => editSelection(() => store.scaleSelection(2))),
          opt('smaller', 'icon-fullscreen-exit', 'scaleDown', undefined, () => editSelection(() => store.scaleSelection(0.5))),
      )
    }
    return list
  }
  return []
})
/* The keys and what they do. Most names are the tools' own tooltips, less the
   shortcut they end in. */
const showShortcuts = ref(false)
const shortcuts = computed(() => {
  const name = (key: string) => t(key).replace(/\s*[(（].*$/, '')
  const p = (key: string) => name(`c_PXEditor.${key}`)
  const m = modK.value, s = shiftK.value, alt = isMacUA.value ? '⌥' : 'Alt+'
  return [
    {title: p('tools'), rows: [
      ['B', p('brush')], ['E', name('c_Palette.eraser')], [t('c_PXEditor.kRightButton'), p('kErase')], ['U', p('shapes')], ['L', p('isoLineL')],
      ['G', name('common.fill')], ['D', p('shade')], ['A', p('artBrush')], ['V', p('move')], ['I', name('c_Palette.eyedropper')],
      [alt + t('c_PXEditor.kClick'), p('kPick')], [s + t('c_PXEditor.kClick'), p('kLine')], ['X', p('kSwap')], ['1–5, [ ]', name('common.brushSize')],
    ]},
    {title: name('common.select'), rows: [
      ['M', p('selectRect')], ['Q', p('selectLasso')], ['W', p('selectColor')], [s + t('c_PXEditor.kDrag'), p('kAdd')], [alt + t('c_PXEditor.kDrag'), p('kSub')], [s + t('c_PXEditor.kHandle'), p('kKeep')],
      [m + 'A', p('kAll')], [m + 'I', p('selectInvert')], [m + 'D', p('deselect')], [m + s + 'D', p('kReselect')], ['← ↑ ↓ →', p('kNudge')],
    ]},
    {title: p('kEdit'), rows: [
      [m + 'Z', name('common.undo')], [m + s + 'Z', p('redo')], [m + 'C', p('kCopy')], [m + s + 'C', p('kCopyAll')], [m + 'X', p('kCut')], [m + 'V', p('paste')],
      [s + 'H', p('flipHorizontally')], [s + 'V', p('flipVertically')], [s + 'O', p('outline')],
    ]},
    {title: name('common.canvas'), rows: [
      ['Space', p('kPan')], [m + '+ / −', `${name('common.zoomIn')} / ${name('common.zoomOut')}`], [m + '0', p('fitAllBoardsInView')], ['Tab', p('hideWindows')],
      ['Enter', p('kPlay')], [', .', p('kFrames')], ['Home, End', p('kFirstLast')],
    ]},
  ]
})

const dimLabel = computed(() => t('c_PXEditor.dimLayer', {n: editorData.value.layers[store.currentLayerIndex]?.dim ?? 100}))

// Copy / move the active scope (selection, layer or board) into another
// board as a new layer at the same spot; the target becomes active.
const otherBoards = computed(() => store.boards.filter(b => b.id !== store.activeBoardId))
function onTransfer(targetId: string | null, move: boolean) {
  const scope = store.activeScope
  const n = store.transferScope(targetId, move)
  settingsView.value = 'main'
  if (!n) { toast.info(t('c_PXEditor.nothingToCopy')); return }
  focusActiveBoard()
  scheduleDraw()
  const name = store.editorData.name || t('common.untitled')
  toast.success(t(move ? 'c_PXEditor.movedScopeTo' : 'c_PXEditor.copiedScopeTo', {scope: t('common.scope_' + scope), name}))
}

function onPaste() {
  const res = store.pasteClipboard()
  if (!res) { toast.info(t('c_PXEditor.clipboardEmpty')); return }
  if (res === 'board') focusActiveBoard()
  scheduleDraw()
  toast.success(res === 'board' ? t('c_PXEditor.pastedAsBoard') : t('c_PXEditor.pastedAsLayer'))
}

function onTrimHidden() {
  const {removed, boards} = store.trimHiddenPixels()
  if (removed) {
    scheduleDraw()
    toast.success(acrossBoards(t('c_PXEditor.removedHiddenPixels', {count: removed}, removed), boards))
  } else {
    toast.info(t('c_PXEditor.nothingToTrim'))
  }
}

function onCleanupColors() {
  const boards = store.cleanupUnusedColors()
  if (boards) {
    scheduleDraw()
    toast.success(acrossBoards(t('c_PXEditor.droppedUnusedColors'), boards))
  } else {
    toast.info(t('c_PXEditor.nothingToCleanUp'))
  }
}

/* With no board selected these run over the whole canvas, so say when more
   than the piece in front of you changed. */
function acrossBoards(text: string, n: number) {
  return n > 1 ? t('c_PXEditor.acrossNBoards', {text, count: n}) : text
}

function exportFile(type: string) {
  if (type === 'png') {
    openPngExport()
    return
  }
  let url: string
  try {
    url = type === 'svg' ? editorDataToSVG(editorData.value) : editorDataToJSON(editorData.value)
  } catch (e) {
    console.error(e)
    exportFailed(type, e)
    return
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = `SimplePixelArt.${type}`;
  a.click();
  track('export', {format: type, placement: 'editor'});
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast.success(t('c_PXEditor.exportedAs', {type: type.toUpperCase()}))
  afterExport()
}

function openPngExport() {
  showPngModal.value = true
}

const {openFeedback} = useFeedback()

// Asks once, after the first export that worked: by then there is something
// to rate. Remembered in localStorage, so a cleared browser may ask again.
function afterExport() {
  exportedThisVisit = true
  sendToolUsage('export')
  try {
    if (localStorage.getItem('feedback_asked')) return
    localStorage.setItem('feedback_asked', '1')
  } catch {
    return
  }
  setTimeout(() => openFeedback('export'), 2500)
}

// People who draw and leave without exporting never saw the export prompt,
// and they are the ones it would tell us most about. Ask them once too (one
// key per question, so having seen one does not hide the other), when they
// leave the editor for another page having drawn something.
let drewThisVisit = false;
let exportedThisVisit = false;
onBeforeUnmount(() => {
  sendToolUsage('leave')
  if (!drewThisVisit || exportedThisVisit) return
  try {
    if (localStorage.getItem('feedback_asked') || localStorage.getItem('feedback_leave_asked')) return
    localStorage.setItem('feedback_leave_asked', '1')
  } catch {
    return
  }
  setTimeout(() => openFeedback('leave'), 600)
})

// How people use the editor, in two events GA can afford. `first_draw` fires
// once per visit, on the first stroke that lays pixels, so "opened the editor
// but never drew" is countable (new_canvas only covers the 10% who made one).
// Tool use is tallied locally and sent as one `tool_usage` when the visit
// ends or the work goes out (export, publish), never per stroke.
const PLACES_PIXELS = new Set(['brush', 'bucket', 'stamp', 'iso-line', 'shape']);
const importedBoards = new Set<string>();
let firstDrawSent = false;
let toolCounts: Record<string, number> = {};
let strokeCount = 0;

function noteStroke(tool: string) {
  if (!tool) return;
  toolCounts[tool] = (toolCounts[tool] || 0) + 1;
  strokeCount++;
  if (firstDrawSent || !PLACES_PIXELS.has(tool)) return;
  firstDrawSent = true;
  // Read before this stroke lands: the pixels are not on the board yet.
  const source = importedBoards.has(store.activeBoardId) ? 'import'
      : editorData.value.template ? 'remix'
          : store.isBlank() ? 'blank' : 'existing';
  track('first_draw', {tool, width: editorData.value.width, height: editorData.value.height, placement: source});
}

// "brush:40,bucket:3", busiest first, cut at GA's 100-character limit on a
// whole entry so no tool is sent half-named.
function sendToolUsage(trigger: string) {
  if (!strokeCount) return;
  let tools = '';
  for (const [k, n] of Object.entries(toolCounts).sort((a, b) => b[1] - a[1])) {
    const part = (tools ? ',' : '') + `${k}:${n}`;
    if (tools.length + part.length > 100) break;
    tools += part;
  }
  track('tool_usage', {tools, strokes: strokeCount, trigger});
  toolCounts = {};
  strokeCount = 0;
}

function exportFailed(format: string, e: unknown) {
  track('export_failed', {format, reason: failReason(e), message: failMessage(e)})
  toast.error(t('c_PXEditor.exportFailed'))
}

// The art at 1x for the export studio, which frames and scales it.
function editorArtCanvas(): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas')
  c.width = editorData.value.width
  c.height = editorData.value.height
  drawThumbnail(c, editorData.value, 1)
  return Promise.resolve(c)
}

const exportSlug = computed(() =>
    editorData.value.id_string
    || (editorData.value.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    || 'simplepixelart')

function animationFrames() {
  const fr = store.frames.length
      ? store.frames
      : [{id: 'f0', layers: editorData.value.layers, duration: 100}];
  return toRaw(fr).map((f: any) => ({id: f.id, duration: f.duration, layers: toRaw(f.layers)}));
}

async function exportGif() {
  track('export', {format: 'gif', placement: 'editor'});
  try {
    const {framesToGif} = await import('~/helper/anim-export');
    const cfg = store.bgConfig;
    const bgColor = cfg.type === 'solid' ? cfg.color : '#FFFFFF';
    const bytes = await framesToGif(
        animationFrames(),
        editorData.value.width,
        editorData.value.height,
        toRaw(editorData.value.colors),
        {fps: store.fps, loop: store.loopAnimation, bgColor, shared: toRaw(store.sharedLayers)},
    );
    downloadBlob(new Blob([bytes], {type: 'image/gif'}), `${editorData.value.name || 'SimplePixelArt'}.gif`);
    toast.success(t('c_PXEditor.exportedGif'));
    afterExport();
  } catch (e) {
    console.error(e);
    track('export_failed', {format: 'gif', reason: failReason(e), message: failMessage(e)});
    toast.error(t('c_PXEditor.gifExportFailed'));
  }
}

async function exportSpritesheet() {
  track('export', {format: 'spritesheet', placement: 'editor'});
  try {
    const {framesToSpritesheet} = await import('~/helper/anim-export');
    const sheet = framesToSpritesheet(
        animationFrames(),
        editorData.value.width,
        editorData.value.height,
        toRaw(editorData.value.colors),
        undefined,
        toRaw(store.sharedLayers),
    );
    sheet.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${editorData.value.name || 'SimplePixelArt'}-spritesheet.png`);
    });
    toast.success(t('c_PXEditor.exportedSpritesheet'));
    afterExport();
  } catch (e) {
    console.error(e);
    track('export_failed', {format: 'spritesheet', reason: failReason(e), message: failMessage(e)});
    toast.error(t('c_PXEditor.spritesheetExportFailed'));
  }
}

async function exportGame() {
  track('export', {format: 'game', placement: 'editor'});
  try {
    const {framesToSpritesheet, framesToAsepriteJSON} = await import('~/helper/anim-export');
    const name = editorData.value.name || 'SimplePixelArt';
    const frames = animationFrames();
    const sheet = framesToSpritesheet(
        frames,
        editorData.value.width,
        editorData.value.height,
        toRaw(editorData.value.colors),
        1,
        toRaw(store.sharedLayers),
    );
    const json = framesToAsepriteJSON(frames, editorData.value.width, editorData.value.height, {
      name,
      image: `${name}-sheet.png`,
      fps: store.fps,
      scale: 1,
      tags: toRaw(store.tags),
    });
    sheet.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${name}-sheet.png`);
      setTimeout(() => {
        downloadBlob(new Blob([json], {type: 'application/json'}), `${name}-sheet.json`);
      }, 300);
    });
    toast.success(t('c_PXEditor.exportedGame'));
    afterExport();
  } catch (e) {
    console.error(e);
    track('export_failed', {format: 'game', reason: failReason(e), message: failMessage(e)});
    toast.error(t('c_PXEditor.gameExportFailed'));
  }
}

// The URL names the board on screen, and nothing when that board has not been
// saved yet: a stale ?id= made a reload open some other piece. Off while a
// new canvas is being set up, which loads the last piece only to save it.
let followIdInUrl = true
watch(
    // The slug too: the first publish renames an untitled-… slug.
    () => [editorData.value.id, editorData.value.id_string],
    () => {
      if (!followIdInUrl) return
      const idStr = editorData.value.id_string
      if (idStr && route.query.id !== idStr) {
        router.replace({query: {id: idStr}}).catch(() => {})
      } else if (!idStr) {
        // Even when the URL has no id yet: a replace towards the previous
        // board may still be in flight, and a newer navigation cancels it.
        const q = {...route.query}; delete q.id
        router.replace({query: q}).catch(() => {})
      }
    },
)

let stageInited = false;

const stageWrap = computed(() => canvas.value?.parentElement ?? null);
useSettledResize(stageWrap, () => {
  readCovered();
  updateCanvasSize();
  if (!stageInited) {
    stageInited = true;
    centerView();
  } else {
    if (isWindowsApp()) refit();
    keepBandInReach();
  }
  scheduleDraw();
  scheduleMiniMap();
});
// The panels move only when they are laid out: not while a window is dragged.
if (k3desk) watch(() => {
  const p = k3desk.places.animation;
  // Folded, its chip follows the height of the tools: no reason to fit again.
  return p && !p.moved && !p.sized ? (p.folded ? 'chip' : `${p.y} ${p.w}`) : '';
}, () => { if (isWindowsApp()) setTimeout(refit, 50); });

onMounted(async () => {
  // Read it once: the flag is stripped from the URL below, and route.query is
  // reactive, so later checks would see it gone.
  const isNewCanvas = route.query.new === 'true';
  try { coarsePointer.value = window.matchMedia('(pointer: coarse)').matches; } catch {  }
  try { showBoardChrome.value = localStorage.getItem('editor_board_chrome') !== '0'; } catch {  }
  try {
    const cs = localStorage.getItem('editor_cell_style');
    if (cs === 'square' || cs === 'x' || cs === 'bead') cellStyle.value = cs;
  } catch {  }
  try {
    const d = JSON.parse(localStorage.getItem('workspace_desk') || 'null');
    if (d) {
      if (typeof d.bg === 'string' && /^#[0-9a-fA-F]{6}$/.test(d.bg)) deskBg.value = d.bg;
      if (typeof d.grid === 'boolean') deskGrid.value = d.grid;
      if (d.style === 'solid' || d.style === 'dashed' || d.style === 'dots') deskGridStyle.value = d.style;
      if (d.shape === 'square' || d.shape === 'iso') deskGridShape.value = d.shape;
      if (typeof d.color === 'string' && (d.color === '' || /^#[0-9a-fA-F]{6}$/.test(d.color))) deskGridColor.value = d.color;
      if (d.cell && Number.isFinite(d.cell.width) && Number.isFinite(d.cell.height)) {
        deskGridCell.value = {
          width: Math.max(1, Math.min(64, Math.round(d.cell.width))),
          height: Math.max(1, Math.min(64, Math.round(d.cell.height))),
        };
      }
      const hexOk = (v: any) => typeof v === 'string' && (v === '' || /^#[0-9a-fA-F]{6}$/.test(v));
      // Saved here before the look moved onto each board: now the fallback
      // for boards that have none.
      if (d.checker) {
        if (Number.isFinite(d.checker.size)) boardLookFallback.size = Math.max(1, Math.min(64, Math.round(d.checker.size)));
        if (hexOk(d.checker.a)) boardLookFallback.a = d.checker.a;
        if (hexOk(d.checker.b)) boardLookFallback.b = d.checker.b;
      }
      if (d.guides && hexOk(d.guides.color)) boardLookFallback.guide = d.guides.color;
    }
  } catch {  }
  initCanvas()
  if (route.query.tileset) {
    await loadTilesetBoards(String(route.query.tileset))
  } else if (isNewCanvas) {
    // A new canvas is one more board beside the ones already open, not a
    // replacement for the workspace: the other boards used to vanish from
    // the canvas, saved but out of sight. An empty board already on screen
    // is the new canvas, so pressing New twice does not stack blanks.
    followIdInUrl = false
    await store.load(undefined)
    if (!store.isBlank()) {
      try {
        await store.saveNow()
      } catch (e) {
        console.warn('Failed to save current work before adding a board:', e)
      }
      store.addBoard()
    }
    // ?w=&h= sizes the new canvas, so a link such as "open a 16×16 canvas"
    // lands on that grid instead of the default one.
    const w = Number(route.query.w), h = Number(route.query.h)
    if (Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0) {
      store.resize({width: clampDim(w), height: clampDim(h)})
    }
    // new=true is a one-shot command, like palette and colors below — drop it
    // once acted on. Left in the URL every reload would add another empty
    // board. The URL follows the board again only after this lands, or its
    // replace (still carrying new=true) would cancel this one.
    const q = {...route.query}; delete q.new; delete q.id; delete q.w; delete q.h
    await router.replace({query: q}).catch(() => {})
    followIdInUrl = true
  } else {
    await store.load(route.query.id?.toString(), route.query.edit === '1')
    if (props.preset && !route.query.id && store.isBlank()) applyPreset(props.preset)
  }
  if (route.query.ai) {
    navigateTo(localePath(`/generator?prompt=${encodeURIComponent(String(route.query.ai).slice(0, 300))}`))
    return
  }
  // A tileset page sent us here to draw with its tiles: the art brush picks
  // the set up itself once it shows (StampPicker reads ?stamp).
  if (route.query.stamp && !isWindowsApp()) store.setTool('stamp')
  if (route.query.palette) {
    try {
      const pal = await useNativeFetch<any>(`/coloring/palettes/${route.query.palette}/`)
      if (pal?.colors?.length) {
        store.applyPalette(pal.colors, 'replace', pal.id)
        trackFeature('palette')
      }
    } catch (e) {  }
    const q = {...route.query}; delete q.palette
    router.replace({query: q}).catch(() => {})
  }
  if (route.query.colors) {
    const list = route.query.colors.toString().split(',')
        .map(c => '#' + c.replace(/[^0-9a-fA-F]/g, '').slice(0, 6).toUpperCase())
        .filter(c => c.length === 7)
    if (list.length) store.applyPalette(list, 'replace')
    const q = {...route.query}; delete q.colors
    router.replace({query: q}).catch(() => {})
  }
  setupCanvas()
  // Come back to the view the visitor left: pan and zoom. The URL carries the
  // active art's ?id once it is saved, which used to skip this on every
  // reload. The camera is in desk space, so it holds for the whole
  // workspace; only if the active board ends up wholly off screen (an art
  // opened from elsewhere) is it brought into view.
  if (!isNewCanvas) {
    try {
      const sc = JSON.parse(localStorage.getItem('workspace_camera') || 'null');
      if (sc?.fit) {
        // Left on a view the Windows app fitted: fit it to this window, which
        // in a site tab is another size.
        stageInited = true;
        fitAllBoards();
      } else if (sc && isFinite(sc.z) && isFinite(sc.x) && isFinite(sc.y)) {
        cam.value = {x: sc.x, y: sc.y};
        zoom.value = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, sc.z));
        stageInited = true;
        camRestored = true;
        const b = activeBoard.value;
        if (b) {
          const {x: bx, y: by} = boardScreen(b.x, b.y);
          const bw = b.data.width * zoom.value, bh = b.data.height * zoom.value;
          if (bx + bw < 0 || by + bh < 0 || bx > stageW.value || by > stageH.value) focusActiveBoard();
        }
        // The window may be smaller than when it was left; the panels are placed by then.
        setTimeout(() => { keepBandInReach(); scheduleDraw(); scheduleMiniMap(); }, 300);
        scheduleDraw();
        scheduleMiniMap();
      }
    } catch {  }
  }
  setupKeyListeners()
  handover.start()
  // Board bands are drawn with the pixel face: draw again once it is in.
  if (props.k3) document.fonts?.load(K3_BAND_FONT).then(() => { k3NameCache.clear(); scheduleDraw() }).catch(() => {})

  hasPreviousScreen.value = !!(window.history.state && window.history.state.back);
  isMacUA.value = /Mac|iPhone|iPad/.test(navigator.platform);

  if (typeof requestAnimationFrame !== 'undefined') {
    requestAnimationFrame(() => {
      canvasReady.value = true
      if (!editorBoot.value) return
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : 0) - fsBootAt
      const wait = Math.max(0, FS_BOOT_MIN_MS - elapsed)
      if (wait > 0) setTimeout(() => { editorBoot.value = false }, wait)
      else editorBoot.value = false
    })
  } else {
    canvasReady.value = true
    editorBoot.value = false
  }
  newSize.value = {
    width: editorData.value.width,
    height: editorData.value.height
  }
})

// Leaving, or opening another piece in place: store what is still waiting
// first. Unmounting resets the editor, and a save that fired after that
// would store the blank canvas instead of the last strokes.
const flushBeforeLeave = () => store.flush().catch(() => {})
onBeforeRouteLeave(flushBeforeLeave)
onBeforeRouteUpdate(flushBeforeLeave)

onUnmounted(() => {
  store.hoverCell = null;
  if (drawRafId !== null) cancelAnimationFrame(drawRafId);
  if (miniMapRafId !== null) cancelAnimationFrame(miniMapRafId);
  if (playbackTimer) clearTimeout(playbackTimer);
  // A pan or zoom still waiting for its debounced save is written now:
  // leaving within 400ms of it used to drop it, and the editor reopened on
  // the view before.
  if (wheelSnapTimer) { clearTimeout(wheelSnapTimer); wheelSnapTimer = null; }
  if (camSaveTimer) {
    clearTimeout(camSaveTimer);
    try {
      saveCamera();
    } catch {  }
  }
  window.removeEventListener('mousemove', doResizeBoard);
  window.removeEventListener('mouseup', endResizeFromWindow);
  window.removeEventListener('mousemove', doGuideDrag);
  window.removeEventListener('mouseup', endGuideDrag);
  endOutsideDrag();
  store.isPlaying = false
  store.resetEditorData()
  clearListeners()
  if (typeof document !== 'undefined') document.documentElement.classList.remove('editor-fullscreen')
})

watch(() => store.drawTurn, () => {
  if (store.isPlaying) {
    if (!playbackOnPreview) return
    refreshPlaybackBuffer()
  }
  scheduleDraw()
  scheduleMiniMap()
})

watch(() => store.boardsRev, () => {
  scheduleDraw()
  scheduleMiniMap()
})

watch([deskBg, deskGrid, deskGridStyle, deskGridShape, deskGridColor, deskGridCell], () => {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('workspace_desk', JSON.stringify({
        bg: deskBg.value, grid: deskGrid.value, style: deskGridStyle.value,
        shape: deskGridShape.value, color: deskGridColor.value, cell: deskGridCell.value,
        checker: {size: boardLookFallback.size, a: boardLookFallback.a, b: boardLookFallback.b},
        guides: {color: boardLookFallback.guide},
      }));
    } catch {  }
  }
  boardBuffers.clear();
  scheduleDraw();
});

let camSaveTimer: ReturnType<typeof setTimeout> | null = null;
watch([cam, zoom], () => {
  if (typeof window === 'undefined') return;
  if (camSaveTimer) clearTimeout(camSaveTimer);
  camSaveTimer = setTimeout(() => {
    try {
      saveCamera();
    } catch {  }
  }, 400);
}, {deep: true});

watch(() => store.onionSkin, () => scheduleDraw())
/* The board chrome reads this, and the canvas is painted imperatively, so
   it has to be told. Every path that selects or deselects goes through the
   flag, which is cheaper than remembering to redraw at each of them. */
watch(() => store.nothingSelected, () => scheduleDraw())

let restoringHistory = false;

function doUndo() {
  restoringHistory = true;
  store.undo();
  nextTick(() => { restoringHistory = false; });
}

function doRedo() {
  restoringHistory = true;
  store.redo();
  nextTick(() => { restoringHistory = false; });
}

/* Phone dock (k3 only; CSS shows it below 768px, where the Tools and
   Colours windows are hidden): one row of colours, one row of labelled
   tools, the rarer tools behind "More". Eraser here is the transparent
   swatch (as the E key), so Brush brings back the colour it replaced. */
const dockMore = ref(false)
let dockLastColor = 0
const PAINT_TOOLS = ['brush', 'iso-line', 'shape', 'bucket', 'stamp']
// Pixels are markRaw, so isBlank() alone is not reactive: read it again on
// every step saved (history is a new array each time), undo/redo and board
// switch.
const boardBlank = computed(() => {
  void store.history; void store.historyIndex; void store.activeBoardId
  return store.isBlank()
})
// Nothing asks before the first stroke: the size, palette and reference wait
// behind this button on a blank board, gone once something is drawn. Not on a
// landing page's preset (it has set the board up) nor when opening a piece.
const boardSetup = computed(() =>
    !props.preset && !route.query.id && canvasReady.value && boardBlank.value)
// The first time it shows, fit again so the art doesn't lie under it.
watch(boardSetup, on => {
  if (on && !camRestored && !store.canUndo && !isDrawing.value) nextTick(fitAllBoards)
}, {once: true})
function openGenerator() {
  track('generator_open', {placement: 'editor', blank: boardBlank.value})
  navigateTo(localePath({path: '/generator', query: {from: 'editor'}}))
}
const DRAWS_LINES = new Set(['brush', 'iso-line', 'shape'])
function dockBrush() {
  if (store.currentColorIndex < 0) store.useColor(Math.min(dockLastColor, Math.max(0, editorData.value.colors.length - 1)))
  store.setTool('brush')
}
function dockEraser() {
  if (store.currentColorIndex >= 0) dockLastColor = store.currentColorIndex
  if (!DRAWS_LINES.has(store.currentTool)) store.setTool('brush')
  store.useColor(-1)
}
function dockPickColor(i: number) {
  store.useColor(i)
  if (!PAINT_TOOLS.includes(store.currentTool)) store.setTool('brush')
}
function dockAddColor() {
  paletteRef.value?.addColor()
  store.useColor(editorData.value.colors.length - 1)
  if (!PAINT_TOOLS.includes(store.currentTool)) store.setTool('brush')
  // The new swatch is black: open the colour editor on it straight away.
  nextTick(() => dockColorInput.value?.click())
}
const dockColorInput = ref<HTMLInputElement | null>(null)
// Desktop: Add selects the new (black) swatch and opens the colour editor
// on it, as the phone dock does -- it used to leave a black duplicate the
// visitor had to find and then edit through Edit mode.
const curColorInput = ref<HTMLInputElement | null>(null)
function addColourAndEdit() {
  paletteRef.value?.addColor()
  store.useColor(editorData.value.colors.length - 1)
  nextTick(() => curColorInput.value?.click())
}
let dockColorTimer: ReturnType<typeof setTimeout> | null = null
// The colour in hand picks the colour to draw with next; it does not repaint
// the art. Pixels point at palette slots, so editing a slot that is already
// on the canvas recoloured every pixel in it ("changing a palette colour
// changes the whole picture", ru). The first change of an opened picker
// copies such a slot to a new swatch and edits that; recolouring the art
// stays in the palette's Edit mode.
let forkReady = false
let forkToldOnce = false
function onColorPickerOpen() {
  forkReady = true
}
function onDockColor(e: Event) {
  const v = (e.target as HTMLInputElement).value
  let i = store.currentColorIndex
  if (!v || i < 0) return
  if (forkReady) {
    forkReady = false
    if ((store.colorUsage()[i] ?? 0) > 0) {
      editorData.value.colors.push(editorData.value.colors[i]!)
      i = editorData.value.colors.length - 1
      store.useColor(i)
      if (!forkToldOnce) {
        forkToldOnce = true
        toast.info(t('c_PXEditor.colorForked'))
      }
    }
  }
  editorData.value.colors[i] = v.toUpperCase()
  if (dockColorTimer) clearTimeout(dockColorTimer)
  dockColorTimer = setTimeout(() => store.saveState(), 300)
}
function dockRun(fn: () => void) {
  fn()
  dockMore.value = false
}
const dockTools = computed(() => {
  const tool = store.currentTool
  const erasing = store.currentColorIndex < 0
  return [
    {id: 'brush', icon: 'icon-tool-pencil', label: 'c_PXEditor.brush', active: tool === 'brush' && !erasing, run: dockBrush},
    {id: 'eraser', icon: 'icon-tool-eraser', label: 'c_Palette.eraser', active: DRAWS_LINES.has(tool) && erasing, run: dockEraser},
    {id: 'fill', icon: 'icon-tool-fill', label: 'common.fill', active: tool === 'bucket', run: () => store.setTool('bucket')},
    {id: 'pick', icon: 'icon-tool-picker', label: 'c_PXEditor.mdockPick', active: tool === 'picker', run: () => store.setTool(tool === 'picker' ? 'brush' : 'picker')},
    {id: 'undo', icon: 'icon-tool-undo', label: 'common.undo', disabled: !store.canUndo, run: doUndo},
    {id: 'redo', icon: 'icon-tool-redo', label: 'c_PXEditor.redo', disabled: !store.canRedo, run: doRedo},
    {id: 'more', icon: 'icon-tool-more', label: 'c_PXEditor.mdockMore', active: dockMore.value || ['move', 'select', 'stamp', 'shape', 'iso-line', 'shade'].includes(tool), run: () => { dockMore.value = !dockMore.value }},
  ]
})
// Keep the colour in hand in view on the strip (eyedropper, keyboard).
const dockStrip = ref<HTMLElement | null>(null)
watch(() => store.currentColorIndex, (i) => {
  const w = dockStrip.value
  const el = w?.querySelector(`[data-ci="${i}"]`) as HTMLElement | null
  if (!w || !el) return
  if (el.offsetLeft < w.scrollLeft) w.scrollLeft = el.offsetLeft
  else if (el.offsetLeft + el.offsetWidth > w.scrollLeft + w.clientWidth) w.scrollLeft = el.offsetLeft + el.offsetWidth - w.clientWidth
})

// Boards added from inside the store — the agent's "new board", paste as a
// board, a file import — make the new board active without touching the
// camera, which the store cannot reach. Without this the board went active
// off-screen: the rail, preview and layer thumbnails showed its art while the
// canvas still showed the board we came from. Only move when it is actually
// out of view, so a board drawn on the canvas stays exactly where it was put.
watch(() => store.boardAddedRev, () => {
  nextTick(() => { if (!activeBoardInView()) fitAllBoards(); });
});

let lastActiveBoardId = '';
watch(
    () => [store.activeBoardId, `${editorData.value.width}x${editorData.value.height}`] as const,
    ([id]) => {
      const switched = id !== lastActiveBoardId;
      lastActiveBoardId = id;
      newSize.value = {width: editorData.value.width, height: editorData.value.height};
      if (switched || isResizingBoard.value || restoringHistory) { sizeMiniMap(); scheduleDraw(); scheduleMiniMap(); return; }
      setupCanvas();
    }
);

</script>

<template>
  <div ref="editorRoot" class="editor" data-pxeditor :style="{'--editor-width': EDITOR_SIZE + 'px','--editor-minimap-size': MINIMAP_SIZE + 'px'}">

    <Teleport to="#k3-head" :disabled="!k3 || isFullscreen || !k3Mounted">
    <div class="editor-toolbar">
      <div class="toolbar-start">
        <ui-tooltip class="fs-only web-only" :text="hasPreviousScreen ? $t('common.back') : $t('common.home')">
          <button class="toolbar-btn" :aria-label="hasPreviousScreen ? $t('common.back') : $t('common.home')" @click="goBack">
            <span class="icon" :class="hasPreviousScreen ? 'icon-angle-left' : 'icon-home'"/>
          </button>
        </ui-tooltip>
        <ui-dropdown-menu :label="$t('common.file')">
          <ui-tooltip :text="$t('c_PXEditor.file')">
            <button class="toolbar-btn" :aria-label="$t('c_PXEditor.file')"><span class="icon icon-file"/></button>
          </ui-tooltip>
          <template #menu>
            <div class="file-menu">
              <button class="file-menu-item" @click="openOnboarding">
                <span class="icon icon-rocket"/><span>{{ $t('common.getStarted') }}</span>
              </button>
              <div class="file-menu-sep"/>
              <button class="file-menu-item" @click="store.resetEditorData">
                <span class="icon icon-plus"/><span>{{ $t('c_PXEditor.newCanvas') }}</span>
              </button>
              <div class="file-menu-sep"/>
              <button class="file-menu-item" @click="onAddBoard(16)">
                <span class="icon icon-square"/><span>{{ $t('c_PXEditor.newBoard') }}</span>
              </button>
              <button class="file-menu-item" @click="openArtPicker">
                <span class="icon icon-workspace"/><span>{{ $t('c_PXEditor.loadBoard') }}</span>
              </button>
              <button class="file-menu-item web-only" @click="openBasePicker">
                <span class="icon icon-stamp"/><span>{{ $t('c_PXEditor.startFromBase') }}</span>
              </button>
              <button class="file-menu-item web-only" @click="openGenerator">
                <span class="icon icon-auto-fix"/><span>{{ $t('c_CommandPalette.generateWithAi') }}</span>
              </button>
              <div class="file-menu-sep"/>
              <button class="file-menu-item" @click="onImportFiles">
                <span class="icon icon-upload"/><span>{{ $t('c_PXEditor.importFiles') }}</span>
              </button>
              <button class="file-menu-item" @click="store.insertImage()">
                <span class="icon icon-image"/><span>{{ $t('c_PXEditor.insertImage') }}</span>
              </button>
              <button class="file-menu-item" @click="showStripImport = true">
                <span class="icon icon-filmstrip"/><span>{{ $t('common.importSpriteStrip') }}</span>
              </button>
              <div class="file-menu-sep"/>
              <button class="file-menu-item" @click="exportFile('png')">
                <span class="icon icon-download"/><span>{{ $t('common.downloadPng') }}</span>
              </button>
              <button class="file-menu-item" @click="exportFile('svg')">
                <span class="icon icon-download"/><span>{{ $t('c_PXEditor.downloadSvg') }}</span>
              </button>
              <button class="file-menu-item" @click="exportFile('json')">
                <span class="icon icon-download"/><span>{{ $t('c_PXEditor.downloadJson') }}</span>
              </button>
              <template v-if="store.isAnimated">
                <div class="file-menu-sep"/>
                <button class="file-menu-item" @click="exportGif">
                  <span class="icon icon-download"/><span>{{ $t('c_PXEditor.downloadGifAnimated') }}</span>
                </button>
                <button class="file-menu-item" @click="exportSpritesheet">
                  <span class="icon icon-download"/><span>{{ $t('c_PXEditor.downloadSpritesheet') }}</span>
                </button>
                <button class="file-menu-item" @click="exportGame" :title="$t('c_PXEditor.1SpritesheetAsepriteFormatJsonDura')">
                  <span class="icon icon-download"/><span>{{ $t('c_PXEditor.exportForGameSheetJson') }}</span>
                </button>
              </template>
              <div class="file-menu-sep"/>
              <button class="file-menu-item" @click="openFeedback('menu')">
                <span class="icon icon-chat"/><span>{{ $t('c_Feedback.title') }}</span>
              </button>
            </div>
          </template>
        </ui-dropdown-menu>
        <ui-dropdown-menu ref="settingsMenu" :label="$t('common.settings')" class="settings-dd" @close="store.endTint()">
          <ui-tooltip :text="$t('c_PXEditor.settings')">
            <button class="toolbar-btn" :aria-label="$t('common.settings')" @click="settingsView = 'main'"><span class="icon icon-cog"/></button>
          </ui-tooltip>
          <template #menu>

            <div v-if="settingsView === 'main'" class="file-menu" @click.stop>
              <button class="file-menu-item" @click="openResize">
                <span class="icon icon-ruler"/><span>{{ $t('c_PXEditor.resizeCanvas') }}</span><span class="icon icon-angle-right settings-chev"/>
              </button>
              <button class="file-menu-item" @click="openBgPicker">
                <span class="icon icon-image"/><span>{{ $t('common.background') }}</span><span class="icon icon-angle-right settings-chev"/>
              </button>
              <button class="file-menu-item" @click="settingsView = 'canvas'">
                <span class="icon icon-grid"/><span>{{ $t('common.canvas') }}</span><span class="icon icon-angle-right settings-chev"/>
              </button>
              <button class="file-menu-item" @click="settingsView = 'board'">
                <span class="icon icon-square"/><span>{{ $t('c_PXEditor.board') }}</span><span class="icon icon-angle-right settings-chev"/>
              </button>
              <button class="file-menu-item" @click="toggleBoardChrome">
                <span class="icon" :class="showBoardChrome ? 'icon-eye-cross' : 'icon-eye'"/>
                <span>{{ showBoardChrome ? $t('c_PXEditor.hideBoardLabels') : $t('c_PXEditor.showBoardLabels') }}</span>
              </button>
              <button v-if="k3" class="file-menu-item" :title="`${$t('c_PXEditor.hideWindows')} (Tab)`" @click="panelsHidden = !panelsHidden">
                <span class="icon" :class="panelsHidden ? 'icon-eye' : 'icon-eye-cross'"/>
                <span>{{ panelsHidden ? $t('c_PXEditor.showWindows') : $t('c_PXEditor.hideWindows') }}</span>
                <span class="text-2xs text-muted settings-chev">Tab</span>
              </button>
              <button class="file-menu-item" @click="showShortcuts = true">
                <span class="icon icon-info"/><span>{{ $t('c_PXEditor.shortcuts') }}</span><span class="text-2xs text-muted settings-chev">?</span>
              </button>
              <button v-if="k3" class="file-menu-item" @click="k3desk?.resetLayout()">
                <span class="icon icon-window-maximize"/><span>{{ $t('c_PXEditor.resetWindowLayout') }}</span>
              </button>
              <button class="file-menu-item" @click="settingsView = 'cell'">
                <span class="icon icon-circle-outline"/><span>{{ $t('c_PXEditor.cellStyle') }}</span><span class="icon icon-angle-right settings-chev"/>
              </button>
              <div class="file-menu-sep"/>
              <button class="file-menu-item" @click="importReferenceImage">
                <span class="icon icon-upload"/>
                <span>{{ referenceImage ? $t('c_PXEditor.replaceReferenceImage') : $t('c_PXEditor.addReferenceImage') }}</span>
              </button>
              <button v-if="referenceImage" class="file-menu-item" @click="toggleReference">
                <span class="icon" :class="referenceVisible ? 'icon-eye-cross' : 'icon-eye'"/>
                <span>{{ referenceVisible ? $t('c_PXEditor.hideReference') : $t('c_PXEditor.showReference') }}</span>
              </button>
              <button v-if="referenceImage" class="file-menu-item" @click="clearReference">
                <span class="icon icon-trash"/>
                <span>{{ $t('c_PXEditor.removeReference') }}</span>
              </button>
              <div class="file-menu-sep"/>
              <button class="file-menu-item" :title="`${$t('c_PXEditor.copiesTheScope', {scope: $t('common.scope_' + store.activeScope)})} (${modK}C)`" @click="onCopy()">
                <span class="icon icon-content-copy"/>
                <span>{{ $t('c_PXEditor.copyScope', {scope: $t('common.scope_' + store.activeScope)}) }}</span>
              </button>
              <button v-if="store.clipboard" class="file-menu-item" :title="`${$t('c_PXEditor.paste')} (${modK}V)`" @click="onPaste">
                <span class="icon icon-content-paste"/>
                <span>{{ store.clipboard.kind === 'board' ? $t('c_PXEditor.pasteAsNewBoard') : $t('c_PXEditor.pasteAsNewLayer') }}</span>
              </button>
              <template v-if="!store.nothingSelected">
                <button class="file-menu-item" @click="settingsView = 'copyTo'">
                  <span class="icon icon-content-copy"/>
                  <span>{{ $t('c_PXEditor.copyScopeToBoard', {scope: $t('common.scope_' + store.activeScope)}) }}</span>
                  <span class="icon icon-angle-right settings-chev"/>
                </button>
                <button class="file-menu-item" @click="settingsView = 'moveTo'">
                  <span class="icon icon-move"/>
                  <span>{{ $t('c_PXEditor.moveScopeToBoard', {scope: $t('common.scope_' + store.activeScope)}) }}</span>
                  <span class="icon icon-angle-right settings-chev"/>
                </button>
              </template>
              <div class="file-menu-sep"/>
              <button class="file-menu-item" @click="openTint">
                <span class="icon icon-contrast"/><span>{{ $t('c_PXEditor.adjustColors') }}</span><span class="icon icon-angle-right settings-chev"/>
              </button>
              <button class="file-menu-item" :title="$t('c_PXEditor.outlineTip')" @click="onOutline">
                <span class="icon icon-crop-square"/><span>{{ $t('c_PXEditor.outline') }}</span><span class="text-2xs text-muted settings-chev">{{ shiftK }}O</span>
              </button>
              <button class="file-menu-item" @click="onCrop">
                <span class="icon icon-crop"/><span>{{ $t(store.activeScope === 'selection' ? 'c_PXEditor.cropToSelection' : 'c_PXEditor.cropToArt') }}</span>
              </button>
              <button class="file-menu-item" @click="blockedByLock() || store.clearCurrentLayer()">
                <span class="icon icon-broom"/>
                <span>{{ $t('c_PXEditor.clearCurrentLayer') }}</span>
              </button>
              <button class="file-menu-item" @click="onCleanupColors">
                <span class="icon icon-palette-swatch-outline"/>
                <span>{{ $t('c_PXEditor.cleanupUnusedColors') }}</span>
              </button>
              <button class="file-menu-item" :title="$t('c_PXEditor.removePixelsStrandedOutsideTheCanv')" @click="onTrimHidden">
                <span class="icon icon-crop"/>
                <span>{{ $t('c_PXEditor.trimHiddenPixels') }}</span>
              </button>
              <div class="file-menu-sep"/>
              <button class="file-menu-item file-menu-danger" @click="showDeleteConfirm = true">
                <span class="icon icon-trash"/>
                <span>{{ $t('c_PXEditor.deleteThisArt') }}</span>
              </button>
            </div>

            <div v-else-if="settingsView === 'cell'" class="file-menu settings-sub" @click.stop>
              <button class="settings-back" @click="settingsView = 'main'"><span class="icon icon-angle-left"/><span>{{ $t('c_PXEditor.cellStyle') }}</span></button>
              <div class="settings-body">
                <div class="cv-field">
                  <label class="cv-label">{{ $t('c_PXEditor.howAPixelIsDrawn') }}</label>
                  <div class="cv-opts cols-3">
                    <button
                        v-for="st in CELL_STYLES"
                        :key="st.id"
                        class="cv-opt"
                        :class="{ active: cellStyle === st.id }"
                        @click="cellStyle = st.id"
                    >
                      <span class="icon" :class="st.icon"/>
                      <span>{{ st.label }}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div v-else-if="settingsView === 'tint'" class="file-menu settings-sub" @click.stop @keydown.ctrl.z.prevent.stop="setTint(NO_TINT)" @keydown.meta.z.prevent.stop="setTint(NO_TINT)">
              <button class="settings-back" @click="settingsView = 'main'"><span class="icon icon-angle-left"/><span>{{ $t('c_PXEditor.adjustColors') }}</span></button>
              <div class="settings-body">
                <p class="tint-hint">{{ $t(store.activeScope !== 'selection' ? 'c_PXEditor.adjustBoard' : store.allFrames ? 'c_PXEditor.adjustSelectionFrames' : 'c_PXEditor.adjustSelection') }}</p>
                <div v-for="[key, max] in TINT_SLIDERS" :key="key" class="slider-row">
                  <label :for="'tint-' + key"><span>{{ $t('c_PXEditor.' + key) }}</span><span>{{ tintBy[key] > 0 ? '+' : '' }}{{ tintBy[key] }}</span></label>
                  <input :id="'tint-' + key" type="range" :min="-max" :max="max" :value="tintBy[key]" @input="setTint({[key]: +($event.target as HTMLInputElement).value})" @keydown.up.stop @keydown.down.stop @keydown.home.stop @keydown.end.stop>
                </div>
                <div class="resize-fields">
                  <button class="btn wide" :disabled="!tintBy.hue && !tintBy.saturation && !tintBy.lightness" @click="setTint(NO_TINT)">{{ $t('c_PreviewSettings.reset') }}</button>
                  <button class="btn primary wide" @click="settingsMenu?.close()">{{ $t('common.done') }}</button>
                </div>
              </div>
            </div>

            <div v-else-if="settingsView === 'resize'" class="file-menu settings-sub" @click.stop>
              <button class="settings-back" @click="settingsView = 'main'"><span class="icon icon-angle-left"/><span>{{ $t('c_PXEditor.resizeCanvas') }}</span></button>
              <div class="settings-body">
                <div class="onb-field">
                  <label class="onb-label">{{ $t('c_PXEditor.presets') }}</label>
                  <div class="onb-chips">
                    <button v-for="s in SIZE_PRESETS" :key="s" class="onb-chip" :class="{ active: newSize.width === s && newSize.height === s }" @click="setResizePreset(s)">{{ s }}×{{ s }}</button>
                  </div>
                </div>
                <div class="onb-field">
                  <label class="onb-label">{{ $t('c_PXEditor.customSize') }}</label>
                  <div class="resize-fields">
                    <label class="resize-field">
                      <span class="resize-field-label">{{ $t('c_PXEditor.width') }}</span>
                      <input class="resize-input wide" type="number" min="1" max="128" :value="newSize.width" @input="onResizeWidth(($event.target as HTMLInputElement).value)" @keydown.enter="applyResize">
                    </label>
                    <button type="button" class="resize-link" :class="{ active: linkResize }" :aria-pressed="linkResize" :title="linkResize ? $t('c_PXEditor.aspectLocked') : $t('c_PXEditor.lockAspect')" @click="linkResize = !linkResize"><span class="icon icon-link"/></button>
                    <label class="resize-field">
                      <span class="resize-field-label">{{ $t('common.height') }}</span>
                      <input class="resize-input wide" type="number" min="1" max="128" :value="newSize.height" @input="onResizeHeight(($event.target as HTMLInputElement).value)" @keydown.enter="applyResize">
                    </label>
                  </div>
                </div>
                <div class="onb-field">
                  <label class="onb-label">{{ $t('c_PXEditor.anchor') }}</label>
                  <div class="anchor-grid" role="radiogroup" :aria-label="$t('c_PXEditor.anchor')">
                    <button
                        v-for="i in 9"
                        :key="i"
                        type="button"
                        role="radio"
                        class="onb-chip"
                        :class="{ active: resizeAnchor === i - 1 }"
                        :aria-checked="resizeAnchor === i - 1"
                        :aria-label="$t('c_PXEditor.anchorCell', {col: (i - 1) % 3 + 1, row: Math.ceil(i / 3)})"
                        @click="resizeAnchor = i - 1"
                    />
                  </div>
                </div>
                <p v-if="resizeShrinks" class="resize-warn">{{ $t('c_PXEditor.resizeShrinkWarn', {w: editorData.width, h: editorData.height}) }}</p>
                <button class="btn primary wide" @click="applyResize">{{ $t('c_PXEditor.resizeTo', {w: clampDim(newSize.width), h: clampDim(newSize.height)}) }}</button>
              </div>
            </div>

            <div v-else-if="settingsView === 'bg'" class="file-menu settings-sub" @click.stop>
              <button class="settings-back" @click="settingsView = 'main'"><span class="icon icon-angle-left"/><span>{{ $t('common.background') }}</span></button>
              <div class="settings-body">
                <div class="bg-tabs">
                  <button class="bg-tab" :class="{active: store.bgConfig.type === 'none'}" @click="applyBgNone(); settingsView = 'main'">
                    <span class="bg-tab-preview bg-tab-preview-checker" aria-hidden="true"/><span>{{ $t('c_PXEditor.default') }}</span>
                  </button>
                  <button class="bg-tab" :class="{active: store.bgConfig.type === 'transparent'}" @click="applyBgTransparent(); settingsView = 'main'">
                    <span class="bg-tab-preview bg-tab-preview-none" aria-hidden="true"/><span>{{ $t('common.transparent') }}</span>
                  </button>
                  <button class="bg-tab" :class="{active: bgTab === 'solid'}" @click="bgTab = 'solid'; applyBgSolid()">
                    <span class="bg-tab-preview" :style="{background: bgSolidColor}" aria-hidden="true"/><span>{{ $t('c_PXEditor.solid') }}</span>
                  </button>
                  <button class="bg-tab" :class="{active: bgTab === 'art'}" :disabled="!auth.isLogged" :title="auth.isLogged ? $t('c_PXEditor.useOneOfYourArts') : $t('c_PXEditor.loginRequired')" @click="bgTab = 'art'; auth.isLogged && !myArtsLoaded && loadMyArts()">
                    <span class="bg-tab-preview bg-tab-preview-art" aria-hidden="true"/><span>{{ $t('c_PXEditor.myArt') }}</span>
                  </button>
                </div>
                <div v-if="bgTab === 'solid'" class="bg-tab-body">
                  <label class="bg-color-row">
                    <input type="color" v-model="bgSolidColor" class="bg-color-input" @input="applyBgSolid()">
                    <span class="bg-color-hex">{{ bgSolidColor.toUpperCase() }}</span>
                  </label>
                  <div class="bg-color-presets">
                    <button v-for="c in ['#FFFFFF','#000000','#F5F5F5','#FFE4B5','#B0E0E6','#1A1033','#0F380F','#2A0D4D']" :key="c" class="bg-color-preset" :style="{background: c}" :title="c" @click="bgSolidColor = c; applyBgSolid()"/>
                  </div>
                </div>
                <div v-else-if="bgTab === 'art'" class="bg-tab-body">
                  <div v-if="loadingMyArts" class="bg-art-grid no-scrollbar">
                    <div v-for="i in 6" :key="i" class="skeleton skeleton-square bg-art-thumb"/>
                  </div>
                  <div v-else-if="!myArts.length" class="bg-empty"><p>{{ $t('c_PXEditor.youHavenTPublishedAnyArt') }}</p></div>
                  <div v-else class="bg-art-grid no-scrollbar">
                    <button v-for="art in myArts" :key="art.id" class="bg-art-thumb" :class="{active: store.bgConfig.artId === art.id}" :title="art.name" @click="applyBgArt(art); settingsView = 'main'">
                      <img v-if="!failedBgThumb[art.id]" :src="art.thumb" :alt="art.name" loading="lazy" @error="failedBgThumb[art.id] = true">
                      <span v-else class="bg-art-thumb-empty"><span class="icon icon-image"/></span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div v-else-if="settingsView === 'canvas'" class="file-menu settings-sub" @click.stop>
              <button class="settings-back" @click="settingsView = 'main'"><span class="icon icon-angle-left"/><span>{{ $t('common.canvas') }}</span></button>
              <div class="settings-body">
                <div class="cv-field">
                  <label class="cv-label">{{ $t('common.background') }}</label>
                  <div class="cv-opts cols-3">
                    <button class="cv-opt" :class="{ active: deskBg.toLowerCase() === DESK_BG.dark }" @click="deskBg = DESK_BG.dark">
                      <span class="desk-sw" :style="{ background: DESK_BG.dark }"/><span>{{ $t('common.dark') }}</span>
                    </button>
                    <button class="cv-opt" :class="{ active: deskBg.toLowerCase() === DESK_BG.light }" @click="deskBg = DESK_BG.light">
                      <span class="desk-sw" :style="{ background: DESK_BG.light }"/><span>{{ $t('common.light') }}</span>
                    </button>
                    <label class="cv-opt cv-swatch" :class="{ active: isCustomDeskBg }">
                      <span class="desk-sw" :style="{ background: deskBg }"/><span>{{ $t('c_PXEditor.custom') }}</span>
                      <input type="color" class="cv-swatch-input" :value="deskBg" @input="deskBg = ($event.target as HTMLInputElement).value">
                    </label>
                  </div>
                </div>
                <div class="cv-field">
                  <label class="cv-label">{{ $t('c_PXEditor.deskGrid') }}</label>
                  <div class="cv-opts cols-2">
                    <button class="cv-opt" :class="{ active: !deskGrid }" @click="deskGrid = false">{{ $t('common.off') }}</button>
                    <button class="cv-opt" :class="{ active: deskGrid }" @click="deskGrid = true">{{ $t('common.on') }}</button>
                  </div>
                </div>
                <template v-if="deskGrid">
                  <div class="cv-field">
                    <label class="cv-label">{{ $t('common.gridType') }}</label>
                    <div class="cv-opts cols-2">
                      <button class="cv-opt" :class="{ active: deskGridShape === 'square' }" @click="deskGridShape = 'square'">{{ $t('common.square') }}</button>
                      <button class="cv-opt" :class="{ active: deskGridShape === 'iso' }" @click="deskGridShape = 'iso'">{{ $t('common.isometric') }}</button>
                    </div>
                  </div>
                  <div class="cv-field">
                    <label class="cv-label">{{ $t('c_PXEditor.gridCell') }}</label>
                    <div class="resize-fields">
                      <label class="resize-field">
                        <span class="resize-field-label">{{ $t('c_PXEditor.width') }}</span>
                        <input class="resize-input wide" type="number" min="1" max="64" :value="deskGridCell.width" @input="setDeskCell('width', ($event.target as HTMLInputElement).value)">
                      </label>
                      <label class="resize-field">
                        <span class="resize-field-label">{{ $t('common.height') }}</span>
                        <input class="resize-input wide" type="number" min="1" max="64" :value="deskGridCell.height" @input="setDeskCell('height', ($event.target as HTMLInputElement).value)">
                      </label>
                    </div>
                  </div>
                  <div class="cv-field">
                    <label class="cv-label">{{ $t('common.lineStyle') }}</label>
                    <div class="cv-opts cols-3">
                      <button v-for="st in (['solid','dashed','dots'] as const)" :key="st" class="cv-opt cv-cap" :class="{ active: deskGridStyle === st }" @click="deskGridStyle = st">{{ st }}</button>
                    </div>
                  </div>
                  <div class="cv-field">
                    <label class="cv-label">{{ $t('c_PXEditor.lineColor') }}</label>
                    <div class="cv-opts cols-2">
                      <button class="cv-opt" :class="{ active: !deskGridColor }" @click="deskGridColor = ''">{{ $t('common.auto') }}</button>
                      <label class="cv-opt cv-swatch" :class="{ active: !!deskGridColor }">
                        <span class="desk-sw" :style="{ background: deskGridColor || '#888' }"/><span>{{ $t('c_PXEditor.custom') }}</span>
                        <input type="color" class="cv-swatch-input" :value="deskGridColor || '#888888'" @input="deskGridColor = ($event.target as HTMLInputElement).value">
                      </label>
                    </div>
                  </div>
                </template>

              </div>
            </div>

            <div v-else-if="settingsView === 'copyTo' || settingsView === 'moveTo'" class="file-menu settings-sub" @click.stop>
              <button class="settings-back" @click="settingsView = 'main'">
                <span class="icon icon-angle-left"/>
                <span>{{ $t(settingsView === 'moveTo' ? 'c_PXEditor.moveScopeToBoard' : 'c_PXEditor.copyScopeToBoard', {scope: $t('common.scope_' + store.activeScope)}) }}</span>
              </button>
              <button v-for="b in otherBoards" :key="b.id" class="file-menu-item" @click="onTransfer(b.id, settingsView === 'moveTo')">
                <span class="icon icon-square"/>
                <span>{{ b.data.name || $t('common.untitled') }}</span>
                <span class="text-2xs text-muted settings-chev">{{ b.data.width }}×{{ b.data.height }}</span>
              </button>
              <div v-if="otherBoards.length" class="file-menu-sep"/>
              <button class="file-menu-item" @click="onTransfer(null, settingsView === 'moveTo')">
                <span class="icon icon-plus"/>
                <span>{{ $t('c_PXEditor.newBoard') }}</span>
                <span class="text-2xs text-muted settings-chev">{{ editorData.width }}×{{ editorData.height }}</span>
              </button>
            </div>
            <div v-else-if="settingsView === 'board'" class="file-menu settings-sub" @click.stop>
              <button class="settings-back" @click="settingsView = 'main'"><span class="icon icon-angle-left"/><span>{{ $t('c_PXEditor.board') }}</span></button>
              <div class="settings-body">

                <div class="cv-field">
                  <label class="cv-label">{{ $t('c_PXEditor.gridMode') }}</label>
                  <div class="cv-opts cols-3">
                    <button
                        v-for="m in (['square','iso','off'] as const)"
                        :key="m"
                        class="cv-opt cv-cap"
                        :class="{ active: (editorData.meta?.iso?.mode ?? 'square') === m }"
                        @click="store.setGridMode(m); scheduleDraw()"
                    >{{ m === 'iso' ? 'isometric' : m }}</button>
                  </div>
                </div>
                <div v-if="(editorData.meta?.iso?.mode ?? 'square') === 'iso'" class="cv-field">
                  <label class="cv-label">{{ $t('c_PXEditor.isoCellSize') }}</label>
                  <div class="resize-fields">
                    <label class="resize-field">
                      <span class="resize-field-label">{{ $t('c_PXEditor.width') }}</span>
                      <input
                          class="resize-input wide" type="number" min="1" max="32"
                          :value="(editorData.meta?.iso?.cell ?? { width: 2, height: 1 }).width"
                          @change="store.setGridCell(($event.target as HTMLInputElement).value, (editorData.meta?.iso?.cell ?? { width: 2, height: 1 }).height); scheduleDraw()"
                      >
                    </label>
                    <label class="resize-field">
                      <span class="resize-field-label">{{ $t('common.height') }}</span>
                      <input
                          class="resize-input wide" type="number" min="1" max="32"
                          :value="(editorData.meta?.iso?.cell ?? { width: 2, height: 1 }).height"
                          @change="store.setGridCell((editorData.meta?.iso?.cell ?? { width: 2, height: 1 }).width, ($event.target as HTMLInputElement).value); scheduleDraw()"
                      >
                    </label>
                  </div>
                </div>

                <div class="cv-field">
                  <label class="cv-label">{{ $t('c_PXEditor.boardGridSize') }}</label>
                  <div class="cv-opts cols-4">
                    <button v-for="n in [1, 2, 4, 8]" :key="n" class="cv-opt" :class="{ active: checkerSize === n }" @click="setCheckerSize(n)">{{ n }}</button>
                  </div>
                  <div class="resize-fields">
                    <label class="resize-field">
                      <span class="resize-field-label">{{ $t('c_PXEditor.customPx') }}</span>
                      <input class="resize-input wide" type="number" min="1" max="64" :value="checkerSize" @input="setCheckerSize(($event.target as HTMLInputElement).value)">
                    </label>
                  </div>
                </div>
                <div class="cv-field">
                  <label class="cv-label">{{ $t('c_PXEditor.boardGridColors') }}</label>
                  <div class="cv-opts cols-3">
                    <button class="cv-opt" :class="{ active: !checkerA && !checkerB }" @click="checkerA = ''; checkerB = ''">{{ $t('c_PXEditor.default') }}</button>
                    <label class="cv-opt cv-swatch">
                      <span class="desk-sw" :style="{ background: checkerA || '#ffffff' }"/><span>A</span>
                      <input type="color" class="cv-swatch-input" :value="checkerA || '#ffffff'" @input="checkerA = ($event.target as HTMLInputElement).value">
                    </label>
                    <label class="cv-opt cv-swatch">
                      <span class="desk-sw" :style="{ background: checkerB || '#cccccc' }"/><span>B</span>
                      <input type="color" class="cv-swatch-input" :value="checkerB || '#cccccc'" @input="checkerB = ($event.target as HTMLInputElement).value">
                    </label>
                  </div>
                </div>

                <div class="cv-field">
                  <label class="cv-label">{{ $t('c_PXEditor.guides') }} <template v-if="guideCount">({{ guideCount }})</template></label>
                  <div class="cv-opts cols-2">
                    <button class="cv-opt" :title="$t('c_PXEditor.addAVerticalGuideLine')" @click="addGuide('v')">{{ $t('c_PXEditor.vertical') }}</button>
                    <button class="cv-opt" :title="$t('c_PXEditor.addAHorizontalGuideLine')" @click="addGuide('h')">{{ $t('c_PXEditor.horizontal') }}</button>
                  </div>
                  <div class="cv-opts cols-3" style="margin-top: 4px">
                    <button class="cv-opt" :title="$t('c_PXEditor.addCentreCrossGuides')" @click="addGuidePreset('center')">{{ $t('c_PXEditor.center') }}</button>
                    <button class="cv-opt" :title="$t('c_PXEditor.addRuleOfThirdsGuides')" @click="addGuidePreset('thirds')">{{ $t('c_PXEditor.thirds') }}</button>
                    <button class="cv-opt" :disabled="!guideCount" @click="clearGuides">{{ $t('c_PXEditor.clear') }}</button>
                  </div>
                  <p class="cv-hint" v-html="$t('c_PXEditor.dragALineWithTheSelect')"/>
                </div>
                <div class="cv-field">
                  <label class="cv-label">{{ $t('c_PXEditor.guideColor') }}</label>
                  <div class="cv-opts cols-2">
                    <button class="cv-opt" :class="{ active: !guideColor }" @click="guideColor = ''">{{ $t('common.auto') }}</button>
                    <label class="cv-opt cv-swatch" :class="{ active: !!guideColor }">
                      <span class="desk-sw" :style="{ background: guideColor || '#38BDF8' }"/><span>{{ $t('c_PXEditor.custom') }}</span>
                      <input type="color" class="cv-swatch-input" :value="guideColor || '#38BDF8'" @input="guideColor = ($event.target as HTMLInputElement).value">
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </ui-dropdown-menu>

        <div class="toolbar-sep web-only"/>
        <ui-tooltip class="web-only" :text="$t('c_PXEditor.agentAskForAChangeIn')">
          <button
              type="button"
              class="toolbar-btn"
              :class="{active: agentOpen}"
              :aria-pressed="agentOpen"
              :aria-label="$t('common.agent')"
              @click="toggleAgent"
          >
            <span class="icon icon-auto-fix"/>
          </button>
        </ui-tooltip>
      </div>
      <div class="toolbar-main no-scrollbar">
      <div class="toolbar-group">
        <ui-tooltip :text="`${$t('common.undo')} (${modK}Z)`">
          <button class="toolbar-btn" :aria-label="$t('common.undo')" :disabled="!store.canUndo" @click="doUndo()"><span class="icon icon-undo"/></button>
        </ui-tooltip>
        <ui-tooltip :text="`${$t('common.redo')} (${modK}${shiftK}Z)`">
          <button class="toolbar-btn" :aria-label="$t('c_PXEditor.redo')" :disabled="!store.canRedo" @click="doRedo()"><span class="icon icon-redo"/></button>
        </ui-tooltip>
      </div>
      <div class="toolbar-sep"/>
      <div class="toolbar-group">
        <ui-tooltip :text="`${$t('common.zoomOut')} (${modK}-)`">
          <button class="toolbar-btn" :aria-label="$t('common.zoomOut')" @click="zoomOut"><span class="icon icon-zoom-out"/></button>
        </ui-tooltip>
        <ui-tooltip :text="`${$t('common.zoomIn')} (${modK}=)`">
          <button class="toolbar-btn" :aria-label="$t('common.zoomIn')" @click="zoomIn"><span class="icon icon-zoom-in"/></button>
        </ui-tooltip>
        <ui-tooltip :text="`${$t('c_PXEditor.fitAllBoardsInView')} (${modK}0)`">
          <button class="toolbar-btn" @click="fitAllBoards"><span class="fit-label">{{ $t('common.fit') }}</span></button>
        </ui-tooltip>
        <ui-tooltip :text="$t('c_PXEditor.zoomLevelClickFor100')">
          <button class="toolbar-btn zoom-readout" :aria-label="$t('c_PXEditor.resetZoomTo100')" @click="zoomTo100">{{ Math.round(zoom * 100) }}%</button>
        </ui-tooltip>
      </div>
      <div class="toolbar-fs">
        <ui-dropdown-menu class="fs-hide" position="right" :label="$t('common.fullscreen')">
          <ui-tooltip :text="$t('c_PXEditor.fullscreen')">
            <button class="toolbar-btn" :aria-label="$t('c_PXEditor.fullscreen')"><span class="icon icon-fullscreen"/></button>
          </ui-tooltip>
          <template #menu>
            <div class="file-menu">
              <button class="file-menu-item" @click="enterOsFullscreen">
                <span class="icon icon-fullscreen"/><span>{{ $t('c_PXEditor.fullscreen') }}</span>
              </button>
              <button class="file-menu-item web-only" @click="enterWindowFullscreen">
                <span class="icon icon-window-maximize"/><span>{{ $t('c_PXEditor.fullscreenInWindow') }}</span>
              </button>
            </div>
          </template>
        </ui-dropdown-menu>
        <ui-tooltip class="fs-only" :text="$t('c_PXEditor.exitFullscreenEsc')">
          <button class="toolbar-btn" :aria-label="$t('c_PXEditor.exitFullscreen')" @click="exitFullscreen"><span class="icon icon-fullscreen-exit"/></button>
        </ui-tooltip>
      </div>
      </div>
      <div class="toolbar-end">
        <ui-tooltip v-if="boardBlank" class="web-only" :text="$t('c_PXEditor.generateTip')">
          <button class="publish-toolbar-btn tm-publish tm-ghost" :aria-label="$t('c_CommandPalette.generateWithAi')" @click="openGenerator">
            <span class="icon icon-auto-fix"/>
            <span class="tm-publish-label">{{ $t('nav.generator') }}</span>
          </button>
        </ui-tooltip>
        <ui-dropdown-menu position="right" :label="$t('c_PXEditor.export')">
          <button class="publish-toolbar-btn tm-publish tm-ghost tm-labelled" :aria-label="$t('c_PXEditor.export')">
            <span class="icon icon-download"/>
            <span class="tm-publish-label">{{ $t('c_PXEditor.export') }}</span>
          </button>
          <template #menu>
            <div class="file-menu">
              <button class="file-menu-item" @click="exportFile('png')">
                <span class="icon icon-download"/><span>{{ $t('common.downloadPng') }}</span>
              </button>
              <button class="file-menu-item" @click="exportFile('svg')">
                <span class="icon icon-download"/><span>{{ $t('c_PXEditor.downloadSvg') }}</span>
              </button>
              <button class="file-menu-item" @click="exportFile('json')">
                <span class="icon icon-download"/><span>{{ $t('c_PXEditor.downloadJson') }}</span>
              </button>
              <template v-if="store.isAnimated">
                <div class="file-menu-sep"/>
                <button class="file-menu-item" @click="exportGif">
                  <span class="icon icon-download"/><span>{{ $t('c_PXEditor.downloadGifAnimated') }}</span>
                </button>
                <button class="file-menu-item" @click="exportSpritesheet">
                  <span class="icon icon-download"/><span>{{ $t('c_PXEditor.downloadSpritesheet') }}</span>
                </button>
                <button class="file-menu-item" @click="exportGame">
                  <span class="icon icon-download"/><span>{{ $t('c_PXEditor.exportForGameSheetJson') }}</span>
                </button>
              </template>
            </div>
          </template>
        </ui-dropdown-menu>
        <ui-tooltip :text="`${$t('c_PXEditor.saveTip')} (${modK}S)`">
          <button class="publish-toolbar-btn tm-publish tm-ghost" :aria-label="$t('common.save')" @click="saveDraftNow">
            <span class="icon icon-save"/>
            <span class="tm-publish-label">{{ $t('common.save') }}</span>
          </button>
        </ui-tooltip>
        <ui-tooltip class="web-only" :text="$t('c_PXEditor.publishShareYourWorkAutosavesAs')">
          <button class="publish-toolbar-btn tm-publish" :aria-label="$t('c_PXEditor.publishAndShare')" @click="openPublish">
            <span class="icon icon-earth"/>
            <span class="tm-publish-label">{{ $t('c_PXEditor.publish') }}</span>
          </button>
        </ui-tooltip>
      </div>
    </div>

    </Teleport>

    <div ref="deskEl" class="editor-body" :class="{'k3-desk': k3, 'k3-panels-off': k3 && panelsHidden}">

      <Widget label class="tool-rail" win="tools" :win-title="$t('c_PXEditor.tools')">
        <template v-if="k3" #chip><span class="icon" :class="toolChipIcon"/></template>
        <div class="tools tools-rail tools-named no-scrollbar">
          <ui-tooltip :text="$t('c_PXEditor.brushB')">
            <Square :aria-label="$t('c_PXEditor.brush')" @click="dockBrush" :class="{ active: store.currentTool === 'brush' && store.currentColorIndex >= 0 }">
              <span class="icon icon-pencil"/>
              <span class="tool-name">{{ $t('c_PXEditor.brush') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.eraserE')">
            <Square :aria-label="$t('c_Palette.eraser')" @click="dockEraser" :class="{ active: DRAWS_LINES.has(store.currentTool) && store.currentColorIndex < 0 }">
              <span class="icon icon-eraser"/>
              <span class="tool-name">{{ $t('c_Palette.eraser') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.shapesU')">
            <Square :aria-label="$t('c_PXEditor.shapes')" @click="store.setTool('shape')" :class="{ active: store.currentTool === 'shape' || store.currentTool === 'iso-line' }">
              <span class="icon icon-crop-square"/>
              <span class="tool-name">{{ $t('c_PXEditor.shapes') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.fillG')">
            <Square :aria-label="$t('common.fill')" @click="store.setTool('bucket')" :class="{ active: store.currentTool === 'bucket' }">
              <span class="icon icon-bucket"/>
              <span class="tool-name">{{ $t('common.fill') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_Palette.eyedropperClickAPixelToGrab')">
            <Square :aria-label="$t('c_Palette.eyedropper')" @click="store.setTool(store.currentTool === 'picker' ? 'brush' : 'picker')" :class="{ active: store.currentTool === 'picker' }">
              <span class="icon icon-eyedropper"/>
              <span class="tool-name">{{ $t('c_PXEditor.mdockPick') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip class="web-only" :text="$t('c_PXEditor.artBrushAStampATile')">
            <Square :aria-label="$t('c_PXEditor.artBrush')" @click="store.setTool('stamp')" :class="{ active: store.currentTool === 'stamp' }">
              <span class="icon icon-stamp"/>
              <span class="tool-name">{{ $t('c_PXEditor.artBrush') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.shadeD')">
            <Square :aria-label="$t('c_PXEditor.shade')" @click="store.setTool('shade')" :class="{ active: store.currentTool === 'shade' }">
              <span class="icon icon-contrast"/>
              <span class="tool-name">{{ $t('c_PXEditor.shade') }}</span>
            </Square>
          </ui-tooltip>
          <div
              v-if="showsSizes"
              class="brush-sizes"
              role="group"
              :aria-label="$t('common.brushSize')"
          >
            <button
                v-for="n in [1, 2, 3, 4, 5]"
                :key="n"
                type="button"
                class="brush-size"
                :class="{ active: store.brushSize === n }"
                :title="`${$t('common.brushSizeN', {n})} (${n})`"
                :aria-label="$t('common.brushSizeN', {n})"
                :aria-pressed="store.brushSize === n"
                @click="store.setBrushSize(n)"
            >
              <span
                  class="brush-size-dot"
                  :style="{ width: `${4 + n * 2}px`, height: `${4 + n * 2}px` }"
              />
            </button>
          </div>

          <div v-if="toolOptions.length" class="brush-sizes" role="group" :aria-label="$t('c_PXEditor.toolOptions')">
            <button
                v-for="o in toolOptions"
                :key="o.id"
                type="button"
                class="brush-size"
                :class="{ active: o.active }"
                :title="o.label"
                :aria-label="o.label"
                :aria-pressed="o.active"
                @click="o.run"
            >
              <span class="icon" :class="o.icon"/>
            </button>
          </div>

          <div class="tools-sep"/>

          <ui-tooltip :text="$t('c_PXEditor.moveVHoldSpaceToPan')">
            <Square :aria-label="$t('c_PXEditor.move')" @click="store.setTool('move')" :class="{ active: store.currentTool === 'move' }">
              <span class="icon icon-move"/>
              <span class="tool-name">{{ $t('c_PXEditor.move') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.selectM')">
            <Square :aria-label="$t('common.select')" @click="toggleSelect()" :class="{ active: store.currentTool === 'select' }">
              <span class="icon icon-select"/>
              <span class="tool-name">{{ $t('common.select') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.mirrorDrawingHorizontalToggle')">
            <Square :aria-label="$t('c_PXEditor.mirrorDrawingHorizontally')" @click="store.toggleMirror('horizontal')" :class="{ active: store.mirrorHorizontal }">
              <span class="icon icon-reflect-horizontal"/>
              <span class="tool-name">{{ $t('c_PXEditor.mdockMirrorX') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.mirrorDrawingVerticalToggle')">
            <Square :aria-label="$t('c_PXEditor.mirrorDrawingVertically')" @click="store.toggleMirror('vertical')" :class="{ active: store.mirrorVertical }">
              <span class="icon icon-reflect-vertical"/>
              <span class="tool-name">{{ $t('c_PXEditor.mdockMirrorY') }}</span>
            </Square>
          </ui-tooltip>

          <div class="tools-sep"/>

          <ui-tooltip :text="$t('c_PXEditor.flipHorizontallyLayerOrSelectionIf')">
            <Square :aria-label="$t('c_PXEditor.flipHorizontally')" @click="editSelection(store.flipSelectionHorizontal)">
              <span class="icon icon-flip-h"/>
              <span class="tool-name">{{ $t('c_PXEditor.mdockFlipX') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.flipVerticallyLayerOrSelectionIf')">
            <Square :aria-label="$t('c_PXEditor.flipVertically')" @click="editSelection(store.flipSelectionVertical)">
              <span class="icon icon-flip-v"/>
              <span class="tool-name">{{ $t('c_PXEditor.mdockFlipY') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.rotateTip')">
            <Square :aria-label="$t('c_PXEditor.rotate')" @click="editSelection(store.rotateSelection)">
              <span class="icon icon-rotate-right"/>
              <span class="tool-name">{{ $t('c_PXEditor.rotate') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip :text="$t('c_PXEditor.seamlessTip')">
            <Square :aria-label="$t('c_PXEditor.seamless')" @click="store.seamless = !store.seamless; scheduleDraw()" :class="{ active: store.seamless }">
              <span class="icon icon-repeat"/>
              <span class="tool-name">{{ $t('c_PXEditor.seamless') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip v-if="store.selectionState.bounds.active" :text="$t('c_PXEditor.mergePixelsTheSelectionBecomes1')">
            <Square :aria-label="$t('c_PXEditor.mergePixelsBySelectionBlock')" @click="onMergeBlock">
              <span class="icon icon-arrow-collapse-all"/>
              <span class="tool-name">{{ $t('common.merge') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip v-if="store.selectionState.bounds.active" :text="$t('c_PXEditor.selectionToBoardTip')">
            <Square :aria-label="$t('c_PXEditor.selectionToBoard')" @click="onSelectionToBoard">
              <span class="icon icon-crop"/>
              <span class="tool-name">{{ $t('c_PXEditor.newBoard') }}</span>
            </Square>
          </ui-tooltip>
          <ui-tooltip v-if="selectedLayers.size >= 2" :text="$t('c_PXEditor.mergeNSelectedLayers', {count: selectedLayers.size})">
            <Square :aria-label="$t('c_PXEditor.mergeSelectedLayers')" @click="onMergeLayers">
              <span class="icon icon-merge"/>
              <span class="tool-name">{{ $t('common.merge') }}</span>
            </Square>
          </ui-tooltip>

          <template v-if="store.isAnimated">
            <div class="tools-sep"/>
            <Square
                :class="{ active: store.allFrames }"
                :title="$t('c_PXEditor.allFramesModePaintEraseFill')"
                @click="store.allFrames = !store.allFrames"
            >
              <span class="move-all-label">{{ $t('c_PXEditor.all') }}</span>
            </Square>
          </template>
        </div>
      </Widget>

      <div class="canvas-col">
        <Widget class="canvas-widget">
          <Square>
            <div
                class="canvas-container no-scrollbar m-auto"
                @scroll="scheduleMiniMap"
                @mousedown="startPan"
                @touchstart="startPan"
                @mousemove="pan"
                @touchmove="pan"
                @mouseup="stopPan"
                @mouseleave="stopPan"
                @touchend="stopPan"
            >
              <canvas
                  ref="canvas"
                  :title="boardBtnTip || undefined"
                  :style="boardCursor ? {cursor: boardCursor} : undefined"
                  :class="[store.currentTool, { panning: spacePressed, 'sel-drag': hoverInSelection, 'guide-v': hoverGuide?.axis === 'v' || draggingGuide?.axis === 'v', 'guide-h': hoverGuide?.axis === 'h' || draggingGuide?.axis === 'h' }]"
                  @mousedown="startDraw"
                  @dblclick="onDblClick"
                  @mousemove="draw"
                  @mouseup="otherButtonUp($event) || stopDraw()"
                  @mouseleave="leaveCanvas"
                  @wheel.prevent="onWheel"
                  @contextmenu="onContextMenu"
                  @touchstart="handleTouchStart"
                  @touchmove="handleTouchMove"
                  @touchend="handleTouchEnd"
              />
            </div>
            <input
                v-if="renaming"
                ref="renameInput"
                v-model="renaming.name"
                class="board-rename"
                :style="{left: `${renaming.x}px`, top: `${renaming.y}px`, width: `${renaming.w}px`}"
                :placeholder="$t('common.untitled')"
                :aria-label="$t('c_PXEditor.renameBoard')"
                maxlength="80"
                @keydown.enter.prevent="commitRename"
                @keydown.esc.prevent.stop="renaming = null"
                @blur="commitRename"
            >
            <button
                v-if="boardSetup"
                type="button"
                class="board-setup"
                :style="{marginBottom: `${bottomCovered}px`, pointerEvents: isStarted ? 'none' : undefined}"
                @click="openOnboarding"
            >
              <span class="icon icon-image"/><span>{{ $t('c_PXEditor.sizeAndReference') }}</span>
            </button>
            <div v-if="pickedBoards.length > 1" class="board-multibar" role="toolbar" :aria-label="$t('c_PXEditor.nBoardsSelected', {count: pickedBoards.length})">
              <span class="board-multibar-count">{{ $t('c_PXEditor.nBoardsSelected', {count: pickedBoards.length}) }}</span>
              <button type="button" class="board-multibar-btn" @click="hidePickedBoards">
                <span class="icon icon-eye-cross"/><span>{{ $t('c_PXEditor.hideBoard') }}</span>
              </button>
              <button type="button" class="board-multibar-btn danger" @click="askDeletePickedBoards">
                <span class="icon icon-trash"/><span>{{ $t('c_PXEditor.delete') }}</span>
              </button>
              <button type="button" class="board-multibar-btn" @click="clearBoardPick">
                <span class="icon icon-close"/><span>{{ $t('c_PXEditor.deselect') }}</span>
              </button>
            </div>
            <Transition name="canvas-fade">
              <div v-if="!canvasReady" class="canvas-loading" aria-hidden="true">
                <div class="px-loader">
                  <span
                      v-for="i in 9"
                      :key="i"
                      :style="{ animationDelay: ((Math.floor((i - 1) / 3) + (i - 1) % 3) * 0.11) + 's' }"
                  />
                </div>
              </div>
            </Transition>
          </Square>
        </Widget>

        <Widget label :title="$t('common.palette')" class="palette-widget" win="colours">
          <template v-if="k3" #chip><span class="k3-chip-swatch" :style="{background: chipColor}"/></template>
          <div v-if="k3" class="k3-colour-head">
            <label
                class="k3-colour-cur"
                :class="{erasing: store.currentTool === 'eraser'}"
                :style="{background: store.currentTool === 'eraser' ? undefined : chipColor}"
                :title="store.currentColorIndex >= 0 && store.currentTool !== 'eraser' ? $t('c_PXEditor.clickChangeColor') : undefined"
            >
              <input
                  v-if="store.currentColorIndex >= 0 && store.currentTool !== 'eraser'"
                  ref="curColorInput"
                  type="color"
                  class="k3-colour-cur-input"
                  :value="chipColor"
                  :aria-label="$t('c_PXEditor.clickChangeColor')"
                  @click="onColorPickerOpen"
                  @input="onDockColor"
              >
            </label>
            <button
                v-if="store.secondColorIndex >= 0"
                type="button"
                class="k3-colour-second"
                :style="{background: editorData.colors[store.secondColorIndex]}"
                :title="$t('c_PXEditor.swapColors')"
                :aria-label="$t('c_PXEditor.swapColors')"
                @click="store.swapColors()"
            />
            <span class="k3-colour-meta">
              <span>{{ store.currentTool === 'eraser' ? $t('common.tool_eraser') : chipColor }}</span>
              <span class="k3-colour-sub">{{ $t('common.nColors', {count: editorData.colors.length}) }} · #{{ store.currentColorIndex + 1 }}</span>
            </span>
          </div>
          <template #ctl>
            <div class="widget-ctl-group">
              <span v-if="store.currentTool === 'picker'" class="pick-readout">
                <template v-if="store.pickedColorIndex !== null">
                  <span class="pick-swatch" :style="{ background: editorData.colors[store.pickedColorIndex] }"/>
                  <span class="pick-text">#{{ store.pickedColorIndex }} · {{ editorData.colors[store.pickedColorIndex] }}</span>
                </template>
                <span v-else class="pick-text pick-hint">{{ $t('c_PXEditor.tapAPixel') }}</span>
              </span>
              <button
                  class="widget-ctl-btn checker-toggle"
                  :class="{ active: checkerPreset > 0 }"
                  @click="cycleChecker"
                  :title="$t('c_PXEditor.canvasBackground')"
                  :aria-label="$t('c_PXEditor.canvasBackground')"
              >
                <span class="icon icon-checkerboard"/>
              </button>
              <button class="widget-ctl-btn" @click="showPalettePicker = true" :title="$t('c_PXEditor.paletteLibraryBrowseApplySaveExtra')">
                <span class="icon icon-grid"/>
                <span>{{ $t('c_PXEditor.library') }}</span>
              </button>
              <button class="widget-ctl-btn" @click="k3 ? addColourAndEdit() : paletteRef?.addColor()" :title="$t('c_PXEditor.addColor')">
                <span class="icon icon-plus"/>
                <span>{{ $t('common.add') }}</span>
              </button>
              <button
                  class="widget-ctl-btn"
                  :class="{active: paletteModify}"
                  @click="paletteRef?.toggleModify()"
                  :title="$t('c_PXEditor.editRecolorsArt')"
              >
                <span class="icon icon-adjust"/>
                <span>{{ $t('common.edit') }}</span>
              </button>
              <button
                  v-if="paletteModify"
                  class="widget-ctl-btn"
                  :class="{active: paletteMerge}"
                  @click="paletteRef?.toggleMerge()"
                  :title="$t('c_PXEditor.mergeColorsAutomaticallyOrByPick')"
              >
                <span class="icon icon-merge"/>
                <span>{{ $t('common.merge') }}</span>
              </button>
            </div>
          </template>
          <editor-palette ref="paletteRef" v-model:modify="paletteModify" v-model:merge="paletteMerge" @add="k3 ? addColourAndEdit() : paletteRef?.addColor()"/>
        </Widget>
      </div>

      <div class="editor-sidebar">
        <Widget label :title="$t('common.preview')" class="preview-widget" win="preview">
          <template v-if="k3" #chip><canvas ref="previewChip" class="k3-chip-thumb" width="32" height="32"/></template>
          <template #ctl>
            <div class="widget-ctl-group">
              <button type="button" class="widget-ctl-btn" :title="$t('c_PreviewSettings.title')" :aria-label="$t('c_PreviewSettings.title')" @click="showPreviewSettings = true">
                <span class="icon icon-cog"/>
              </button>
              <a v-if="editorData.id_string" class="widget-ctl-btn web-only" :title="$t('common.openPublicPage')" :aria-label="$t('common.openPublicPage')" target="_blank" :href="localePath(`/art/${editorData.id_string}`)">
                <span class="icon icon-link"/>
              </a>
            </div>
          </template>
          <Square class="inside preview-stage" :style="previewBgStyle">
            <canvas v-show="previewMode === 'flat'" ref="miniMap" class="mini-map"/>
            <EditorTilePreview v-if="previewMode === 'tiled'" :art="getArtCanvas" :rev="previewRev" :repeat="preview.repeat"/>
            <EditorEmotePreview v-if="previewMode === 'emote'" :art="getArtCanvas" :rev="previewRev" :opts="preview"/>
            <EditorIconPreview v-if="previewMode === 'icon'" :art="getArtCanvas" :rev="previewRev" :opts="preview"/>
            <EditorWalkPreview v-if="previewMode === 'walk'" :art="getArtCanvas" :rev="previewRev" :opts="preview"/>
            <EditorAutotilePreview v-if="previewMode === 'autotile'" :art="getArtCanvas" :rev="previewRev" :opts="preview"/>
            <EditorTurnPreview v-if="previewMode === 'mc-skin' || previewMode === 'mc-block'" :mode="previewMode" :art="getArtCanvas" :rev="previewRev" :opts="preview"/>
          </Square>
        </Widget>

        <div class="sidebar-stack">
          <div class="sidebar-stack-inner">
            <EditorStampPicker v-if="store.currentTool === 'stamp'" win="stamp"/>

            <EditorTilesetStrip
                v-if="!inApp"
                ref="tileStripRef"
                :active-id="editorData.id_string || String(editorData.id)"
                :active-saved="isCurrentArtSaved"
                :active-data="editorData"
                :active-tileset-id="activeTilesetId"
                @select="loadTileRef"
                @tileset-change="store.setArtTileset($event)"
                win="tileset"
            />

            <Widget label :title="$t('common.layers')" class="layers" win="layers">
              <template v-if="k3" #chip><span class="k3-chip-layers"><span class="icon icon-merge"/><b>{{ store.layerCount }}</b></span></template>
              <template #ctl>
                <div class="widget-ctl-group">
                  <button
                      class="widget-ctl-btn"
                      :class="{ active: multiSelectLayers }"
                      :title="$t('c_PXEditor.selectMultipleLayersOrHoldShift')"
                      :aria-label="$t('c_PXEditor.selectMultipleLayers')"
                      @click="toggleLayerMultiSelect"
                  >
                    <span class="icon icon-check"/>
                  </button>
                  <button class="widget-ctl-btn" :class="{ active: !!editorData.layers[store.currentLayerIndex]?.dim }" :title="dimLabel" :aria-label="dimLabel" @click="store.cycleLayerDim(); scheduleDraw()">
                    <span class="icon icon-adjust"/>
                  </button>
                  <button class="widget-ctl-btn" :class="{ active: store.layerLocked }" :title="store.layerLocked ? $t('c_PXEditor.unlockLayer') : $t('c_PXEditor.lockLayer')" :aria-label="store.layerLocked ? $t('c_PXEditor.unlockLayer') : $t('c_PXEditor.lockLayer')" :aria-pressed="store.layerLocked" @click="store.toggleLayerLock()">
                    <span class="icon icon-lock"/>
                  </button>
                  <button class="widget-ctl-btn" @click="store.addLayer" :title="$t('c_PXEditor.addNewLayer')" :aria-label="$t('c_PXEditor.addNewLayer')">
                    <span class="icon icon-plus"/>
                  </button>
                </div>
              </template>
          <div v-if="selectedLayers.size >= 2" class="layer-pickbar">
            <span class="layer-pickbar-count">{{ $t('c_PXEditor.nLayersSelected', {count: selectedLayers.size}) }}</span>
            <button type="button" class="widget-ctl-btn" :title="$t('c_PXEditor.moveLayersUp')" :aria-label="$t('c_PXEditor.moveLayersUp')" @click="shiftPickedLayers(1)">
              <span class="icon icon-chevron-up"/>
            </button>
            <button type="button" class="widget-ctl-btn" :title="$t('c_PXEditor.moveLayersDown')" :aria-label="$t('c_PXEditor.moveLayersDown')" @click="shiftPickedLayers(-1)">
              <span class="icon icon-chevron-down"/>
            </button>
            <button type="button" class="widget-ctl-btn" :title="$t('c_PXEditor.mergeNSelectedLayers', {count: selectedLayers.size})" :aria-label="$t('c_PXEditor.mergeSelectedLayers')" @click="onMergeLayers">
              <span class="icon icon-merge"/>
            </button>
            <button type="button" class="widget-ctl-btn" :title="$t('c_PXEditor.deselect')" :aria-label="$t('c_PXEditor.deselect')" @click="clearLayerPick">
              <span class="icon icon-close"/>
            </button>
          </div>
          <ul ref="layerList" :class="{dragging: layerDrag}">
            <li
                v-for="(row, i) in visibleLayers"
                :key="row.index"
                :class="{
                  active: row.index === store.currentLayerIndex && store.activeScope !== 'board',
                  selected: selectedLayers.has(row.index),
                  'is-hidden': row.layer.hidden,
                  'drag-from': layerDrag?.from === row.index,
                  'drop-above': layerDrag && layerDrag.over === row.index && layerDrag.over > layerDrag.from,
                  'drop-below': layerDrag && layerDrag.over === row.index && layerDrag.over < layerDrag.from,
                }"
                :title="$t('c_PXEditor.dragToReorder')"
                @pointerdown="onLayerGripDown(row.index, $event)"
                @pointermove="onLayerGripMove"
                @pointerup="onLayerGripUp"
                @pointercancel="onLayerGripCancel"
                @click.capture="onLayerGripClick"
                @click="onLayerClick(row.index, $event)"
            >
              <span
                  class="layer-num"
                  :class="{'layer-check': selectedLayers.has(row.index)}"
              >
                <span v-if="selectedLayers.has(row.index)" class="icon icon-check"/>
                <template v-else>{{ visibleLayers.length - i }}</template>
              </span>
              <EditableText
                  v-model="editorData.layers[row.index]!.name"
                  :placeholder="$t('c_PXEditor.untitledLayer')"
                  class="layer-name"
                  @changed="store.saveState()"
              />
              <span class="layer-actions">
              <span v-if="row.layer.dim" class="layer-dim">{{ row.layer.dim }}%</span>
              <button
                  v-if="row.layer.locked"
                  @click.stop="store.toggleLayerLock(row.index)"
                  class="layer-del layer-eye"
                  :title="$t('c_PXEditor.unlockLayer')"
                  :aria-label="$t('c_PXEditor.unlockLayer')"
              >
                <span class="icon icon-lock"/>
              </button>
              <button
                  @click.stop="toggleLayerHidden(row.index)"
                  class="layer-del layer-eye"
                  :title="row.layer.hidden ? $t('c_PXEditor.showLayer') : $t('c_PXEditor.hideLayer')"
                  :aria-label="row.layer.hidden ? $t('c_PXEditor.showLayer') : $t('c_PXEditor.hideLayer')"
                  :aria-pressed="!!row.layer.hidden"
              >
                <span class="icon" :class="row.layer.hidden ? 'icon-eye-cross' : 'icon-eye'"/>
              </button>
              <button
                  v-if="visibleLayers[i + 1]"
                  @click.stop="mergeLayerDown(row.index, visibleLayers[i + 1]!.index)"
                  class="layer-del layer-merge"
                  :title="$t('c_PXEditor.mergeDown')"
                  :aria-label="$t('c_PXEditor.mergeDown')"
              >
                <span class="icon icon-merge"/>
              </button>
              <button
                  v-if="visibleLayers.length > 1"
                  @click.stop="store.deleteLayer(row.index)"
                  class="layer-del"
                  :title="$t('common.deleteLayer')"
                  :aria-label="$t('common.deleteLayer')"
              >
                <span class="icon icon-trash"/>
              </button>
              </span>
            </li>
          </ul>
            </Widget>
          </div>
        </div>
      </div>

      <EditorTimeline v-if="k3" class="editor-timeline" win="animation"/>
      <K3Guides/>
    </div>

    <div v-if="k3" class="k3-mdock">
      <div v-if="dockMore" class="mdock-more">
        <div v-if="toolOptions.length" class="mdock-sizes" role="group" :aria-label="$t('c_PXEditor.toolOptions')">
          <button
              v-for="o in toolOptions"
              :key="o.id"
              type="button"
              class="mdock-size"
              :class="{active: o.active}"
              :aria-label="o.label"
              :aria-pressed="o.active"
              @click="o.run"
          >
            <span class="icon" :class="o.icon"/>
          </button>
        </div>
        <div v-if="showsSizes" class="mdock-sizes" role="group" :aria-label="$t('common.brushSize')">
          <span class="mdock-more-label">{{ $t('common.brushSize') }}</span>
          <button
              v-for="n in [1, 2, 3, 4, 5]"
              :key="n"
              type="button"
              class="mdock-size"
              :class="{active: store.brushSize === n}"
              :aria-label="$t('common.brushSizeN', {n})"
              :aria-pressed="store.brushSize === n"
              @click="store.setBrushSize(n)"
          >
            <span class="mdock-size-dot" :style="{width: `${2 + n * 3}px`, height: `${2 + n * 3}px`}"/>
          </button>
        </div>
        <div class="mdock-more-grid">
          <button type="button" class="mdock-tool" :class="{active: store.mirrorHorizontal}" @click="store.toggleMirror('horizontal')">
            <span class="icon icon-tool-mirror-x"/><span class="mdock-label">{{ $t('c_PXEditor.mdockMirrorX') }}</span>
          </button>
          <button type="button" class="mdock-tool" :class="{active: store.mirrorVertical}" @click="store.toggleMirror('vertical')">
            <span class="icon icon-tool-mirror-y"/><span class="mdock-label">{{ $t('c_PXEditor.mdockMirrorY') }}</span>
          </button>
          <button type="button" class="mdock-tool" :class="{active: store.currentTool === 'move'}" @click="dockRun(() => store.setTool('move'))">
            <span class="icon icon-tool-move"/><span class="mdock-label">{{ $t('c_PXEditor.move') }}</span>
          </button>
          <button type="button" class="mdock-tool" :class="{active: store.currentTool === 'select'}" @click="toggleSelect">
            <span class="icon icon-tool-select"/><span class="mdock-label">{{ $t('common.select') }}</span>
          </button>
          <button type="button" class="mdock-tool" :class="{active: store.currentTool === 'shape' || store.currentTool === 'iso-line'}" @click="store.setTool('shape')">
            <span class="icon icon-crop-square"/><span class="mdock-label">{{ $t('c_PXEditor.shapes') }}</span>
          </button>
          <button type="button" class="mdock-tool" :class="{active: store.currentTool === 'shade'}" @click="store.setTool('shade')">
            <span class="icon icon-contrast"/><span class="mdock-label">{{ $t('c_PXEditor.shade') }}</span>
          </button>
          <button type="button" class="mdock-tool" :class="{active: store.seamless}" @click="store.seamless = !store.seamless; scheduleDraw()">
            <span class="icon icon-repeat"/><span class="mdock-label">{{ $t('c_PXEditor.seamless') }}</span>
          </button>
          <button type="button" class="mdock-tool" @click="editSelection(store.rotateSelection)">
            <span class="icon icon-rotate-right"/><span class="mdock-label">{{ $t('c_PXEditor.rotate') }}</span>
          </button>
          <button type="button" class="mdock-tool web-only" :class="{active: store.currentTool === 'stamp'}" @click="dockRun(() => store.setTool('stamp'))">
            <span class="icon icon-tool-stamp"/><span class="mdock-label">{{ $t('c_PXEditor.artBrush') }}</span>
          </button>
          <button type="button" class="mdock-tool" @click="dockRun(() => editSelection(store.flipSelectionHorizontal))">
            <span class="icon icon-tool-flip-x"/><span class="mdock-label">{{ $t('c_PXEditor.mdockFlipX') }}</span>
          </button>
          <button type="button" class="mdock-tool" @click="dockRun(() => editSelection(store.flipSelectionVertical))">
            <span class="icon icon-tool-flip-y"/><span class="mdock-label">{{ $t('c_PXEditor.mdockFlipY') }}</span>
          </button>
          <button type="button" class="mdock-tool" @click="dockRun(() => { showPalettePicker = true })">
            <span class="icon icon-tool-palette"/><span class="mdock-label">{{ $t('c_PXEditor.library') }}</span>
          </button>
        </div>
      </div>

      <div class="mdock-colors">
        <label
            class="mdock-cur"
            :class="{erasing: store.currentColorIndex < 0}"
            :style="store.currentColorIndex < 0 ? undefined : {background: chipColor}"
            :title="$t('c_PXEditor.mdockEditColor')"
        >
          <input
              v-if="store.currentColorIndex >= 0"
              ref="dockColorInput"
              type="color"
              class="mdock-cur-input"
              :value="chipColor"
              :aria-label="$t('c_PXEditor.mdockEditColor')"
              @click="onColorPickerOpen"
              @input="onDockColor"
          >
          <span v-else class="icon icon-eraser"/>
          <span v-if="store.currentColorIndex >= 0" class="mdock-cur-pen" aria-hidden="true"><span class="icon icon-tool-pencil"/></span>
        </label>
        <div ref="dockStrip" class="mdock-strip no-scrollbar">
          <button
              v-for="(color, i) in editorData.colors"
              :key="i"
              type="button"
              class="mdock-sw"
              :data-ci="i"
              :class="{active: i === store.currentColorIndex}"
              :style="{background: color}"
              :aria-label="$t('c_Palette.colorNHex', {n: i + 1, hex: color})"
              :aria-pressed="i === store.currentColorIndex"
              @click="dockPickColor(i)"
          />
          <button type="button" class="mdock-sw mdock-add" :aria-label="$t('c_PXEditor.addColor')" :title="$t('c_PXEditor.addColor')" @click="dockAddColor">
            <span class="icon icon-plus"/>
          </button>
        </div>
      </div>

      <div class="mdock-tools" role="toolbar" :aria-label="$t('c_PXEditor.tools')">
        <button
            v-for="tl in dockTools"
            :key="tl.id"
            type="button"
            class="mdock-tool"
            :class="{active: tl.active}"
            :disabled="tl.disabled"
            :aria-pressed="tl.id === 'undo' || tl.id === 'redo' ? undefined : !!tl.active"
            @click="tl.id === 'more' ? tl.run() : dockRun(tl.run)"
        >
          <span class="icon" :class="tl.icon"/>
          <span class="mdock-label">{{ $t(tl.label) }}</span>
        </button>
      </div>
    </div>

    <EditorTimeline v-if="!k3" class="editor-timeline"/>

    <EditorPalettePicker v-model:open="showPalettePicker"/>
    <EditorStripImport v-model:open="showStripImport"/>

    <UiModal v-if="showPublishModal" @close="showPublishModal = false">

          <template v-if="publishStep === 'edit'">
            <h3 class="publish-heading">{{ $t('c_PXEditor.publishYourPixelArt') }}</h3>
            <div class="publish-form">
              <div>
                <label class="publish-label" for="publish-title">{{ $t('common.title') }}</label>
                <input
                    id="publish-title"
                    type="text"
                    v-model="editorData.name"
                    :placeholder="$t('c_PXEditor.whatDoesItShow')"
                    maxlength="60"
                    class="publish-input"
                    :aria-invalid="titleNeeded || undefined"
                    aria-describedby="publish-title-hint"
                />
                <p v-if="titleNeeded" id="publish-title-hint" class="text-2xs text-muted">{{ $t('c_PXEditor.titleNeeded') }}</p>
              </div>
              <div>
                <label class="publish-label">{{ $t('common.description') }}</label>
                <textarea
                    v-model="editorData.desc"
                    :placeholder="$t('c_PXEditor.aSentenceOrTwoAboutIt')"
                    maxlength="200"
                    rows="2"
                    class="publish-input publish-textarea"
                />
              </div>
              <div>
                <label class="publish-label">{{ $t('common.tags') }}</label>
                <TagInput v-model="editorData.tags" :placeholder="$t('c_PXEditor.addTags')"/>
              </div>
              <div v-if="isAdmin">
                <label class="publish-label">{{ $t('common.slug') }}</label>
                <input
                    type="text"
                    v-model="editorData.id_string"
                    placeholder="custom-url-slug"
                    class="publish-input"
                />
              </div>

              <button
                  v-if="aiMeta?.enabled"
                  class="publish-ai-row"
                  :disabled="aiBusy"
                  :title="$t('c_PXEditor.aiWritesTheTitleDescriptionTags')"
                  @click="genMetaWithAI"
              >
                <span class="icon icon-auto-fix"/>
                <span>{{ aiBusy ? $t('c_PXEditor.readingYourArt') : $t('c_PXEditor.letAiFill') }}</span>
                <span class="publish-ai-cost"><span class="icon icon-coin"/>{{ aiMeta.cost }}</span>
              </button>
            </div>
            <div class="publish-status-row">
              <label class="publish-label" for="publish-status">{{ $t('common.status') }}</label>
              <select id="publish-status" v-model="publishStatus" class="publish-input" @change="rememberPublishPrefs">
                <option v-for="s in PUBLISH_STATUSES" :key="s.value" :value="s.value">{{ s.label }}</option>
              </select>
            </div>
            <div v-if="publishStatus === 'public'" class="publish-status-row">
              <label class="publish-label" for="publish-license">{{ $t('p_upload.license') }}</label>
              <select id="publish-license" v-model="publishLicense" class="publish-input" @change="rememberPublishPrefs">
                <option v-for="l in LICENSES" :key="l.value" :value="l.value">{{ $t(`p_upload.license_${l.key}`) }}</option>
              </select>
            </div>
            <p v-if="publishStatus === 'public'" class="text-2xs text-muted">
              {{ $t('p_upload.noAiPledge') }}
              <NuxtLinkLocale to="/guidelines#your-art" target="_blank" rel="noopener">{{ $t('common.learnMore') }}</NuxtLinkLocale>
            </p>
            <div v-if="publishStatus === 'public'" class="publish-status-row publish-toggle-row">
              <span class="publish-label">{{ $t('c_PXEditor.offerAsBase') }}</span>
              <UiSwitch v-model="publishBase" size="sm" :aria-label="$t('c_PXEditor.offerAsBase')"/>
            </div>
            <div v-if="publishStatus === 'public' && publishBase" class="publish-status-row">
              <label class="publish-label" for="publish-base-preview">{{ $t('c_PXEditor.basePreview') }}</label>
              <div class="publish-base-preview">
                <select id="publish-base-preview" class="publish-input" :value="previewMode" @change="setPreview({mode: ($event.target as HTMLSelectElement).value})">
                  <option v-for="m in previewModes" :key="m.id" :value="m.id">{{ $t('c_PreviewSettings.mode_' + m.id) }}</option>
                </select>
                <button type="button" class="widget-ctl-btn" :title="$t('c_PreviewSettings.title')" @click="showPreviewSettings = true">
                  <span class="icon icon-cog"/>
                </button>
              </div>
            </div>
            <p v-if="publishStatus === 'public' && editorData.meta?.ai" class="text-2xs text-muted">
              {{ $t('c_PXEditor.aiLabelNote') }}
            </p>
            <div v-if="isAdmin && publishStatus === 'public'" class="publish-status-row publish-toggle-row">
              <span class="publish-label">{{ $t('c_PXEditor.publishAsABotCreator') }}</span>
              <UiSwitch v-model="boostOnPublish" size="sm" @change="rememberPublishPrefs"/>
            </div>
            <p v-if="publishBlank" class="text-2xs text-muted">{{ $t('c_PXEditor.drawBeforePublishing') }}</p>
            <div class="publish-actions">
              <button class="btn primary block" :disabled="publishBlank || titleNeeded" @click="saveArt">
                <span class="icon" :class="publishStatus === 'public' ? 'icon-earth' : 'icon-earth-off'"/>
                <span>{{ publishAction }}</span>
              </button>
            </div>
          </template>

          <template v-if="publishStep === 'done'">
            <div class="publish-done-header">
              <h3 class="text-sm font-bold">
                <template v-if="heldForReview">{{ $t('c_PXEditor.heldForReview') }}</template>
                <template v-else-if="editorData.is_public">{{ $t('c_PXEditor.published') }}</template>
                <template v-else>{{ $t('c_PXEditor.savedUnlisted') }}</template>
              </h3>
              <p class="text-xs mt-1">
                <template v-if="heldForReview">{{ $t('c_PXEditor.aTagOrTitleMatchedSomethingProtected') }}</template>
                <template v-else-if="editorData.is_public">{{ $t('c_PXEditor.yourArtIsLive') }}</template>
                <template v-else>{{ $t('c_PXEditor.onlyPeopleWithLink') }}</template>
              </p>
            </div>
            <div class="share-stack">
              <div class="publish-link" @click="copyLink">
                <span class="publish-link-text">{{ shareMeta.url }}</span>
                <span class="icon icon-link flex-shrink-0"/>
              </div>
              <div class="social-grid">
                <a :href="socialUrls.twitter" target="_blank" rel="noopener noreferrer" class="social-btn">
                  <span class="icon icon-x"/>
                  <span>{{ $t('common.twitter') }}</span>
                </a>
                <a :href="socialUrls.reddit" target="_blank" rel="noopener noreferrer" class="social-btn">
                  <span class="icon icon-reddit"/>
                  <span>{{ $t('common.reddit') }}</span>
                </a>
                <a :href="socialUrls.pinterest" target="_blank" rel="noopener noreferrer" class="social-btn">
                  <span class="icon icon-pinterest"/>
                  <span>{{ $t('common.pinterest') }}</span>
                </a>
                <button class="social-btn" @click="exportFile('png')">
                  <span class="icon icon-download"/>
                  <span>{{ $t('common.download') }}</span>
                </button>
              </div>
              <NuxtLinkLocale
                  :to="`/art/${editorData.id_string}`"
                  class="btn primary wide"
              >
                {{ $t('c_PXEditor.viewPage') }}
              </NuxtLinkLocale>
              <button class="share-dismiss" @click="showPublishModal = false">
                {{ $t('c_PXEditor.continueEditing') }}
              </button>
            </div>
          </template>
      </UiModal>

    <UiModal
        v-if="showOnboarding"
        class="onb-modal"
        :title="$t('c_PXEditor.newPixelArt')"
        :sub="$t('c_PXEditor.setUpYourFirstBoard')"
        @close="showOnboarding = false"
    >
      <div class="onb-body">
        <div class="onb-field">
          <label class="onb-label">{{ $t('c_PXEditor.boardSize') }}</label>
          <div class="onb-chips">
            <button
                v-for="s in SIZE_PRESETS"
                :key="s"
                class="onb-chip"
                :class="{ active: onbSize === s }"
                @click="onbSize = s"
            >{{ s }}×{{ s }}</button>
          </div>
        </div>

        <div class="onb-field">
          <label class="onb-label">{{ $t('common.colors') }}</label>
          <div class="onb-chips">
            <button
                v-for="c in COLOR_COUNTS"
                :key="c"
                class="onb-chip"
                :class="{ active: onbColorCount === c }"
                @click="onbColorCount = c"
            >{{ c }}</button>
          </div>
          <div class="onb-swatches">
            <span
                v-for="(color, i) in COLOR_PRESETS[onbColorCount]"
                :key="i"
                class="onb-swatch"
                :style="{ background: color }"
            />
          </div>
        </div>

        <div class="onb-field">
          <label class="onb-label">{{ $t('c_PXEditor.referenceImageOptional') }}</label>
          <div class="onb-ref-row">
            <button class="onb-ref-btn" @click="pickOnbReference">
              <span class="icon icon-image"/>
              <span>{{ onbRefImage ? $t('common.replace') : $t('c_PXEditor.addImage') }}</span>
            </button>
            <span v-if="onbRefImage" class="onb-ref-status">
              <span class="icon icon-check"/> {{ $t('c_PXEditor.loaded') }}
            </span>
            <button v-if="onbRefImage" class="onb-ref-clear" @click="onbRefImage = null">
              <span class="icon icon-trash"/>
            </button>
            <button v-else class="onb-ref-btn web-only" :title="$t('c_PXEditor.generateTip')" @click="openGenerator">
              <span class="icon icon-auto-fix"/>
              <span>{{ $t('c_CommandPalette.generateWithAi') }}</span>
            </button>
          </div>
        </div>

        <ul class="onb-tips">
          <li><span class="icon icon-square"/>{{ $t('c_PXEditor.drawEmptyCanvasToAddA') }}</li>
          <li><span class="icon icon-dots"/>{{ coarsePointer ? $t('c_PXEditor.tapTheDotsForBoardOptions') : $t('c_PXEditor.rightClickABoardForOptions') }}</li>
          <li><span class="icon icon-fullscreen"/>{{ $t('c_PXEditor.fullscreenTopRightOfTheToolbar') }}</li>
        </ul>

        <button class="btn primary block" @click="finishOnboarding">{{ $t('common.startDrawing') }}</button>
      </div>
    </UiModal>

    <ExportStudio
        v-if="showPngModal"
        source="editor"
        :get-art="editorArtCanvas"
        :width="editorData.width"
        :height="editorData.height"
        :colors="editorData.colors"
        :title="editorData.name"
        :author="auth.logged?.username"
        :slug="exportSlug"
        @exported="afterExport"
        @close="showPngModal = false"
    />

    <UiModal v-if="showShortcuts" width="800px" :title="$t('c_PXEditor.shortcuts')" @close="showShortcuts = false">
      <div class="key-list">
        <section v-for="g in shortcuts" :key="g.title">
          <h4>{{ g.title }}</h4>
          <dl>
            <div v-for="[keys, label] in g.rows" :key="keys"><dt>{{ label }}</dt><dd>{{ keys }}</dd></div>
          </dl>
        </section>
      </div>
    </UiModal>

    <UiModal v-if="showImportModal" class="png-modal" :title="$t('c_PXEditor.importNFiles', {count: importPicked.length}, importPicked.length)" @close="showImportModal = false">
      <template #sub><p class="publish-sub" v-html="$t('c_PXEditor.chooseHowToReadThePixels')"/></template>

      <div v-if="!importPicked.every(isAsepriteFile)" class="onb-field">
        <label class="onb-label">{{ $t('common.pixels') }}</label>
        <div class="onb-chips">
          <button class="onb-chip" :class="{ active: importProcess === 'filter' }" @click="importProcess = 'filter'">
            {{ $t('c_PXEditor.pixelFilter') }}
          </button>
          <button class="onb-chip" :class="{ active: importProcess === 'original' }" @click="importProcess = 'original'">
            {{ $t('c_PXEditor.original11') }}
          </button>
        </div>
        <p class="png-dims">
          {{ importProcess === 'filter'
            ? $t('c_PXEditor.importFilterHint')
            : $t('c_PXEditor.importOriginalHint') }}
        </p>
      </div>

      <div class="onb-field">
        <label class="onb-label">{{ $t('c_PXEditor.addTo') }}</label>
        <div class="onb-chips">
          <button v-if="importPicked.length === 1" class="onb-chip" :class="{ active: importDest === 'replace' }" @click="importDest = 'replace'">
            {{ $t('c_PXEditor.currentCanvas') }}
          </button>
          <button class="onb-chip" :class="{ active: importDest === 'boards' }" @click="importDest = 'boards'">
            {{ importPicked.length > 1 ? $t('c_PXEditor.boards') : $t('c_PXEditor.newBoard') }}
          </button>
          <button class="onb-chip" :class="{ active: importDest === 'frames' }" @click="importDest = 'frames'">
            {{ $t('common.animationFrames') }}
          </button>
        </div>
        <p class="png-dims">
          {{ importDest === 'boards'
            ? (importPicked.length > 1 ? $t('c_PXEditor.importBoardsHint') : $t('c_PXEditor.importBoardHint'))
            : importDest === 'frames'
              ? $t('c_PXEditor.importFramesHint')
              : $t('c_PXEditor.importReplaceHint') }}
        </p>
      </div>

      <div class="publish-actions">
        <button class="btn block" @click="showImportModal = false">{{ $t('common.cancel') }}</button>
        <button class="btn primary block" :disabled="importBusy" @click="confirmImport">
          <span class="icon icon-upload"/>
          <span>{{ importBusy ? $t('c_StripImport.importing') : $t('c_StripImport.import') }}</span>
        </button>
      </div>
    </UiModal>

    <UiModal v-if="showDeleteConfirm" class="del-modal" :title="deleteIds.length ? $t('c_PXEditor.deleteNBoards', {count: deleteIds.length}, deleteIds.length) : $t('c_PXEditor.deleteThisArt2')" @close="showDeleteConfirm = false; deleteIds = []">
          <template #sub><p class="publish-sub" v-html="$t('c_PXEditor.thisArtworkWillBeRemovedIf')"/></template>
          <div class="publish-actions">
            <button class="btn block" @click="showDeleteConfirm = false">{{ $t('common.cancel') }}</button>
            <button class="btn block del-confirm-btn" :disabled="deleting" @click="confirmDelete">
              <span class="icon icon-trash"/>
              <span>{{ deleting ? $t('c_PXEditor.deleting') : $t('c_PXEditor.delete') }}</span>
            </button>
          </div>
      </UiModal>

    <EditorPreviewSettings
        v-if="showPreviewSettings"
        :opts="preview"
        :modes="previewModes"
        @update="setPreview"
        @reset="setPreview(null)"
        @close="showPreviewSettings = false"
    />

    <EditorLoadBrowser
        v-if="showBasePicker"
        :title="$t('c_PXEditor.startFromBase')"
        :items="baseItems"
        :loading="baseLoading"
        :empty-text="$t('c_PXEditor.noBasesYet')"
        @select="onPickBase"
        @close="showBasePicker = false"
    />

    <EditorLoadBrowser
        v-if="showArtPicker"
        :title="$t('c_PXEditor.loadBoard2')"
        :items="browseBoards"
        :loading="auth.isLogged && pickerLoading"
        filterable
        :new-label="$t('c_PXEditor.blankBoard')"
        :empty-text="auth.isLogged ? $t('c_PXEditor.noSavedArts') : $t('c_PXEditor.noLocalBoards')"
        @select="onPickBoard"
        @create="onNewBlankBoard"
        @close="showArtPicker = false"
    />

    <Teleport to="body">
      <div
          v-if="boardMenu"
          class="board-menu-backdrop"
          @pointerdown="closeBoardMenu"
          @contextmenu.prevent="closeBoardMenu"
          @wheel="closeBoardMenu"
      >
        <div
            class="file-menu board-menu"
            :style="{ left: boardMenu.x + 'px', top: boardMenu.y + 'px' }"
            @pointerdown.stop
        >
          <button class="file-menu-item" @click="hideBoard(boardMenu.id)">
            <span class="icon icon-eye-cross"/><span>{{ $t('c_PXEditor.hideBoard') }}</span>
          </button>
          <button class="file-menu-item file-menu-danger" @click="askDeleteBoard(boardMenu.id)">
            <span class="icon icon-trash"/><span>{{ $t('c_PXEditor.delete') }}</span>
          </button>
        </div>
      </div>
    </Teleport>

    <PartialLoginModal
        v-if="showLoginPrompt"
        @close="showLoginPrompt = false"
        @success="openPublish"
    />
  </div>
</template>

<style scoped>

canvas.picker,
canvas.stamp:not(.panning) {
  cursor: crosshair;
}

canvas.select.sel-drag:not(.panning) {
  cursor: move;
}

.cv-hint {
  margin: 6px 2px 0;
  font-size: var(--text-2xs);
  color: var(--muted);
}

canvas.guide-v:not(.panning) { cursor: col-resize; }
.preview-stage { border-radius: var(--radius-sm); }
/* A yes/no in the publish form: the caption left, its switch right. */
.social-btn-img { width: var(--icon-sm); height: var(--icon-sm); }
.publish-toggle-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
.publish-toggle-row .publish-label { margin-bottom: 0; }
.publish-base-preview { display: flex; align-items: center; gap: var(--space-2); }
.publish-base-preview .publish-input { flex: 1; min-width: 0; }
.preview-stage :deep(.preview-fill) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
canvas.guide-h:not(.panning) { cursor: row-resize; }

.pick-readout {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin-right: auto; 
  padding: 0 var(--space-1);
  font-size: var(--text-xs);
  color: var(--foreground);
  font-variant-numeric: tabular-nums;
}

.pick-swatch {
  flex: none;
  width: 1rem;
  height: 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
}

.pick-hint {
  color: var(--muted);
}

.board-rename {
  position: absolute;
  z-index: 5;
  height: 20px;
  padding: 0 4px;
  font: 700 12px system-ui, -apple-system, sans-serif;
  text-transform: uppercase;
  color: #2A2B30;
  background: #F7F3E7;
  border: 2px solid #2A2B30;
  border-radius: 0;
  outline: none;
}

.board-multibar {
  position: absolute;
  top: var(--space-3);
  left: 50%;
  transform: translateX(-50%);
  z-index: 4;
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow);
  white-space: nowrap;
}

/* Phones: size, colours and reference of a board that is still empty. */
/* Named tools need the wide rail of the editor page (k3-editor.css). */
.tool-name {
  display: none;
}

.board-setup {
  position: absolute;
  bottom: var(--space-3);
  left: 50%;
  transform: translateX(-50%);
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
  padding: 0 var(--space-3);
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--foreground);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow);
  white-space: nowrap;
}

.board-setup .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}

.board-multibar-count {
  padding: 0 var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
}

.board-multibar-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  height: 28px;
  padding: 0 var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--foreground);
  font-size: var(--text-xs);
  cursor: pointer;
}

.board-multibar-btn.danger {
  color: var(--danger);
}

.canvas-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;

  background: #1a1a1a;
  z-index: 3;
}

.px-loader {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}

.px-loader span {
  width: 12px;
  height: 12px;
  border-radius: var(--radius-sm);
  background: var(--primary, #5b6ee1);
  opacity: 0.18;
  transform: scale(0.7);
  animation: px-pulse 1.15s ease-in-out infinite;
}

@keyframes px-pulse {
  0%, 70%, 100% {
    opacity: 0.18;
    transform: scale(0.7);
  }
  35% {
    opacity: 1;
    transform: scale(1);
  }
}

.canvas-fade-leave-active {
  transition: opacity 0.45s ease;
}

.canvas-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .px-loader span {
    animation-duration: 0s;
    opacity: 0.6;
    transform: none;
  }
}


.png-dims {
  font-size: var(--text-sm);
  color: var(--muted);
}

.png-dims strong {
  color: var(--foreground);
  font-variant-numeric: tabular-nums;
}

.png-dims-src {
  margin-left: var(--space-1);
  font-size: var(--text-xs);
}

.del-confirm-btn {
  color: var(--danger-foreground);
  background: var(--danger);
  border-color: var(--danger);
}

@media (hover: hover) and (pointer: fine) {
  .del-confirm-btn:hover {
    background: #dc2626;
  }
}

.file-menu-danger {
  color: #ef4444;
}

.file-menu-danger .icon {
  color: #ef4444;
}

.board-menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
}

.board-menu {
  position: fixed;
  min-width: 176px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-modal);
  overflow: hidden;
  animation: modalIn 140ms cubic-bezier(.22, .61, .36, 1);
}

.resize-fields {
  display: flex;
  align-items: flex-end;
  gap: var(--space-3);
}

.resize-field {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-1);
}

.resize-field-label {
  font-size: var(--text-2xs);
  color: var(--muted);
}

.resize-input.wide {
  width: 100%;
  height: 2.5rem;
}

.resize-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  flex-shrink: 0;
  cursor: pointer;
  background: var(--surface-2);
  border: 1px solid var(--border);
  color: var(--muted);
  border-radius: var(--radius-sm);
  transition: color var(--transition), border-color var(--transition), background var(--transition);
}

@media (hover: hover) and (pointer: fine) {
  .resize-link:hover {
    color: var(--foreground);
  }
}

.resize-link.active {
  color: var(--primary);
  border-color: var(--primary);
  background: color-mix(in oklab, var(--primary) 12%, var(--surface));
}

.resize-warn {
  display: flex;
  gap: var(--space-3);
  font-size: var(--text-xs);
  color: var(--muted);
  padding: var(--space-2) 0.625rem;
  background: var(--surface-2);
  border-left: 2px solid #f59e0b;
  border-radius: var(--radius-sm);
}

.settings-chev { margin-left: auto; flex-shrink: 0; opacity: 0.45; }
.settings-chev.icon { width: var(--icon-sm); height: var(--icon-sm); }
.settings-chev:not(.icon) { opacity: 0.75; }

.settings-sub {
  width: 290px;
  max-width: 86vw;

  max-height: min(70vh, 560px);
  overflow-y: auto;
}

.settings-back {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  background: none;
  border: 0;
  border-bottom: 1px solid var(--border);
  font-weight: 700;
  font-size: var(--text-sm);
  color: var(--foreground);
  cursor: pointer;
}
.settings-back .icon { width: var(--icon-md); height: var(--icon-md); }
.settings-back:hover { color: var(--primary); }

.tint-hint {
  margin: 0;
  font-size: var(--text-2xs);
  color: var(--muted);
}

.settings-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
}

.bg-tabs {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-1);
  padding: var(--space-1);
  background: var(--surface-2);
  border-radius: var(--radius-sm);
}

.bg-tab {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--space-2);
  padding: 6px 10px;
  background: transparent;
  border: 0;
  border-radius: calc(var(--radius-sm) - 2px);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease;
}

.bg-tab:hover:not(:disabled) {
  color: var(--foreground);
}

.bg-tab.active {
  background: var(--surface);
  color: var(--foreground);
}

.bg-tab:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.bg-tab-preview {
  width: 14px;
  height: 14px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  flex-shrink: 0;
}

.bg-tab-preview-checker {
  background:
    linear-gradient(45deg, #ccc 25%, transparent 25%),
    linear-gradient(-45deg, #ccc 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #ccc 75%),
    linear-gradient(-45deg, transparent 75%, #ccc 75%);
  background-size: 6px 6px;
  background-position: 0 0, 0 3px, 3px -3px, -3px 0;
  background-color: #fff;
}

.bg-tab-preview-art {
  background: linear-gradient(135deg, var(--primary), color-mix(in oklab, var(--primary) 50%, var(--foreground)));
}

.bg-tab-preview-none {
  background:
    linear-gradient(to top right, transparent calc(50% - 1px), var(--muted) calc(50% - 1px), var(--muted) calc(50% + 1px), transparent calc(50% + 1px)),
    var(--surface);
}

.bg-tab-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.bg-empty p {
  font-size: var(--text-xs);
  color: var(--muted);
  margin: 0;
}

.bg-empty {
  text-align: center;
  padding: 2rem var(--space-4);
}

.bg-color-row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: 0.625rem;
  background: var(--surface-2);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.bg-color-input {
  width: 44px;
  height: 44px;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.bg-color-hex {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--foreground);
  letter-spacing: 0.02em;
}

.bg-color-presets {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: var(--space-1);
}

.bg-color-preset {
  aspect-ratio: 1;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  cursor: pointer;
  padding: 0;
  transition: transform 140ms ease, border-color 140ms ease;
}

.bg-art-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--space-2);
  max-height: 320px;
  overflow-y: auto;
  padding: 2px;
}

.bg-art-thumb {
  aspect-ratio: 1;
  background: var(--surface-2);
  border: 2px solid transparent;
  border-radius: var(--radius-sm);
  padding: 0;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 140ms ease, transform 140ms ease;
}

.bg-art-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
  display: block;
}

.bg-art-thumb-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background: var(--surface-2);
  color: var(--muted);
}

.bg-art-thumb-empty .icon {
  width: var(--icon-md);
  height: var(--icon-md);
}

.bg-art-thumb.active {
  border-color: var(--primary);
  box-shadow: 0 0 0 2px color-mix(in oklab, var(--primary) 35%, transparent);
}

.bg-art-thumb:not(:disabled):hover {
  border-color: var(--primary);
  transform: translateY(-1px);
}

</style>

<style>

.png-modal {
  max-width: 360px;
}
</style>
