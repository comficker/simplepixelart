import {defineStore} from 'pinia'
import type {AnimationTag, EditorData, Layer, SharedPage} from "~/types";
import {useNativeFetch} from "~/composables/useCustomFetch";
import {useHasWork} from "~/composables/useHasWork";
import {failReason, track, trackFeature} from "~/composables/useTrack";
import {cloneDeep, generateUUID, getStorageItem, key2Point, setWorkspaces, sharedPage2EditorData} from "~/helper/utils";
import {DEFAULT_EDITOR_DATA} from "~/helper/constants";
import {markRaw, ref, shallowRef, toRaw, watch} from "vue";
import {layers2MapNumbers} from "~/helper/canvas";
import {hexColorDelta, isSameColor, rgbToHex, tintHex} from "~/helper/color";
import {capColors, type Cell, importFileGrid, importOriginalGrid, MAX_IMPORT_COLORS, shouldIgnoreColor} from "~/helper/pixel";
import {fpsFromDurations, gifToFrames} from "~/helper/pixel/gif";
import {loadWorkspaceFull, saveWorkspaceFull, clearWorkspaceFull} from "~/helper/workspaceSnapshot";
import {autoErase, autoPaint, autoReflow, cellOf, gridOf, originOf, type AutoLayer, type BrushGrid, type BrushSet} from "~/helper/tileBrush";
import {
    colorCells, flipBox, type Pt, type Remap, scaleBox, shadeStep, type ShapeKind, turnBox, fitBox, spinBox, type Box, type Pull,
    ditherPast,
    growCells,
    outlineCells,
} from "~/helper/drawTools";
import {type AseSprite, isAsepriteFile, readAseprite} from "~/helper/aseprite";
import {toast} from "vue-sonner";

/** What the server answered to a save, and the id the piece had before it. */
export type CloudSave = { piece: string, result: Pick<SharedPage, 'id' | 'id_string' | 'status' | 'updated'> | null }
/** What a window of the editor leaves to the next one (useEditorHandover):
 *  work the cloud has not got, and a piece whose upload is still under way. */
export type Debt = { unsaved: boolean, uploading: string | null }

export const useEditor = defineStore('editor', () => {
    const auth = useAuthStore()
    // Captured at setup: toasts below fire after awaits, outside the Nuxt context.
    const {$i18n} = useNuxtApp()

    const {markHasWork} = useHasWork()
    const localTs = useLocalTilesets()

    function markRawPixels(ed: EditorData): EditorData {
        ed.layers?.forEach(l => { l.pixels = markRaw(l.pixels || {}) })
        ed.meta?.animation?.frames?.forEach(f => {
            f.layers?.forEach(l => { l.pixels = markRaw(l.pixels || {}) })
        })
        ed.meta?.animation?.shared?.forEach(l => { l.pixels = markRaw(l.pixels || {}) })
        return ed
    }

    const editorData = ref<EditorData>(markRawPixels({
        ...cloneDeep(DEFAULT_EDITOR_DATA),
        id: generateUUID(),
        updated: new Date().toISOString()
    }));
    const virtualLayer = ref<Layer>({
        // Normally hidden from the layer list, but an auto-save that lands
        // mid-drag persists it — the pixels live only here while a selection
        // floats, so dropping it would lose them. Give it a name that reads
        // sensibly if the user ever does meet it.
        name: 'Moved selection',
        _virtual: true,
        pixels: markRaw({}),
        x: 0,
        y: 0
    });

    // What the user should be told they have: the floating-selection layer is
    // spliced into editorData.layers while a selection is being moved, and
    // counting it made the editor claim an extra layer.
    const layerCount = computed(() =>
        editorData.value.layers.filter(l => !l._virtual).length)

    const localWS = shallowRef<{ [key: string]: EditorData }>({})

    const histories = shallowRef<{
        [key: string]: {
            data: EditorData[],
            index: number,
            updated: string | number
        }
    }>({})

    const MAX_HISTORY = 50;
    // The API's ceiling on a save (apps/coloring/api/limits.py), in JSON characters.
    const MAX_SAVE_CHARS = 2 * 1024 * 1024
    const history = shallowRef<EditorData[]>([]);
    const historyIndex = ref(-1);

    type Board = {
        id: string
        x: number
        y: number
        data: EditorData
        history: EditorData[]
        historyIndex: number
        currentLayerIndex: number
        currentFrameIndex: number
    }
    const boards = ref<Board[]>([])
    const activeBoardId = ref('')
    const boardsRev = ref(0)
    // Set when a board's local id is replaced by its cloud id on first save:
    // the same board under a new key. Anything keyed by board id (the agent's
    // conversations) follows it from here, and only from here -- a board id
    // disappearing for any other reason (opening another piece, a new canvas,
    // leaving the editor) is a different board, not this one renamed.
    const boardRenumbered = shallowRef<{ from: string; to: string } | null>(null)
    // The art pixel under the pointer (status bar readout); null off the art.
    const hoverCell = shallowRef<{ x: number; y: number } | null>(null)

    function stashActiveBoard() {
        const cur = boards.value.find(b => b.id === activeBoardId.value)
        if (!cur) return
        cur.data = editorData.value
        cur.history = history.value
        cur.historyIndex = historyIndex.value
        cur.currentLayerIndex = currentLayerIndex.value
        cur.currentFrameIndex = currentFrameIndex.value
    }

    function loadBoardLive(b: Board) {
        activeBoardId.value = b.id
        editorData.value = b.data
        history.value = b.history
        historyIndex.value = b.historyIndex
        currentLayerIndex.value = b.currentLayerIndex
        currentFrameIndex.value = b.currentFrameIndex
        markRawPixels(editorData.value)
        linkActiveFrame()
        selectionState.value.bounds.active = false
        selectionState.value.selecting = false
        layerActive.value = false
        nothingSelected.value = false
        sharedRev.value++
        markFullRedraw()
        drawTurn.value++
        boardsRev.value++
    }

    function initBoardsFromCurrent() {
        boards.value = [{
            id: editorData.value.id.toString(),
            x: 0, y: 0,
            data: editorData.value,
            history: history.value,
            historyIndex: historyIndex.value,
            currentLayerIndex: currentLayerIndex.value,
            currentFrameIndex: currentFrameIndex.value,
        }]
        activeBoardId.value = boards.value[0]!.id
        boardsRev.value++
    }

    function setActiveBoard(id: string) {
        if (id === activeBoardId.value) return
        endTint()
        const next = boards.value.find(b => b.id === id)
        if (!next) return
        stashActiveBoard()
        loadBoardLive(next)
        saveWorkspaceLayout()
    }

    function nextBoardX(): number {
        const gap = 8
        let x = 0
        for (const b of boards.value) x = Math.max(x, b.x + b.data.width + gap)
        return x
    }

    function pushBoard(data: EditorData, pos?: { x: number, y: number }): string {
        stashActiveBoard()
        const x = pos ? Math.round(pos.x) : nextBoardX()
        const y = pos ? Math.round(pos.y) : 0
        const board: Board = {
            id: data.id.toString(), x, y, data,
            history: [], historyIndex: -1, currentLayerIndex: 0, currentFrameIndex: 0,
        }
        boards.value.push(board)
        loadBoardLive(board)
        saveState(false)
        board.history = history.value
        board.historyIndex = historyIndex.value
        saveWorkspaceLayout()
        boardAddedRev.value++
        return board.id
    }

    function addBoard(width = 16, height = 16, pos?: { x: number, y: number }): string {
        const w = Math.max(1, Math.min(256, Math.round(width) || 16))
        const h = Math.max(1, Math.min(256, Math.round(height) || 16))
        const data = markRawPixels({
            ...cloneDeep(DEFAULT_EDITOR_DATA),
            id: generateUUID(),
            width: w, height: h,
            updated: new Date().toISOString(),
        })
        return pushBoard(data, pos)
    }

    function addBoardWithData(data: EditorData, pos?: { x: number, y: number }): string {
        const existing = boards.value.find(b => b.id === data.id.toString())
        if (existing) { setActiveBoard(existing.id); return existing.id }
        return pushBoard(markRawPixels(data), pos)
    }

    function moveBoard(id: string, x: number, y: number) {
        const b = boards.value.find(b => b.id === id)
        if (!b) return
        // Not whole art pixels: zoomed in, one is dozens of screen px, and a
        // dragged board stood still and then jumped.
        b.x = Math.round(x * 100) / 100
        b.y = Math.round(y * 100) / 100
    }

    function removeBoard(id: string) {
        if (boards.value.length <= 1) return
        const idx = boards.value.findIndex(b => b.id === id)
        if (idx < 0) return
        const wasActive = activeBoardId.value === id
        boards.value.splice(idx, 1)
        if (wasActive) loadBoardLive(boards.value[Math.max(0, idx - 1)]!)
        else boardsRev.value++
        saveWorkspaceLayout()
    }

    function boardLayoutEntry(b: Board) {
        const data = b.id === activeBoardId.value ? editorData.value : b.data
        return { id: String(b.id), x: b.x, y: b.y, bg: data?.meta?.bg ?? null, iso: data?.meta?.iso ?? null }
    }

    // Another window of the editor is in use (useEditorHandover): what this
    // one holds may be old, so it must not write it.
    const suspended = ref(false)

    function saveWorkspaceLayout() {
        if (suspended.value) return
        try {
            localStorage.setItem('workspace_layout', JSON.stringify({
                boards: boards.value.map(boardLayoutEntry),
                activeIndex: Math.max(0, boards.value.findIndex(b => b.id === activeBoardId.value)),
            }))
        } catch {  }

        if (boards.value.length <= 1) {
            void clearWorkspaceFull()
            return
        }
        const payload = {
            boards: boards.value.map(b => {
                const data = b.id === activeBoardId.value ? editorData.value : b.data
                return {x: b.x, y: b.y, data: cloneDeep(toRaw(data))}
            }),
            activeIndex: Math.max(0, boards.value.findIndex(b => b.id === activeBoardId.value)),
        }
        void saveWorkspaceFull(payload)
    }

    async function restoreWorkspaceLayout(preferId?: string) {
        const payload = await loadWorkspaceFull()
        if (!payload || !Array.isArray(payload.boards) || payload.boards.length <= 1) return
        const fresh = preferId ? boards.value.find(b => b.id === preferId) : undefined
        const rebuilt: Board[] = payload.boards
            .filter((e: any) => e && e.data)
            .map((e: any) => {
                const data = markRawPixels(e.data as EditorData)
                return {
                    id: (data.id ?? generateUUID()).toString(),
                    x: e.x || 0, y: e.y || 0, data,
                    history: [], historyIndex: -1, currentLayerIndex: 0, currentFrameIndex: 0,
                }
            })
        if (rebuilt.length <= 1) return
        let ai = Math.min(rebuilt.length - 1, Math.max(0, payload.activeIndex || 0))
        if (fresh) {
            const idx = rebuilt.findIndex(b => b.id === fresh.id)
            if (idx >= 0) {
                rebuilt[idx] = {...fresh, x: rebuilt[idx]!.x, y: rebuilt[idx]!.y}
                ai = idx
            } else {
                const gap = 8
                let x = 0
                for (const b of rebuilt) x = Math.max(x, b.x + b.data.width + gap)
                rebuilt.push({...fresh, x, y: 0})
                ai = rebuilt.length - 1
            }
        }
        boards.value = rebuilt
        loadBoardLive(rebuilt[ai]!)
        history.value = []; historyIndex.value = -1; saveState(false)
        rebuilt[ai]!.history = history.value
        rebuilt[ai]!.historyIndex = historyIndex.value
        if (fresh) saveWorkspaceLayout()
    }

    function applyWorkspaceLayoutOverlay() {
        let layout: any
        try { layout = JSON.parse(localStorage.getItem('workspace_layout') || 'null') } catch { return }
        if (!layout || !Array.isArray(layout.boards)) return
        const byId = new Map<string, any>(layout.boards.map((e: any) => [String(e.id), e]))
        let touched = false
        for (const b of boards.value) {
            const e = byId.get(String(b.id))
            if (!e) continue
            b.x = Number(e.x) || 0
            b.y = Number(e.y) || 0
            const data = b.id === activeBoardId.value ? editorData.value : b.data
            if (data) {
                if (!data.meta) data.meta = {}
                if (e.bg) data.meta.bg = { ...e.bg }
                if (e.iso) data.meta.iso = { ...e.iso }
            }
            touched = true
        }
        if (touched) boardsRev.value++
    }

    const currentTool = ref("brush");
    const brushSize = ref(1);
    const mirrorHorizontal = ref(false);
    const mirrorVertical = ref(false);
    // The right button is held: the tool in hand erases (see inkIndex).
    const erasing = ref(false);
    // Drawing over one edge goes on at the opposite one.
    const seamless = ref(false);
    const shapeKind = ref<ShapeKind>('line');
    const shapeFilled = ref(false);
    const selectMode = ref<'rect' | 'lasso' | 'color'>('rect');
    const shadeDir = ref<1 | -1>(-1);

    const stampData = shallowRef<{
        key: string
        name: string
        w: number
        h: number
        cells: (string | null)[][]
    } | null>(null)

    function setStamp(s: typeof stampData.value) {
        stampData.value = s
        if (!s) tileBrush.value = null
    }

    type StampCells = NonNullable<typeof stampData.value>

    /** Lays `s` down with its top-left pixel at (left, top), clipped to the
     *  canvas and any selection -- or, erasing, empties what it covers. */
    function paintCells(s: StampCells, left: number, top: number, erase = false) {
        const colors = editorData.value.colors
        const indexOf: Record<string, number> = {}
        for (let sy = 0; sy < s.h; sy++) {
            const row = s.cells[sy]
            if (!row) continue
            for (let sx = 0; sx < s.w; sx++) {
                const hex = row[sx]
                if (!hex) continue
                const px = left + sx
                const py = top + sy
                if (px < 0 || px >= editorData.value.width || py < 0 || py >= editorData.value.height) continue
                if (selectionState.value.bounds.active && !checkKeyInSelection(`${px}_${py}`)) continue
                if (erase) setPixelByIndex(px, py, -1)
                else setPixelByIndex(px, py, indexOf[hex] ?? (indexOf[hex] = findOrCreateColor(hex, colors)))
            }
        }
    }

    /** The art brush, free: centred on (x, y). */
    function stampAt({x, y}: { x: number; y: number }) {
        const s = stampData.value
        if (!s) return
        paintCells(s, x - Math.floor((s.w - 1) / 2), y - Math.floor((s.h - 1) / 2), brushErase.value)
        drawTurn.value++
    }

    // ── The art brush on a tileset's grid ────────────────────────────────
    // What a tileset puts in the brush (see helper/tileBrush): the set, the
    // tile it shows (`stampData`, flipped as it will land), and for a random
    // group the tiles it scatters, for a terrain every piece it may lay.
    // How it lands -- free or snapped, square or iso, flipped, erasing -- is
    // the user's and outlives a change of brush.
    const tileBrush = shallowRef<{
        set: BrushSet
        tileId: number
        randomId: string | null
        terrainId: string | null
        variants: StampCells[]
        pieces: Map<number, StampCells>
    } | null>(null)
    const brushSnap = ref(false)
    const brushIso = ref(false)
    const brushFlipH = ref(false)
    const brushFlipV = ref(false)
    const brushErase = ref(false)
    const brushRecents = ref<number[]>([])

    const brushGrid = computed<BrushGrid | null>(() =>
        tileBrush.value ? gridOf(tileBrush.value.set, brushSnap.value, brushIso.value) : null)

    /** The terrain the brush paints: when it holds one and the grid is square. */
    const activeTerrain = computed(() => {
        const tb = tileBrush.value, g = brushGrid.value
        if (!tb?.terrainId || !g || g.iso) return null
        return tb.set.terrains.find(t => t.id === tb.terrainId) || null
    })

    function setTileBrush(next: typeof tileBrush.value, shown: StampCells | null) {
        tileBrush.value = next
        stampData.value = shown
    }

    function brushCellAt(x: number, y: number) {
        const g = brushGrid.value
        return g ? cellOf(g, x, y) : null
    }

    /** Where the shown tile lands for grid cell (c, r). */
    function brushOrigin(c: number, r: number) {
        const g = brushGrid.value, s = stampData.value
        return g && s ? originOf(g, c, r, s.w, s.h) : null
    }

    function gridBounds(g: BrushGrid) {
        return {cols: Math.ceil(editorData.value.width / g.w), rows: Math.ceil(editorData.value.height / g.h)}
    }

    /** Empties grid cell (c, r) of the active layer, inside any selection. */
    function clearCell(c: number, r: number, g: BrushGrid) {
        const {width, height} = editorData.value
        for (let y = Math.max(0, r * g.h); y < Math.min(height, (r + 1) * g.h); y++) {
            for (let x = Math.max(0, c * g.w); x < Math.min(width, (c + 1) * g.w); x++) {
                if (selectionState.value.bounds.active && !checkKeyInSelection(`${x}_${y}`)) continue
                setPixelByIndex(x, y, -1)
            }
        }
    }

    // `meta.autotile.layers[<layer name>]`: the terrain painted per cell and
    // the piece it resolved to, so a later stroke -- here or on mobile --
    // picks edges that fit what is already there. A layer last auto-tiled
    // with another tileset or grid starts afresh.
    function autoLayerOf(set: BrushSet, g: BrushGrid): AutoLayer {
        const name = editorData.value.layers[currentLayerIndex.value]?.name || ''
        const j = (editorData.value.meta as any)?.autotile?.layers?.[name]
        if (!j || j.tileset !== set.id_string || j.w !== g.w || j.h !== g.h) return {terrain: {}, cells: {}}
        return {terrain: {...(j.terrain || {})}, cells: {...(j.cells || {})}}
    }

    function storeAutoLayer(set: BrushSet, g: BrushGrid, l: AutoLayer) {
        const name = editorData.value.layers[currentLayerIndex.value]?.name || ''
        const meta: any = editorData.value.meta || (editorData.value.meta = {} as any)
        const layers = {...(meta.autotile?.layers || {})}
        if (!Object.keys(l.terrain).length && !Object.keys(l.cells).length) delete layers[name]
        else layers[name] = {tileset: set.id_string, w: g.w, h: g.h, terrain: l.terrain, cells: l.cells}
        if (Object.keys(layers).length) meta.autotile = {...(meta.autotile || {}), layers}
        else delete meta.autotile
    }

    /** Redraws the cells whose terrain piece changed. A cell is its piece's
     *  alone: what was there goes first, so an edge piece with transparent
     *  corners does not show the full piece under it. */
    function repaintTerrain(l: AutoLayer, changed: Set<string>, g: BrushGrid, pieces: Map<number, StampCells>) {
        for (const k of changed) {
            const [c, r] = k.split('_').map(Number) as [number, number]
            clearCell(c, r, g)
            const piece = pieces.get(l.cells[k] as number)
            if (piece) paintCells(piece, c * g.w, r * g.h)
        }
    }

    /** A tile laid by hand takes its cell from the terrain painted there, as
     *  in the tilemap editor: the mark goes, the neighbours re-pick their
     *  edges. Left, the mark made the next stroke think the cell painted. */
    function yieldTerrain(c: number, r: number, g: BrushGrid) {
        const tb = tileBrush.value!
        if (!tb.set.terrains.length) return
        const l = autoLayerOf(tb.set, g)
        const k = `${c}_${r}`
        if (!(k in l.terrain) && !(k in l.cells)) return
        delete l.terrain[k]
        delete l.cells[k]
        const changed = autoReflow(l, tb.set.terrains, c, r, gridBounds(g))
        // A corner terrain next door spills in again: the hand-laid tile stays.
        delete l.cells[k]
        changed.delete(k)
        repaintTerrain(l, changed, g, tb.pieces)
        storeAutoLayer(tb.set, g, l)
    }

    /** Lays one grid cell down: a tile (a random group's pick), or a cell of
     *  the terrain, which repaints whichever neighbours it changes. Erasing,
     *  takes it away instead. */
    function placeTile(c: number, r: number) {
        const tb = tileBrush.value, g = brushGrid.value, shown = stampData.value
        if (!tb || !g || !shown) return
        if (brushErase.value) {
            if (g.iso) {
                // Tiles overlap on the iso grid: only what the brush covers.
                const o = originOf(g, c, r, shown.w, shown.h)
                paintCells(shown, o.x, o.y, true)
            } else {
                const l = autoLayerOf(tb.set, g)
                const changed = autoErase(l, tb.set.terrains, c, r, gridBounds(g))
                clearCell(c, r, g)
                changed.delete(`${c}_${r}`)
                repaintTerrain(l, changed, g, tb.pieces)
                storeAutoLayer(tb.set, g, l)
            }
        } else if (activeTerrain.value) {
            const l = autoLayerOf(tb.set, g)
            const changed = autoPaint(l, tb.set.terrains, activeTerrain.value.id, c, r, gridBounds(g))
            repaintTerrain(l, changed, g, tb.pieces)
            storeAutoLayer(tb.set, g, l)
        } else {
            const v = tb.variants.length ? tb.variants[Math.floor(Math.random() * tb.variants.length)]! : shown
            if (!g.iso) yieldTerrain(c, r, g)
            const o = originOf(g, c, r, v.w, v.h)
            paintCells(v, o.x, o.y)
        }
        drawTurn.value++
    }

    function setBrushSize(size: number) {
        brushSize.value = Math.min(8, Math.max(1, Math.floor(size) || 1));
    }

    const bgConfig = computed(() => {
        const bg = editorData.value?.meta?.bg;
        return {
            type: bg?.type ?? 'none',
            color: bg?.color ?? '#FFFFFF',
            artId: bg?.artId ?? '',
            artUrl: bg?.artUrl ?? '',
        };
    });

    function setBg(partial: Partial<{ type: 'none' | 'transparent' | 'solid' | 'art'; color: string; artId: string; artUrl: string }>) {
        if (!editorData.value) return;
        if (!editorData.value.meta) editorData.value.meta = {};
        const next = { ...bgConfig.value, ...partial };
        editorData.value.meta.bg = next;
        for (const b of boards.value) {
            if (b.id === activeBoardId.value) continue;
            const meta = b.data.meta || (b.data.meta = {});
            meta.bg = { ...next };
        }
        boardsRev.value++;
        saveState();
        saveWorkspaceLayout();
    }

    function setArtTileset(id: string | null, tid?: number | string | null) {
        if (!editorData.value) return;
        const meta = {...(editorData.value.meta || {})};
        if (id) meta.tileset = {id, ...(tid != null ? {tid} : {})};
        else delete meta.tileset;
        editorData.value.meta = meta;
        save();
    }

    const currentColorIndex = ref(0);
    const pickedColorIndex = ref<number | null>(null);
    /* The second colour is the one in hand before this one: X swaps them and
       a gradient runs from one to the other. Kept as a hex, which outlives a
       palette that is reordered. The eraser is no colour: coming back from it
       leaves the pair as it was. */
    const heldColor = ref('')
    const secondHex = ref('')
    watch(currentColorIndex, (now, was) => {
        const colors = editorData.value.colors
        const before = was >= 0 ? colors[was] : heldColor.value
        if (now < 0) heldColor.value = before ?? ''
        else if (before && before !== colors[now]) secondHex.value = before
    }, {flush: 'sync'})
    // An undo or another board can leave a shorter palette: painting on with a
    // colour it doesn't have left pixels nobody could see.
    watch(() => editorData.value.colors.length, n => {
        if (currentColorIndex.value >= n) currentColorIndex.value = n - 1
    }, {flush: 'sync'})
    // A color that changes in place, by hand or by an undo, is still the second.
    watch(() => editorData.value.colors.slice(), (now, was) => {
        const i = was.indexOf(secondHex.value)
        if (i >= 0 && now.length === was.length && !now.includes(secondHex.value)) secondHex.value = now[i]!
    }, {flush: 'sync'})
    const secondColorIndex = computed(() => {
        const colors = editorData.value.colors, now = currentColorIndex.value
        const i = colors.indexOf(now < 0 ? heldColor.value : secondHex.value)
        return i >= 0 && i !== now ? i : colors.findIndex((_, n) => n !== now)
    })
    function swapColors() {
        if (secondColorIndex.value >= 0) useColor(secondColorIndex.value)
    }
    const currentLayerIndex = ref(0);
    const drawTurn = ref(0)
    // Bumped when a board is added and made active. The camera lives in the
    // editor component, so every in-component add pairs itself with a fit;
    // boards added from inside the store (the agent, paste, file import) had
    // no such pairing and went active off-screen — the rail showed the new
    // art while the canvas still showed the board we came from.
    const boardAddedRev = ref(0)

    const MAX_FRAMES = 64
    // An animated GIF wider or taller than this after its pixel grid is read
    // back is footage, not sprite art: import it as one still image instead.
    const MAX_GIF_SIDE = 256
    const currentFrameIndex = ref(0)
    // The layer index is set from many places (board switch, undo, frame
    // change, layer delete) and editorData.layers is swapped under it; any
    // one of them leaving it past the end crashed the next read of
    // layers[currentLayerIndex] ("reading 'pixels'", "reading 'x'" in GA).
    // Clamp synchronously whenever either side changes.
    watch(
        [currentLayerIndex, () => editorData.value.layers?.length ?? 0],
        ([i, n]) => {
            if (i > 0 && i >= n) currentLayerIndex.value = Math.max(0, n - 1)
        },
        {flush: 'sync'},
    )
    const onionSkin = ref(false)
    const isPlaying = ref(false)
    const sharedRev = ref(0)
    const frames = computed(() => editorData.value.meta?.animation?.frames ?? [])
    const frameCount = computed(() => frames.value.length)
    const isAnimated = computed(() => frameCount.value > 1)
    const fps = computed(() => editorData.value.meta?.animation?.fps ?? 10)
    const loopAnimation = computed(() => editorData.value.meta?.animation?.loop ?? true)
    const sharedLayers = computed(() => editorData.value.meta?.animation?.shared ?? [])
    const editingShared = computed(() => currentFrameIndex.value === -1)

    const tags = computed(() => editorData.value.meta?.animation?.tags ?? [])
    const activeTagId = ref<string | null>(null)
    const activeTag = computed(() => tags.value.find(t => t.id === activeTagId.value) ?? null)

    const TAG_COLORS = ['#E4572E', '#17BEBB', '#2E86AB', '#A846A0', '#76B041', '#FFC914']

    function addTag(from?: number, to?: number) {
        ensureAnimation()
        const anim = editorData.value.meta!.animation!
        if (!anim.tags) anim.tags = []
        const last = anim.frames.length - 1
        const f = Math.max(0, Math.min(last, from ?? Math.max(0, currentFrameIndex.value)))
        const t = Math.max(f, Math.min(last, to ?? f))
        const tag: AnimationTag = {
            id: generateUUID(),
            name: `Tag ${anim.tags.length + 1}`,
            from: f,
            to: t,
            direction: 'forward',
            color: TAG_COLORS[anim.tags.length % TAG_COLORS.length]!,
        }
        anim.tags.push(tag)
        activeTagId.value = tag.id
        saveState()
        return tag
    }

    function updateTag(id: string, patch: Partial<AnimationTag>) {
        const anim = editorData.value.meta?.animation
        const tag = anim?.tags?.find(t => t.id === id)
        if (!anim || !tag) return
        Object.assign(tag, patch)
        const last = anim.frames.length - 1
        tag.from = Math.max(0, Math.min(last, Math.round(tag.from) || 0))
        tag.to = Math.max(tag.from, Math.min(last, Math.round(tag.to) || 0))
        if (!tag.name.trim()) tag.name = 'Tag'
        saveState()
    }

    function deleteTag(id: string) {
        const anim = editorData.value.meta?.animation
        if (!anim?.tags) return
        const i = anim.tags.findIndex(t => t.id === id)
        if (i < 0) return
        anim.tags.splice(i, 1)
        if (activeTagId.value === id) activeTagId.value = null
        saveState()
    }

    function shiftTagsOnInsert(k: number) {
        const anim = editorData.value.meta?.animation
        anim?.tags?.forEach(t => {
            if (t.from >= k) { t.from++; t.to++ }
            else if (t.to >= k - 1) t.to++
        })
    }

    function shiftTagsOnDelete(i: number) {
        const anim = editorData.value.meta?.animation
        if (!anim?.tags) return
        anim.tags.forEach(t => {
            if (t.from > i) { t.from--; t.to-- }
            else if (t.to >= i) t.to--
        })
        anim.tags = anim.tags.filter(t => t.to >= t.from && t.from >= 0)
        if (activeTagId.value && !anim.tags.some(t => t.id === activeTagId.value)) activeTagId.value = null
    }

    function ensureSharedStack() {
        const anim = editorData.value.meta?.animation
        if (!anim) return
        if (!anim.shared) anim.shared = []
        if (!anim.shared.length) anim.shared.push({name: 'Background', pixels: markRaw({}), x: 0, y: 0})
    }

    function forEachLayerOf(data: EditorData, fn: (layer: Layer) => void) {
        const anim = data.meta?.animation
        if (anim?.frames?.length) {
            anim.frames.forEach(f => f.layers?.forEach(fn))
            anim.shared?.forEach(fn)
        } else {
            data.layers.forEach(fn)
        }
    }

    function forEachLayer(fn: (layer: Layer) => void) {
        forEachLayerOf(editorData.value, fn)
    }

    // Nothing drawn on any layer of any frame. The server refuses to
    // publish such a piece (ART_EMPTY): it renders to nothing.
    function isBlank(): boolean {
        let drawn = false
        forEachLayer(layer => { if (!drawn && Object.keys(layer.pixels || {}).length) drawn = true })
        return !drawn
    }

    /* The boards a housekeeping op should act on. With nothing selected the
       canvas as a whole is the subject, so these run over every board
       instead of only the one being edited. */
    function housekeepingTargets(): EditorData[] {
        if (!nothingSelected.value || !boards.value.length) return [editorData.value]
        // The active board's stashed `data` can be a stale object, because
        // undo and redo replace editorData wholesale and only a board switch
        // stashes it back. Read the live one, the way the snapshot does.
        return boards.value.map(b => b.id === activeBoardId.value ? editorData.value : b.data)
    }

    function linkActiveFrame() {
        const anim = editorData.value.meta?.animation
        if (!anim?.frames?.length) return
        if (currentFrameIndex.value === -1) {
            ensureSharedStack()
            editorData.value.layers = anim.shared!
        } else {
            if (currentFrameIndex.value >= anim.frames.length) currentFrameIndex.value = anim.frames.length - 1
            if (currentFrameIndex.value < 0) currentFrameIndex.value = 0
            editorData.value.layers = anim.frames[currentFrameIndex.value]!.layers
        }
        if (currentLayerIndex.value >= editorData.value.layers.length) {
            currentLayerIndex.value = Math.max(0, editorData.value.layers.length - 1)
        }
    }

    function ensureAnimation() {
        if (!editorData.value.meta) editorData.value.meta = {}
        if (!editorData.value.meta.animation) {
            editorData.value.meta.animation = {
                fps: 10,
                loop: true,
                frames: [{id: generateUUID(), layers: editorData.value.layers, duration: 100}],
                shared: [],
            }
            currentFrameIndex.value = 0
        }
    }

    function setActiveFrame(i: number) {
        const anim = editorData.value.meta?.animation
        if (!anim?.frames?.length) return
        const wasShared = currentFrameIndex.value === -1
        if (i === -1) {
            ensureSharedStack()
            currentFrameIndex.value = -1
        } else {
            currentFrameIndex.value = Math.max(0, Math.min(anim.frames.length - 1, i))
        }
        if (wasShared && currentFrameIndex.value !== -1) sharedRev.value++
        linkActiveFrame()
        markFullRedraw()
        drawTurn.value++
    }

    function editShared() {
        ensureAnimation()
        setActiveFrame(-1)
    }

    function newBlankLayers(): Layer[] {
        return [{name: 'Layer 1', pixels: markRaw({}), x: 0, y: 0}]
    }

    function cloneLayers(layers: Layer[]): Layer[] {
        return cloneDeep(toRaw(layers)).map(l => {
            l.pixels = markRaw(l.pixels || {})
            return l
        })
    }

    function addFrame(duplicate = true) {
        ensureAnimation()
        const anim = editorData.value.meta!.animation!
        if (anim.frames.length >= MAX_FRAMES) {
            toast.error($i18n.t('c_PXEditor.maxFrames', {max: MAX_FRAMES}))
            return
        }
        // -1 is the shared (background) stack, which is no frame to copy:
        // add after the first frame instead of reading frames[-1].
        const at = Math.max(0, Math.min(anim.frames.length - 1, currentFrameIndex.value))
        const src = anim.frames[at]!
        const layers = duplicate ? cloneLayers(src.layers) : newBlankLayers()
        anim.frames.splice(at + 1, 0, {id: generateUUID(), layers, duration: src.duration ?? Math.round(1000 / fps.value)})
        shiftTagsOnInsert(at + 1)
        setActiveFrame(at + 1)
        saveState()
    }

    function duplicateFrame(i: number) {
        ensureAnimation()
        const anim = editorData.value.meta!.animation!
        if (anim.frames.length >= MAX_FRAMES) {
            toast.error($i18n.t('c_PXEditor.maxFrames', {max: MAX_FRAMES}))
            return
        }
        const src = anim.frames[i]
        if (!src) return
        anim.frames.splice(i + 1, 0, {id: generateUUID(), layers: cloneLayers(src.layers), duration: src.duration})
        shiftTagsOnInsert(i + 1)
        setActiveFrame(i + 1)
        saveState()
    }

    function deleteFrame(i: number) {
        const anim = editorData.value.meta?.animation
        if (!anim?.frames || anim.frames.length <= 1) return
        anim.frames.splice(i, 1)
        shiftTagsOnDelete(i)
        if (anim.frames.length === 1) {
            const survivor = anim.frames[0]!
            const shared = anim.shared || []
            editorData.value.layers = shared.length ? [...shared, ...survivor.layers] : survivor.layers
            currentFrameIndex.value = 0
            delete editorData.value.meta!.animation
            markFullRedraw()
            drawTurn.value++
        } else {
            let next = currentFrameIndex.value
            if (i < next) next--
            next = Math.min(next, anim.frames.length - 1)
            setActiveFrame(next)
        }
        saveState()
    }

    function moveFrame(from: number, to: number) {
        const anim = editorData.value.meta?.animation
        if (!anim?.frames) return
        if (to < 0 || to >= anim.frames.length || from === to) return
        const [f] = anim.frames.splice(from, 1)
        anim.frames.splice(to, 0, f!)
        currentFrameIndex.value = to
        linkActiveFrame()
        markFullRedraw()
        drawTurn.value++
        saveState()
    }

    /** Turns the order of the frames round: the picked tag's, or all. */
    function reverseFrames() {
        const anim = editorData.value.meta?.animation
        if (!anim?.frames) return
        const from = activeTag.value?.from ?? 0, to = activeTag.value?.to ?? anim.frames.length - 1
        if (to <= from) return
        anim.frames.splice(from, to - from + 1, ...anim.frames.slice(from, to + 1).reverse())
        const now = currentFrameIndex.value
        if (now >= from && now <= to) currentFrameIndex.value = from + to - now
        linkActiveFrame()
        markFullRedraw()
        drawTurn.value++
        saveState()
    }

    function setFrameDuration(i: number, ms: number) {
        const anim = editorData.value.meta?.animation
        const f = anim?.frames?.[i]
        if (!f) return
        const v = Math.max(10, Math.min(10000, Math.round(ms) || 100))
        if (allFrames.value) {
            anim!.frames.forEach(fr => { fr.duration = v })
        } else {
            f.duration = v
        }
        saveState()
    }

    function setFps(n: number) {
        ensureAnimation()
        editorData.value.meta!.animation!.fps = Math.max(1, Math.min(60, Math.round(n) || 10))
        saveState()
    }

    function toggleLoop() {
        ensureAnimation()
        const anim = editorData.value.meta!.animation!
        anim.loop = !anim.loop
        saveState()
    }

    let dirtyPixels = new Set<string>()
    let needFullRedraw = true
    function markDirtyPixel(cx: number, cy: number) { dirtyPixels.add(`${cx}_${cy}`) }
    function markFullRedraw() { needFullRedraw = true }
    function consumeRenderDirty(): { full: boolean; keys: Set<string> } {
        const keys = dirtyPixels
        const full = needFullRedraw
        dirtyPixels = new Set()
        needFullRedraw = false
        return { full, keys }
    }

    const selectionState = ref({
        selecting: false,
        start: {x: 0, y: 0},
        current: {x: 0, y: 0},
        // `mask` holds the cells of a selection that is not a plain rectangle,
        // counted from minX / minY so that it moves with them.
        bounds: {minX: 0, minY: 0, maxX: 0, maxY: 0, active: false} as {
            minX: number; minY: number; maxX: number; maxY: number; active: boolean; mask?: Set<string>
        }
    });

    const layerActive = ref(true)
    /* Nothing at all is selected: Esc, or a click on canvas where no board
       is. Distinct from the `board` scope you get by clicking a board's own
       chrome -- there the board is still the subject, which is why Copy
       takes the whole board and Delete removes it. Here no board is drawn
       as the one being edited, and the housekeeping commands treat the
       whole canvas as their subject.

       Every path that engages with a board clears it: picking a layer,
       switching board, clicking a board's chrome, or drawing on one. */
    const nothingSelected = ref(false)
    const activeScope = computed<'selection' | 'layer' | 'board'>(() => {
        if (selectionState.value.bounds.active) return 'selection'
        if (layerActive.value) return 'layer'
        return 'board'
    })
    function activateLayer(index?: number) {
        if (typeof index === 'number') currentLayerIndex.value = index
        layerActive.value = true
        nothingSelected.value = false
    }

    function selectNothing() {
        layerActive.value = false
        nothingSelected.value = true
        if (selectionState.value.bounds.active) {
            selectionState.value.bounds.active = false
            selectionState.value.selecting = false
        }
    }

    function ensureIsoMeta() {
        if (!editorData.value.meta) {
            editorData.value.meta = { iso: { mode: 'square', cell: { width: 2, height: 1 } } };
        }
        if (!editorData.value.meta.iso) {
            editorData.value.meta.iso = { mode: 'square', cell: { width: 2, height: 1 } };
        }
    }

    const validBounds = computed(() => {
        let width = editorData.value.width;
        let height = editorData.value.height;
        let x = 0;
        let y = 0;
        if (selectionState.value.bounds.active) {
            width = selectionState.value.bounds.maxX - selectionState.value.bounds.minX;
            height = selectionState.value.bounds.maxY - selectionState.value.bounds.minY;
            x = selectionState.value.bounds.minX;
            y = selectionState.value.bounds.minY;
        }
        return {
            width,
            height,
            x, y
        }
    })

    function checkKeyInSelection(key: string) {
        const {x, y} = key2Point(key)
        const startX = validBounds.value.x
        const startY = validBounds.value.y
        const endX = validBounds.value.x + validBounds.value.width
        const endY = validBounds.value.y + validBounds.value.height
        if (!(x >= startX && x <= endX && y >= startY && y <= endY)) return false
        const {active, mask} = selectionState.value.bounds
        return !active || !mask || mask.has(`${x - startX}_${y - startY}`)
    }

    /** Selects exactly these cells; none clears the selection. */
    function selectCells(cells: Set<string>) {
        const {width, height} = editorData.value
        let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1, count = 0
        const inside: Pt[] = []
        cells.forEach(key => {
            const p = key2Point(key)
            if (p.x < 0 || p.y < 0 || p.x >= width || p.y >= height) return
            inside.push(p)
            count++
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
            minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
        })
        selectionState.value.selecting = false
        if (!count) {
            selectionState.value.bounds = {minX: 0, minY: 0, maxX: 0, maxY: 0, active: false}
            return
        }
        const full = count === (maxX - minX + 1) * (maxY - minY + 1)
        selectionState.value.bounds = {
            minX, minY, maxX, maxY, active: true,
            mask: full ? undefined : markRaw(new Set(inside.map(p => `${p.x - minX}_${p.y - minY}`))),
        }
    }

    function selectionCells(): Set<string> {
        const {active, mask, minX, minY, maxX, maxY} = selectionState.value.bounds
        const {width, height} = editorData.value
        const out = new Set<string>()
        // What was dragged or scaled off the canvas is no part of it.
        if (active) for (let y = Math.max(0, minY); y <= Math.min(height - 1, maxY); y++) for (let x = Math.max(0, minX); x <= Math.min(width - 1, maxX); x++) {
            if (!mask || mask.has(`${x - minX}_${y - minY}`)) out.add(`${x}_${y}`)
        }
        return out
    }

    /** Selects `cells`, or adds them to the selection or takes them out. */
    function combineSelection(cells: Set<string>, how: '' | 'add' | 'sub') {
        if (!how) return selectCells(cells)
        const all = selectionCells()
        cells.forEach(key => { how === 'add' ? all.add(key) : all.delete(key) })
        selectCells(all)
    }

    const resizeSelection = (by: 1 | -1) => {
        if (selectionState.value.bounds.active) selectCells(growCells(selectionCells(), by))
    }

    /** The outline goes, its place is kept for `reselect`. */
    function deselect() {
        selectionState.value.bounds.active = false
        selectionState.value.selecting = false
    }
    function reselect() {
        const b = selectionState.value.bounds
        if (b.active || !(b.maxX || b.maxY || b.mask)) return
        b.active = true
        nothingSelected.value = false
        layerActive.value = true
        selectCells(selectionCells())
    }

    function selectAll() {
        const {width, height} = editorData.value
        nothingSelected.value = false
        layerActive.value = true
        selectionState.value.selecting = false
        selectionState.value.bounds = {minX: 0, minY: 0, maxX: width - 1, maxY: height - 1, active: true}
    }

    function invertSelection() {
        if (!selectionState.value.bounds.active) return selectAll()
        const {width, height} = editorData.value
        const rest = new Set<string>()
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            if (!checkKeyInSelection(`${x}_${y}`)) rest.add(`${x}_${y}`)
        }
        selectCells(rest)
    }

    /** Everything of the colour at `p` on the current layer: the patch it is
     *  in, or with `colorEverywhere` all of it on the canvas. */
    function selectColorAt(p: Pt, how: '' | 'add' | 'sub' = '') {
        const {width, height, layers} = editorData.value
        combineSelection(colorCells(layers[currentLayerIndex.value]!.pixels, p, width, height, !colorEverywhere.value), how)
    }

    // Fill and select by colour: the patch that touches the click, or every
    // pixel of the colour.
    const colorEverywhere = ref(false)
    const fillMode = ref<'solid' | 'gradient'>('solid')

    const layerLocked = computed(() => !!editorData.value.layers[currentLayerIndex.value]?.locked)

    function getContentInBound(isClear: boolean = false) {
        let output: { [key: string]: number } = {};
        if (isClear && layerLocked.value) return output;
        const layer = editorData.value.layers[currentLayerIndex.value]!
        if (selectionState.value.bounds.active) {
            const [inside, rest] = splitPixels(layer.pixels, selectionState.value.bounds)
            output = inside
            if (isClear) layer.pixels = markRaw(rest)
        } else {
            output = {...layer.pixels}
            if (isClear) layer.pixels = markRaw({})
        }
        return output;
    }

    /** A layer's pixels in a selection, and the rest of them. */
    function splitPixels(pixels: { [key: string]: number }, {minX, minY, maxX, maxY, mask}: Bounds) {
        const inside: { [key: string]: number } = {}, rest: { [key: string]: number } = {}
        for (const key of Object.keys(pixels)) {
            const {x, y} = key2Point(key)
            const into = x >= minX && x <= maxX && y >= minY && y <= maxY && (!mask || mask.has(`${x - minX}_${y - minY}`))
            ;(into ? inside : rest)[key] = pixels[key]!
        }
        return [inside, rest] as const
    }

    function resetEditorData() {
        editorData.value = markRawPixels({
            ...cloneDeep(DEFAULT_EDITOR_DATA),
            id: generateUUID(),
            updated: new Date().toISOString()
        })
        ensureIsoMeta();
        history.value = []
        historyIndex.value = -1
        saveState(false)
        initBoardsFromCurrent()
    }

    function validateEditorData(data: any): data is EditorData {
        return (
            typeof data === 'object' &&
            data !== null &&
            typeof data.id === 'string' &&
            typeof data.width === 'number' &&
            typeof data.height === 'number' &&
            Array.isArray(data.colors) &&
            Array.isArray(data.layers) &&
            data.layers.every((layer: any) =>
                typeof layer === 'object' &&
                typeof layer.name === 'string' &&
                typeof layer.x === 'number' &&
                typeof layer.y === 'number' &&
                typeof layer.pixels === 'object' &&
                layer.pixels !== null
            )
        );
    }

    function findOrCreateColor(hex: string, colors: string[]): number {
        const cleanHex = hex.replace("#", "");
        
        for (let i = 0; i < colors.length; i++) {
            if (isSameColor(colors[i]!.replace("#", ""), cleanHex)) {
                return i;
            }
        }
        
        colors.push(hex);
        return colors.length - 1;
    }

    function gridToEditorData(
        pxColor: (number[] | null)[][],
        ignoreColor: number[] | null,
        name = '',
        transparentHandled = false,
    ): EditorData | null {
        if (!pxColor?.length) return null;
        const maps_results: { [key: string]: number } = {};
        const colors: string[] = [];
        let maxWidth = 0;
        for (let y = 0; y < pxColor.length; y++) {
            const row = pxColor[y];
            if (!row) continue;
            maxWidth = Math.max(maxWidth, row.length);
            for (let x = 0; x < row.length; x++) {
                const cell = row[x];
                if (!cell) continue;
                const hex = rgbToHex(cell[0]!, cell[1]!, cell[2]!);
                if (!transparentHandled && shouldIgnoreColor(hex, ignoreColor)) continue;
                maps_results[`${x}_${y}`] = findOrCreateColor(hex, colors);
            }
        }
        if (!maxWidth) return null;
        const data = markRawPixels({
            ...cloneDeep(DEFAULT_EDITOR_DATA),
            id: generateUUID(),
            name,
            width: maxWidth,
            height: pxColor.length,
            updated: new Date().toISOString(),
        });
        data.layers[0]!.pixels = markRaw(maps_results);
        data.colors = colors.map(x => x.toUpperCase());
        return data;
    }

    function loadAnimationFrames(frameGrids: (number[] | null)[][][]) {
        const converted = framesToEditorData(frameGrids)
        if (converted) replaceCanvasWith(converted)
    }

    /** Frames (each a grid of RGB or empty) as one board: animated when there
     *  are two or more, a still otherwise. `durations` are per-frame ms, as a
     *  GIF carries them. */
    function framesToEditorData(
        frameGrids: (number[] | null)[][][],
        durations: number[] = [],
        name = '',
    ): EditorData | null {
        if (!frameGrids.length) return null

        const first = frameGrids[0]!
        const fh = first.length
        let fw = 0
        for (const row of first) fw = Math.max(fw, row?.length || 0)
        if (!fw || !fh) return null

        const colors: string[] = []
        const frames = frameGrids.slice(0, MAX_FRAMES).map((grid, n) => {
            const pixels: { [key: string]: number } = {}
            for (let y = 0; y < grid.length; y++) {
                const row = grid[y]
                if (!row) continue
                for (let x = 0; x < row.length; x++) {
                    const rgb = row[x]
                    if (!rgb) continue
                    pixels[`${x}_${y}`] = findOrCreateColor(rgbToHex(rgb[0]!, rgb[1]!, rgb[2]!), colors)
                }
            }
            return {
                id: generateUUID(),
                layers: [{name: 'Layer 1', pixels: markRaw(pixels), x: 0, y: 0}],
                duration: durations[n] || 100,
            }
        })

        const converted = markRawPixels({
            ...cloneDeep(DEFAULT_EDITOR_DATA),
            id: generateUUID(),
            name,
            updated: new Date().toISOString(),
            width: fw,
            height: fh,
        })
        converted.colors = colors.map(c => c.toUpperCase())
        if (frames.length > 1) {
            if (!converted.meta) converted.meta = {}
            converted.meta.animation = {
                fps: durations.length ? fpsFromDurations(durations) : 10, loop: true, frames, shared: [],
            }
        } else {
            converted.layers = frames[0]!.layers
        }
        return converted
    }

    /** An .aseprite file as a board: its layers, frames, tags and palette. */
    function aseToEditorData(sprite: AseSprite, name: string): EditorData {
        const colors: string[] = sprite.palette.length <= MAX_IMPORT_COLORS ? [...sprite.palette] : []
        const index = new Map<string, number>()
        colors.forEach((c, i) => { if (!index.has(c)) index.set(c, i) })
        // More colours than a board holds: the same reduction images get.
        const near = new Map<string, string>()
        const uses = sprite.frames.flatMap(f => f.cels.flatMap(cel => Object.values(cel)))
        if (new Set([...colors, ...uses]).size > MAX_IMPORT_COLORS) {
            colors.length = 0
            index.clear()
            const rgb = (hex: string): [number, number, number] => {
                const n = parseInt(hex.slice(1), 16)
                return [n >> 16, (n >> 8) & 255, n & 255]
            }
            const out = capColors([uses.map(rgb)]).grid[0]!
            uses.forEach((hex, i) => { if (!near.has(hex)) near.set(hex, rgbToHex(...out[i]!).toUpperCase()) })
        }
        const slot = (from: string) => {
            const hex = near.get(from) ?? from
            let i = index.get(hex)
            if (i === undefined) index.set(hex, i = colors.push(hex) - 1)
            return i
        }
        const layersOf = (f: AseSprite['frames'][number]): Layer[] =>
            (f.order ?? sprite.layers.map((_, i) => i)).map(i => {
                const {name, hidden} = sprite.layers[i]!
                const pixels: { [key: string]: number } = {}
                for (const key in f.cels[i]) pixels[key] = slot(f.cels[i]![key]!)
                return {name: name || `Layer ${i + 1}`, pixels: markRaw(pixels), x: 0, y: 0, ...(hidden ? {hidden: true} : {})}
            })
        const frames = sprite.frames.map(f => ({id: generateUUID(), layers: layersOf(f), duration: f.duration}))
        const data = markRawPixels({
            ...cloneDeep(DEFAULT_EDITOR_DATA),
            id: generateUUID(), name, width: sprite.width, height: sprite.height,
            updated: new Date().toISOString(),
        })
        if (colors.length) data.colors = colors
        if (frames.length > 1) {
            data.meta = {
                ...data.meta,
                animation: {
                    fps: fpsFromDurations(frames.map(f => f.duration)), loop: true, frames, shared: [],
                    tags: sprite.tags.map((tag, i) => ({...tag, id: generateUUID(), color: TAG_COLORS[i % TAG_COLORS.length]!})),
                },
            }
        } else if (frames[0]!.layers.length) {
            data.layers = frames[0]!.layers
        }
        return data
    }

    async function readAseFile(file: File): Promise<AseSprite | null> {
        const sprite = await readAseprite(await file.arrayBuffer(), MAX_FRAMES)
        return sprite.width && sprite.height && Math.max(sprite.width, sprite.height) <= MAX_GIF_SIDE ? sprite : null
    }

    /** Its frames flattened, for files joined into one animation. */
    function aseGrids(sprite: AseSprite): Cell[][][] {
        return sprite.frames.map(f => {
            const grid: Cell[][] = Array.from({length: sprite.height}, () => new Array<Cell>(sprite.width).fill(null))
            for (const i of f.order ?? sprite.layers.map((_, n) => n)) {
                if (sprite.layers[i]!.hidden) continue
                for (const key in f.cels[i]) {
                    const {x, y} = key2Point(key)
                    const n = parseInt(f.cels[i]![key]!.slice(1), 16)
                    grid[y]![x] = [n >> 16, (n >> 8) & 255, n & 255]
                }
            }
            return grid
        })
    }

    // An animated GIF read as frames, or null for a still, a GIF too big to
    // be pixel art (the caller then reads it as one image), or a browser
    // without ImageDecoder.
    async function gifFrames(file: File) {
        const anim = await gifToFrames(file)
        if (!anim || anim.width > MAX_GIF_SIDE || anim.height > MAX_GIF_SIDE) return null
        return anim
    }

    type ImportProcess = 'filter' | 'original'
    type ImportDest = 'boards' | 'frames' | 'replace'

    function readFileAsDataUrl(file: File): Promise<string> {
        return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
        });
    }

    async function fileToGrid(file: File, process: ImportProcess): Promise<(number[] | null)[][] | null> {
        const dataUrl = await readFileAsDataUrl(file);
        // "Original" keeps every pixel and refuses anything over 256px a side
        // (a photo, an upscaled export). Rather than import nothing, read it
        // the way the default mode does, which finds the pixel grid.
        const grid = process === 'original'
            ? (await importOriginalGrid(dataUrl)) ?? await importFileGrid(dataUrl)
            : await importFileGrid(dataUrl);
        return grid ? capImportColors(grid) : null;
    }

    // A photo keeps thousands of colours even at pixel size; cut it down so
    // what lands on the canvas is pixel art, and say so.
    function capImportColors(grid: (number[] | null)[][]) {
        const res = capColors(grid as Cell[][]);
        if (res.reduced) toast.info($i18n.t('c_PXEditor.colorsReduced', {count: MAX_IMPORT_COLORS}));
        return res.grid;
    }

    // A .json is either a whole editor board or the {colors, map} file the
    // "JSON" download writes. Only the first was accepted, so importing the
    // app's own export failed as unreadable.
    function jsonToEditorData(json: any, name: string): EditorData | null {
        if (!json || typeof json !== 'object') return null;
        if (Array.isArray(json.layers)) {
            const data = {...json, id: generateUUID()};
            if (!validateEditorData(data)) return null;
            return markRawPixels({
                ...cloneDeep(DEFAULT_EDITOR_DATA),
                ...data,
                updated: new Date().toISOString(),
            });
        }
        if (!Array.isArray(json.colors) || !json.map || typeof json.map !== 'object') return null;
        const pixels: Record<string, number> = {};
        let w = 0, h = 0;
        for (const [key, ci] of Object.entries(json.map)) {
            const [x, y] = key.split('_').map(Number);
            if (!Number.isInteger(x) || !Number.isInteger(y) || x! < 0 || y! < 0) continue;
            if (typeof ci !== 'number' || !json.colors[ci]) continue;
            pixels[key] = ci;
            w = Math.max(w, x! + 1);
            h = Math.max(h, y! + 1);
        }
        if (!w) return null;
        const data = markRawPixels({
            ...cloneDeep(DEFAULT_EDITOR_DATA),
            id: generateUUID(),
            name,
            width: typeof json.width === 'number' ? Math.max(w, json.width) : w,
            height: typeof json.height === 'number' ? Math.max(h, json.height) : h,
            colors: json.colors.map((c: any) => String(c).toUpperCase()),
            updated: new Date().toISOString(),
        });
        data.layers[0]!.pixels = markRaw(pixels);
        return data;
    }

    async function fileToEditorData(file: File, process: ImportProcess): Promise<EditorData | null> {
        const baseName = file.name.replace(/\.[^.]+$/, '')
        if (file.name.toLowerCase().endsWith('.json')) {
            try {
                return jsonToEditorData(JSON.parse(await file.text()), baseName);
            } catch {
                return null;
            }
        }
        try {
            if (isAsepriteFile(file)) {
                const sprite = await readAseFile(file);
                return sprite && aseToEditorData(sprite, baseName);
            }
            const anim = await gifFrames(file);
            if (anim) return framesToEditorData(anim.frames as (number[] | null)[][][], anim.durations, baseName);
            const grid = await fileToGrid(file, process);
            if (!grid) return null;
            return gridToEditorData(grid, null, baseName, true);
        } catch {
            return null;
        }
    }

    async function importFiles(
        files: File[],
        opts: { process: ImportProcess; dest: ImportDest },
    ): Promise<{ added: number; skipped: number }> {
        let added = 0;
        let skipped = 0;

        // One .aseprite file is its own animation: open it with its layers.
        const dest = opts.dest === 'frames' && files.length === 1 && isAsepriteFile(files[0]!) ? 'replace' : opts.dest;

        if (dest === 'frames') {
            const frameGrids: (number[] | null)[][][] = [];
            const frameMs: number[] = [];
            for (const file of files) {
                if (file.name.toLowerCase().endsWith('.json')) { skipped++; continue; }
                try {
                    if (isAsepriteFile(file)) {
                        const sprite = await readAseFile(file);
                        if (!sprite) { skipped++; continue; }
                        frameGrids.push(...aseGrids(sprite));
                        frameMs.push(...sprite.frames.map(f => f.duration));
                        continue;
                    }
                    const anim = await gifFrames(file);
                    if (anim) {
                        frameGrids.push(...anim.frames as (number[] | null)[][][]);
                        frameMs.push(...anim.durations);
                        continue;
                    }
                    const grid = await fileToGrid(file, opts.process);
                    if (grid) { frameGrids.push(grid); frameMs.push(100); }
                    else skipped++;
                } catch { skipped++; }
            }
            if (frameGrids.length) {
                const converted = framesToEditorData(frameGrids, frameMs);
                if (converted) replaceCanvasWith(converted);
                added = Math.min(frameGrids.length, MAX_FRAMES);
            }
            return {added, skipped};
        }

        if (dest === 'replace') {
            const data = files[0] ? await fileToEditorData(files[0], opts.process) : null;
            if (!data) return {added: 0, skipped: files.length};
            replaceCanvasWith(data);
            return {added: 1, skipped: files.length - 1};
        }

        for (const file of files) {
            const data = await fileToEditorData(file, opts.process);
            if (!data) { skipped++; continue; }
            addBoardWithData(data);
            added++;
        }
        return {added, skipped};
    }

    function replaceCanvasWith(converted: EditorData) {
        const idx = boards.value.findIndex(b => b.id === activeBoardId.value);
        editorData.value = converted;
        ensureIsoMeta();
        history.value = [];
        historyIndex.value = -1;
        currentLayerIndex.value = 0;
        currentFrameIndex.value = 0;
        // The new art may have fewer colours than the one in hand.
        currentColorIndex.value = Math.min(currentColorIndex.value, converted.colors.length - 1);
        if (editorData.value.meta?.animation) linkActiveFrame();
        if (idx >= 0) {
            const b = boards.value[idx]!;
            b.id = converted.id.toString();
            b.data = converted;
            b.history = [];
            b.historyIndex = -1;
            b.currentLayerIndex = 0;
            b.currentFrameIndex = 0;
            activeBoardId.value = b.id;
            boardsRev.value++;
        } else {
            initBoardsFromCurrent();
        }
        markFullRedraw()
        drawTurn.value++;
        saveState();
        saveWorkspaceLayout();
    }

    const insertFromGrid = (cells: (number[] | null)[][]) => {
        if (!cells?.length) return;

        const gh = cells.length;
        let gw = 0;
        for (const row of cells) gw = Math.max(gw, row?.length || 0);
        if (!gw) return;

        const cw = editorData.value.width;
        const ch = editorData.value.height;

        const den = (gw <= cw && gh <= ch)
            ? 1
            : Math.max(1, Math.ceil(Math.max(gw / cw, gh / ch)));
        const targetW = Math.max(1, Math.floor(gw / den));
        const targetH = Math.max(1, Math.floor(gh / den));
        const offsetX = Math.floor((cw - targetW) / 2);
        const offsetY = Math.floor((ch - targetH) / 2);

        const layer = editorData.value.layers[currentLayerIndex.value]!;
        const colors = editorData.value.colors;

        for (let ty = 0; ty < targetH; ty++) {
            const sy = Math.min(gh - 1, ty * den);
            const srcRow = cells[sy];
            if (!srcRow?.length) continue;
            for (let tx = 0; tx < targetW; tx++) {
                const sx = Math.min(srcRow.length - 1, tx * den);
                const cell = srcRow[sx];
                if (!cell) continue;

                const cx = offsetX + tx;
                const cy = offsetY + ty;
                if (cx < 0 || cy < 0 || cx >= cw || cy >= ch) continue;

                layer.pixels[`${cx - layer.x}_${cy - layer.y}`] =
                    findOrCreateColor(rgbToHex(cell[0]!, cell[1]!, cell[2]!), colors);
            }
        }

        editorData.value.colors = colors.map(x => x.toUpperCase());
        saveState();
    }

    async function insertImage() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';

        input.onchange = async (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = async (ev) => {
                try {
                    const dataUrl = ev.target?.result as string;
                    const grid = await importFileGrid(dataUrl);
                    if (grid) insertFromGrid(capImportColors(grid));
                } catch (error) {
                    console.error('Error inserting image:', error);
                }
            };
            reader.readAsDataURL(file);
        };

        input.click();
    }

    /* `inPlace` opens somebody else's piece as itself rather than as a copy
       of it -- what a moderator needs to fix a name or a stray pixel on work
       that is already published. Only staff get it: the API refuses the save
       for anyone else, and letting the editor believe otherwise would lose
       their work at the first save. */
    async function load(id: string | undefined, inPlace = false) {
        const asOwner = inPlace && !!auth.logged?.is_staff

        async function loadCloudPage(id: number | string) {
            try {
                const res = await useNativeFetch<SharedPage>(`/coloring/shared-pages/${id}/`)
                // Whatever this piece was already remixed from. Starting at
                // null meant saving a remix cleared the link back to its
                // source -- the badge on the art page reads this field.
                let template: number | null = res.template ?? null
                let tempId: string | number = res.id
                let idString = res.id_string
                const remix = !asOwner && auth.logged?.id !== res?.user?.id
                if (remix) {
                    template = res.id
                    tempId = generateUUID()
                    idString = ''
                }
                // A remix starts without the source's description: published
                // with it, the page is a duplicate the backend keeps out of
                // the index (SharedPage.is_indexable) until it says its own.
                return sharedPage2EditorData(res, {
                    id: tempId, id_string: idString, template,
                    ...(remix ? {desc: ''} : {}),
                })
            } catch (e: any) {
                const code = e?.statusCode ?? e?.response?.status
                if (code === 404 && typeof window !== 'undefined') {
                    toast.info($i18n.t('c_PXEditor.artworkDeletedNewCanvas'))
                }
                return {
                    ...cloneDeep(DEFAULT_EDITOR_DATA),
                    id: generateUUID(),
                    updated: new Date().toISOString()
                }
            }
        }

        const explicitId = !!id
        try {
            histories.value = getStorageItem('histories')
            localWS.value = getStorageItem('workspaces')
            if (!id) id = localStorage.getItem("workspace_current") || '';
            if (id) {
                const temp = localWS.value[id]
                if (temp) {
                    editorData.value = cloneDeep(temp)
                } else {
                    const localTile = localTs.findTileEd(id)
                    editorData.value = localTile ? localTile : await loadCloudPage(id)
                }
            }
            markRawPixels(editorData.value)
            currentFrameIndex.value = 0
            linkActiveFrame()
            ensureIsoMeta();
            const currentId = editorData.value.id.toString()
            const temp = histories.value[currentId]
            if (temp && temp.updated === editorData.value.updated) {
                history.value = temp.data
                historyIndex.value = temp.index
            } else {
                history.value = []
                historyIndex.value = -1
                saveState()
            }
            foldStrayVirtual()
            initBoardsFromCurrent()
            await restoreWorkspaceLayout(explicitId ? editorData.value.id.toString() : undefined)
            applyWorkspaceLayoutOverlay()
            // The canvas caches its pixel buffer against drawTurn, and the
            // component can mount and paint its first frame before this async
            // load finishes. Without a bump that empty first buffer is kept
            // for good: after a reload the art showed in the rail, the preview
            // and the layer thumbnails while the canvas stayed blank. The
            // multi-board path was safe only because restoreWorkspaceLayout
            // goes through loadBoardLive, which bumps it.
            markFullRedraw()
            drawTurn.value++
        } catch (error) {
            resetEditorData()
        }
    }

    // The tags each piece last saved with. Sending tags rewrites the piece's
    // tag rows server-side, so a save only carries them when they changed.
    const savedTags = new Map<string, string>()

    // Why the last save did not reach the server ('' when it did), so a
    // caller such as publish can tell a failed save from a finished one.
    const saveError = ref('')
    // Autosave retries every few seconds; one event per kind of failure.
    const reportedSaveFailures = new Set<string>()
    function reportSaveFailure(target: 'cloud' | 'local', reason: string, err?: any) {
        const key = `${target}:${reason}`
        if (reportedSaveFailures.has(key)) return
        reportedSaveFailures.add(key)
        // `online`: a "network" failure with the browser offline is the
        // user's connection; online, it is something between us and the API.
        const online = typeof navigator === 'undefined' ? '' : String(navigator.onLine)
        // For "network", the browser's own words ("Failed to fetch", "Load
        // failed", "NetworkError ...") tell offline, a dropped connection
        // and a blocked request apart.
        const detail = reason === 'network' ? String(err?.cause?.message || err?.message || '').slice(-80) : ''
        track('save_failed', {target, reason, online, ...(detail ? {detail} : {})})
    }
    // save_failed fires on the first failure, before any retry, so on its
    // own it cannot say whether the work ever reached the server. This is
    // the other half: a cloud save that went through after failing.
    let lastCloudFailure = ''

    /** Gives a piece the id and timestamps the server answered with, wherever
     *  this window holds it: `target` may no longer be the open copy. */
    function applyCloudSave({piece, result}: CloudSave, target?: EditorData) {
        if (!result) return
        const key = String(result.id)
        const promoted = boards.value.find(b => b.id === piece)
        const isOpen = String(editorData.value.id) === piece
        const copies = [target, isOpen ? editorData.value : null, promoted?.data].filter(Boolean) as EditorData[]
        for (const d of copies) {
            d.id = result.id
            d.id_string = result.id_string
            d.status = result.status
            d.updated = result.updated
        }
        if (key === piece) return
        ;(isOpen ? history.value : promoted?.history ?? []).forEach(item => {
            item.id = result.id
        })
        if (promoted) {
            promoted.id = key
            boardRenumbered.value = {from: piece, to: key}
            if (activeBoardId.value === piece) activeBoardId.value = key
            boardsRev.value++
            saveWorkspaceLayout()
        }
        // The storage belongs to the other window now; it is told as well.
        if (suspended.value || !localWS.value[piece]) return
        localWS.value[key] = Object.assign(localWS.value[piece], {id: result.id, id_string: result.id_string})
        delete localWS.value[piece]
        try {
            localStorage.setItem('workspaces', JSON.stringify(localWS.value))
            if (localStorage.getItem('workspace_current') === piece) localStorage.setItem('workspace_current', key)
        } catch (e) {
            console.warn('Failed to prune promoted local workspace:', e)
        }
    }

    function save2Local(target: EditorData) {
        // Signed in but the API cannot be reached: still their own piece, so
        // it keeps its public or private state.
        const forcePrivate = !auth.isLogged && !auth.hasSession
        if (forcePrivate) target.is_public = false
        const snapshot = cloneDeep(toRaw(target))
        if (forcePrivate) snapshot.is_public = false
        localWS.value[target.id.toString()] = snapshot
        let saved = false
        try { saved = setWorkspaces(localWS.value, target.id.toString()) } catch (e) {
            reportSaveFailure('local', failReason(e))
            return
        }
        if (!saved) {
            // A guest's only copy is this one: say so once, with the way out.
            // Signed in, the cloud has it and this is only a spare.
            if (!auth.isLogged && !reportedSaveFailures.has('local:storage_full')) {
                toast.error($i18n.t('c_PXEditor.storageFull'), {duration: 15000})
            }
            reportSaveFailure('local', 'storage_full')
        }
    }

    // One window of the editor passing the workspace to another.
    let saving: string | null = null
    let handovers = 0
    // Another window is still uploading this piece: a save from here would
    // race it, or store the piece twice while it has no id yet.
    let uploadingElsewhere: string | null = null
    let owedToCloud = false
    let settleTimer: ReturnType<typeof setTimeout> | null = null
    let settledHook: ((save: CloudSave) => void) | null = null
    const onSettled = (hook: typeof settledHook) => { settledHook = hook }

    /** Writes the open piece and the workspace to this device, now. */
    function keepLocal(): Debt {
        const unsaved = savePending || resaveQueued || owedToCloud || !!cloudRetryTimer
        if (unsaved || saving) {
            save2Local(editorData.value)
            localStorage.setItem('workspace_current', editorData.value.id.toString())
            saveWorkspaceLayout()
        }
        return {unsaved, uploading: saving ?? uploadingElsewhere}
    }

    /** Stops this window's saves. An upload under way still finishes, and
     *  `onSettled` passes its answer on. */
    function handOver(): Debt {
        const debt = keepLocal()
        handovers++
        if (saveTimer) clearTimeout(saveTimer)
        if (cloudRetryTimer) clearTimeout(cloudRetryTimer)
        if (settleTimer) clearTimeout(settleTimer)
        saveTimer = cloudRetryTimer = settleTimer = null
        savePending = resaveQueued = owedToCloud = false
        uploadingElsewhere = null
        return debt
    }

    function takeOver(debt: Debt | null) {
        if (!debt || !auth.isLogged) return
        // Its own upload from before: saves queue behind it as always.
        if (debt.uploading && !saveInFlight) {
            const piece = uploadingElsewhere = debt.uploading
            settleTimer = setTimeout(() => settle({piece, result: null}), 30000)
        }
        if (debt.unsaved) save()
    }

    /** The other window's upload ended. */
    function settle(cloudSave: CloudSave) {
        if (uploadingElsewhere !== cloudSave.piece) return
        uploadingElsewhere = null
        if (settleTimer) clearTimeout(settleTimer)
        settleTimer = null
        applyCloudSave(cloudSave)
        if (owedToCloud || !cloudSave.result) save()
        owedToCloud = false
    }

    async function performSave() {
        // The board this save is for. The requests below take a while, and
        // the user can open another board meanwhile; writing the answer to
        // whatever is open by then gave that board this one's id and slug.
        const target = editorData.value
        const piece = String(target.id)
        const turn = handovers
        let result: CloudSave['result'] = null

        async function save2Cloud() {
            const ed = toRaw(target)
            const anim = ed.meta?.animation
            const primaryLayers = anim?.frames?.length ? anim.frames[0]!.layers : ed.layers
            const tagsKey = JSON.stringify(ed.tags || [])
            // No map_numbers: it is every visible pixel again, and the server
            // rebuilds it from the layers. `lite` answers with just the
            // id, slug, status and timestamp read back below, not the piece.
            const payload: Record<string, any> = {
                name: ed.name || 'Untitled',
                desc: ed.desc || '',
                width: ed.width,
                height: ed.height,
                colors: ed.colors,
                layers: primaryLayers,
                template: ed.template,
                palette: ed.palette ?? null,
                id_string: ed.id_string,
                is_public: ed.is_public,
                is_base: !!ed.is_base,
                meta: ed.meta ?? {},
            }
            // The server only knows to skip hidden layers if it is handed
            // the flattened image instead of rebuilding it.
            if (primaryLayers.some(l => l.hidden)) {
                payload.map_numbers = layers2MapNumbers({...ed, layers: primaryLayers} as EditorData)
            }
            // The API refuses a save over 2MB (ART_TOO_LARGE). Find that out
            // here instead of uploading it first; the local copy still saves.
            if (JSON.stringify(payload).length > MAX_SAVE_CHARS) {
                throw Object.assign(new Error('ART_TOO_LARGE'), {data: ['ART_TOO_LARGE']})
            }
            async function createCloud() {
                result = await useNativeFetch<SharedPage>(`/coloring/shared-pages/`, {
                    method: 'POST',
                    query: {lite: 1},
                    body: {...payload, tags: ed.tags || [], id_string: ''}
                })
                savedTags.set(String(result.id), tagsKey)
                applyCloudSave({piece, result}, target)
            }

            const existsOnServer = typeof target.id === 'number' && !!target.id_string
            if (!existsOnServer) {
                const frames = anim?.frames?.length ? anim.frames : [{layers: ed.layers}]
                const hasPixels = frames.some(f =>
                    (f?.layers || []).some(l => Object.keys(l?.pixels || {}).length > 0))
                if (!hasPixels && !ed.name) return
                await createCloud()
                return
            }
            try {
                const id = String(target.id)
                result = await useNativeFetch<SharedPage>(`/coloring/shared-pages/${id}/`, {
                    method: 'PUT',
                    query: {lite: 1},
                    body: savedTags.get(id) === tagsKey ? payload : {...payload, tags: ed.tags || []},
                })
                savedTags.set(id, tagsKey)
                applyCloudSave({piece, result}, target)
            } catch (e: any) {
                const code = e?.statusCode ?? e?.response?.status
                if (code !== 404) throw e
                await createCloud()
                toast.info($i18n.t('c_PXEditor.originalDeletedSavedNew'))
            }
        }

        saveError.value = ''
        if (auth.isLogged && uploadingElsewhere === piece) {
            owedToCloud = true
        } else if (auth.isLogged) {
            saving = piece
            try {
                await save2Cloud();
                if (lastCloudFailure) {
                    track('save_recovered', {reason: lastCloudFailure, attempts: cloudRetries})
                    lastCloudFailure = ''
                }
                cloudRetries = 0
            } catch (e) {
                console.error('Failed to save to cloud, keeping local copy:', e);
                saveError.value = failReason(e)
                lastCloudFailure = saveError.value
                // One toast per run of failures, not one per retry.
                if (saveError.value === 'ART_TOO_LARGE') {
                    // Every autosave fails the same way until the piece shrinks: say it once.
                    if (!reportedSaveFailures.has('cloud:ART_TOO_LARGE')) {
                        toast.error($i18n.t('c_PXEditor.artTooLarge'), {duration: 15000})
                    }
                } else if (!cloudRetries) toast.error($i18n.t('c_PXEditor.cloudSaveFailed'))
                reportSaveFailure('cloud', saveError.value, e)
                if (turn === handovers) scheduleCloudRetry(saveError.value)
            } finally {
                saving = null
            }
            // The workspace changed hands meanwhile: this copy was stored then,
            // and may be old by now, even if this window has it back.
            if (turn !== handovers) {
                settledHook?.({piece, result})
                if (!result && !suspended.value) save()
                return
            }
        }
        save2Local(target)
        markHasWork()
        try { localTs.syncEditedArt(toRaw(target)) } catch (e) {  }
        const wsId = target.id.toString()
        localStorage.setItem('workspace_current', wsId)
        saveWorkspaceLayout()
        if (editorData.value === target) persistHistories(wsId)
    }

    const HISTORY_BUDGET = 3 * 1024 * 1024
    let histIdleId: number | null = null
    function persistHistories(wsId: string) {
        const run = () => {
            histIdleId = null
            if (suspended.value) return
            try {
                const one = JSON.stringify(history.value[historyIndex.value] ?? null)
                if (one.length > HISTORY_BUDGET) {
                    localStorage.removeItem('histories')
                    return
                }
                const tailN = Math.max(1, Math.min(15, Math.floor(HISTORY_BUDGET / Math.max(1, one.length))))
                const tail = history.value.slice(-tailN)
                const offset = history.value.length - tail.length
                histories.value = {
                    [wsId]: {
                        data: tail,
                        index: Math.max(0, Math.min(historyIndex.value - offset, tail.length - 1)),
                        updated: editorData.value.updated
                    }
                }
                localStorage.setItem('histories', JSON.stringify(histories.value))
            } catch (e) {
                console.warn('Failed to persist history, skipping:', e)
                try { localStorage.removeItem('histories') } catch {  }
            }
        }
        if (typeof requestIdleCallback !== 'undefined') {
            if (histIdleId !== null) cancelIdleCallback(histIdleId)
            histIdleId = requestIdleCallback(run, {timeout: 3000})
        } else {
            run()
        }
    }

    let saveInFlight: Promise<void> | null = null
    let resaveQueued = false

    // A cloud save that failed on a dropped connection or a busy server was
    // only tried again on the next edit: stop drawing and the cloud copy
    // stayed behind the local one. Retry it on its own, backing off, and as
    // soon as the browser says it is back online.
    const CLOUD_RETRY_DELAYS = [5000, 15000, 45000, 120000]
    let cloudRetries = 0
    let cloudRetryTimer: ReturnType<typeof setTimeout> | null = null
    function retryCloudNow() {
        if (cloudRetryTimer) clearTimeout(cloudRetryTimer)
        cloudRetryTimer = null
        void saveNow()
    }
    function scheduleCloudRetry(reason: string) {
        const transient = reason === 'network' || reason === 'timeout'
            || reason === 'http_408' || reason === 'http_429' || /^http_5\d\d$/.test(reason)
        if (!transient || cloudRetries >= CLOUD_RETRY_DELAYS.length || cloudRetryTimer) return
        const delay = CLOUD_RETRY_DELAYS[cloudRetries++]!
        cloudRetryTimer = setTimeout(retryCloudNow, delay)
    }
    if (typeof window !== 'undefined') {
        window.addEventListener('online', () => { if (cloudRetryTimer) retryCloudNow() })
    }

    async function saveNow(): Promise<void> {
        if (suspended.value) return
        if (saveInFlight) {
            resaveQueued = true
            return saveInFlight
        }
        saveInFlight = performSave().finally(() => { saveInFlight = null })
        await saveInFlight
        if (resaveQueued) {
            resaveQueued = false
            return saveNow()
        }
    }

    // A save waits for this long a pause in the changes: one request per
    // pause, not one per stroke.
    const SAVE_DELAY = 3000
    let savePending = false
    let saveTimer: ReturnType<typeof setTimeout> | null = null
    function save() {
        if (suspended.value) return
        savePending = true
        // A fresh edit starts a fresh run of retries (and its one toast).
        cloudRetries = 0
        if (saveTimer) clearTimeout(saveTimer)
        saveTimer = setTimeout(() => { saveTimer = null; savePending = false; void saveNow() }, SAVE_DELAY)
    }

    // Stores whatever is waiting, now. Resolves once it is stored, so a caller
    // about to tear the editor down can wait for it.
    function flush(): Promise<void> {
        if (!savePending) return saveInFlight ?? Promise.resolve()
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
        savePending = false
        return saveNow()
    }

    function setPixelByIndex(x: number, y: number, paletteIndex: number, everyFrame = allFrames.value): void {
        if (layerLocked.value) return
        layerActive.value = true
        const layer = editorData.value.layers[currentLayerIndex.value]!
        if (paletteIndex === -1) {
            delete layer.pixels[`${x}_${y}`]
        } else {
            layer.pixels[`${x}_${y}`] = paletteIndex;
        }
        markDirtyPixel(x + layer.x, y + layer.y)

        if (everyFrame && currentFrameIndex.value >= 0) {
            const anim = editorData.value.meta?.animation
            if (anim?.frames?.length) {
                for (let i = 0; i < anim.frames.length; i++) {
                    if (i === currentFrameIndex.value) continue
                    const l = anim.frames[i]!.layers?.[currentLayerIndex.value] ?? anim.frames[i]!.layers?.[0]
                    if (!l || l === layer || l.locked) continue
                    if (paletteIndex === -1) {
                        delete l.pixels[`${x}_${y}`]
                    } else {
                        l.pixels[`${x}_${y}`] = paletteIndex
                    }
                }
            }
        }
    }

    /* A step that moved, turned or scaled the selection notes where it was, so
       that undoing it takes the outline back along with the pixels. */
    type Bounds = typeof selectionState.value.bounds
    const selMoves = new WeakMap<EditorData, {from: Bounds; to: Bounds}>()
    let selFrom: Bounds | null = null
    const sameBounds = (a: Bounds, b: Bounds) => a.active === b.active && a.mask === b.mask
        && a.minX === b.minX && a.minY === b.minY && a.maxX === b.maxX && a.maxY === b.maxY
    const noteSelection = () => { selFrom = selectionState.value.bounds.active ? {...selectionState.value.bounds} : null }
    function moveSelectionBack(step: EditorData | undefined, was: 'from' | 'to', to: 'from' | 'to') {
        const m = step && selMoves.get(step)
        if (m && sameBounds(selectionState.value.bounds, m[was])) selectionState.value.bounds = {...m[to]}
    }

    function saveState(isSync: boolean = true): void {
        settleTint()
        editorData.value.version = historyIndex.value
        const snapshot = markRawPixels(cloneDeep<EditorData>(toRaw(editorData.value)))
        const next = history.value.slice(0, historyIndex.value + 1);
        next.push(snapshot);
        historyIndex.value++;
        if (next.length > MAX_HISTORY) {
            next.shift();
            historyIndex.value--;
        }
        history.value = next;
        const bounds = selectionState.value.bounds
        if (selFrom && bounds.active && !sameBounds(selFrom, bounds)) selMoves.set(snapshot, {from: selFrom, to: {...bounds}})
        selFrom = null
        markFullRedraw()
        drawTurn.value++
        if (isSync) save();
    }

    const canUndo = computed(() => historyIndex.value > 0)
    const canRedo = computed(() => historyIndex.value < history.value.length - 1)

    function foldStrayVirtual() {
        const vi = editorData.value.layers.findIndex(l => l._virtual)
        if (vi < 0) return
        currentLayerIndex.value = Math.max(0, vi - 1)
        virtualLayer.value = editorData.value.layers[vi]!
        virtualLayer.value.pixels = markRaw(virtualLayer.value.pixels || {})
        mergeVirtualLayer()
    }

    function rebindActiveBoard() {
        const b = boards.value.find(x => x.id === activeBoardId.value)
        if (b && b.data !== editorData.value) {
            b.data = editorData.value
            boardsRev.value++
        }
    }

    function undo() {
        endTint()
        if (historyIndex.value > 0) {
            moveSelectionBack(history.value[historyIndex.value], 'to', 'from')
            historyIndex.value--;
            const data = history.value[historyIndex.value]
            if (data) {
                editorData.value = cloneDeep<EditorData>(data);
                markRawPixels(editorData.value)
                foldStrayVirtual()
                linkActiveFrame()
                rebindActiveBoard()
                sharedRev.value++
                markFullRedraw()
                drawTurn.value++
                save()
            }
        }
    }

    function redo() {
        endTint()
        if (historyIndex.value < history.value.length - 1) {
            historyIndex.value++;
            const data = history.value[historyIndex.value]
            moveSelectionBack(data, 'from', 'to')
            if (data) {
                editorData.value = cloneDeep<EditorData>(data);
                markRawPixels(editorData.value)
                foldStrayVirtual()
                linkActiveFrame()
                rebindActiveBoard()
                sharedRev.value++
                markFullRedraw()
                drawTurn.value++
                save()
            }
        }
    }

    function addLayer() {
        const name = `Layer ${editorData.value.layers.length + 1}`;
        editorData.value.layers.push({
            name,
            pixels: markRaw({}),
            x: 0,
            y: 0
        });
        saveState();
        trackFeature('layers')
    }

    function toggleLayerVisibility(index: number) {
        const layer = editorData.value.layers[index]
        if (!layer) return
        if (layer.hidden) delete layer.hidden
        else layer.hidden = true
        markFullRedraw()
        drawTurn.value++
        saveState()
    }

    /** A layer and its namesakes at the same place in the other frames. */
    function onEveryFrame(index: number, fn: (layer: Layer) => void) {
        const layer = editorData.value.layers[index]!
        fn(layer)
        for (const f of editorData.value.meta?.animation?.frames ?? []) {
            const l = f.layers?.[index]
            if (l && l !== layer && l.name === layer.name) fn(l)
        }
    }

    function toggleLayerLock(index = currentLayerIndex.value) {
        const layer = editorData.value.layers[index]
        if (!layer) return
        const locked = !layer.locked
        onEveryFrame(index, l => { if (locked) l.locked = true; else delete l.locked })
        saveState()
    }

    /** Full colour, half, a quarter, and round again: see Layer.dim. */
    function cycleLayerDim(index = currentLayerIndex.value) {
        const layer = editorData.value.layers[index]
        if (!layer) return
        const dim = !layer.dim ? 50 : layer.dim === 50 ? 25 : 0
        onEveryFrame(index, l => { if (dim) l.dim = dim; else delete l.dim })
        saveState()
    }

    /** Move a layer to another place in the stack; the active layer follows it. */
    function moveLayer(from: number, to: number) {
        const layers = editorData.value.layers
        if (from === to || from < 0 || to < 0 || from >= layers.length || to >= layers.length) return
        const cur = currentLayerIndex.value
        const [layer] = layers.splice(from, 1)
        layers.splice(to, 0, layer!)
        if (cur === from) currentLayerIndex.value = to
        else if (from < cur && to >= cur) currentLayerIndex.value = cur - 1
        else if (from > cur && to <= cur) currentLayerIndex.value = cur + 1
        markFullRedraw()
        drawTurn.value++
        saveState()
    }

    /* Moves a group of layers as one block, keeping their order: `to` is the
       index the block's lowest layer ends up at. The current layer follows
       its layer. Returns the block's new indices. */
    function moveLayersTo(indices: number[], to: number): number[] {
        const layers = editorData.value.layers
        const pick = [...new Set(indices)].filter(i => i >= 0 && i < layers.length).sort((a, b) => a - b)
        if (!pick.length) return []
        const curLayer = layers[currentLayerIndex.value]
        const block = pick.map(i => layers[i]!)
        const rest = layers.filter((_, i) => !pick.includes(i))
        const at = Math.max(0, Math.min(rest.length, to))
        const next = [...rest.slice(0, at), ...block, ...rest.slice(at)]
        if (next.every((l, i) => l === layers[i])) return pick
        layers.splice(0, layers.length, ...next)
        const ci = curLayer ? layers.indexOf(curLayer) : -1
        if (ci >= 0) currentLayerIndex.value = ci
        markFullRedraw()
        drawTurn.value++
        saveState()
        return block.map((_, k) => at + k)
    }

    function deleteLayer(index: number) {
        if (editorData.value.layers.length > 1) {
            editorData.value.layers.splice(index, 1);
            if (currentLayerIndex.value >= editorData.value.layers.length) {
                currentLayerIndex.value = editorData.value.layers.length - 1;
            }
            saveState();
        }
    }

    // Where to go back to once a colour has been picked, so the eyedropper
    // behaves like a detour rather than a mode you have to leave by hand.
    let toolBeforePicker = 'brush'

    function setTool(tool: string) {
        if (tool === 'picker' && currentTool.value !== 'picker') {
            toolBeforePicker = currentTool.value
        }
        currentTool.value = tool
        if (tool !== 'picker') pickedColorIndex.value = null
    }

    function leavePicker() {
        if (currentTool.value !== 'picker') return
        setTool(toolBeforePicker === 'picker' ? 'brush' : toolBeforePicker)
    }

    // Picking a colour is the whole point of the eyedropper, so finishing the
    // pick also finishes the detour: the next click paints.
    function pickColorAt(index: number) {
        currentColorIndex.value = index
        pickedColorIndex.value = index
        leavePicker()
    }

    // Choosing a swatch by hand says the same thing as picking one off the
    // canvas — the user has their colour and wants to draw with it.
    function useColor(index: number) {
        currentColorIndex.value = index
        leavePicker()
    }

    function colorIndexAt(x: number, y: number): number {
        const layers = editorData.value.layers
        for (let i = layers.length - 1; i >= 0; i--) {
            const l = layers[i]!
            if (l.hidden) continue
            const ci = l.pixels[`${x - l.x}_${y - l.y}`]
            if (ci !== undefined && ci !== -1) return ci
        }
        return -1
    }

    function cycleGridMode() {
        ensureIsoMeta();
        const order: Array<'square' | 'iso' | 'off'> = ['square', 'iso', 'off'];
        const current = editorData.value.meta!.iso!.mode;
        const next = order[(order.indexOf(current) + 1) % order.length]!;
        editorData.value.meta!.iso!.mode = next;
        saveState();
    }

    function setGridMode(mode: 'square' | 'iso' | 'off') {
        ensureIsoMeta();
        if (editorData.value.meta!.iso!.mode === mode) return;
        editorData.value.meta!.iso!.mode = mode;
        saveState();
    }

    function setGridCell(width: number | string, height: number | string) {
        ensureIsoMeta();
        const w = Math.min(32, Math.max(1, Math.floor(Number(width) || 1)));
        const h = Math.min(32, Math.max(1, Math.floor(Number(height) || 1)));
        editorData.value.meta!.iso!.cell = { width: w, height: h };
        saveState();
    }

    /** The colour the tool in hand puts down; -1 erases. */
    function inkIndex(): number {
        return erasing.value || currentTool.value === 'eraser' ? -1 : currentColorIndex.value
    }

    /** `p` itself, or with seamless drawing the cell it wraps round to. */
    function wrapPt({x, y}: Pt): Pt {
        if (!seamless.value) return {x, y}
        const {width: w, height: h} = editorData.value
        return {x: ((x % w) + w) % w, y: ((y % h) + h) % h}
    }

    /** Calls `put` for every cell dabs at `points` cover: the brush's size, its
     *  mirror images, inside the canvas and the selection. */
    function eachInk(points: Pt[], size: number, put: (x: number, y: number) => void) {
        const {width: w, height: h} = editorData.value
        const offset = Math.floor((size - 1) / 2)
        const mx = mirrorHorizontal.value, my = mirrorVertical.value, wrap = seamless.value
        const masked = selectionState.value.bounds.active
        const at = (x: number, y: number) => {
            if (x < 0 || x >= w || y < 0 || y >= h) return
            if (masked && !checkKeyInSelection(`${x}_${y}`)) return
            put(x, y)
        }
        for (const p of points) for (let dx = -offset; dx < size - offset; dx++) for (let dy = -offset; dy < size - offset; dy++) {
            let x = p.x + dx, y = p.y + dy
            if (wrap) ({x, y} = wrapPt({x, y}))
            at(x, y)
            if (mx) at(w - 1 - x, y)
            if (my) at(x, h - 1 - y)
            if (mx && my) at(w - 1 - x, h - 1 - y)
        }
    }

    function paint(p: Pt) {
        if (currentTool.value === 'shade') eachInk([p], brushSize.value, (x, y) => shadePixel({x, y}))
        else {
            const ink = inkIndex()
            eachInk([p], brushSize.value, (x, y) => setPixelByIndex(x, y, ink))
        }
        drawTurn.value++;
    }

    /* Light and shade: a stroke moves each pixel it touches one step along
       its colour's ramp, once, however often it is crossed. */
    let shadeBy: 1 | -1 = -1
    const shaded = new Set<string>()
    const shadeTo = new Map<number, number>()
    function beginShade(dir: 1 | -1) {
        shadeBy = dir
        shaded.clear()
        shadeTo.clear()
    }
    function shadePixel({x, y}: Pt) {
        const key = `${x}_${y}`
        if (shaded.has(key) || layerLocked.value) return
        shaded.add(key)
        const {colors, layers} = editorData.value
        const from = layers[currentLayerIndex.value]!.pixels[key] ?? -1
        if (from < 0 || !colors[from]) return
        let to = shadeTo.get(from)
        if (to === undefined) {
            const step = shadeStep(colors, colors[from]!, shadeBy)
            to = !step ? from : 'index' in step ? step.index : colors.push(step.add) - 1
            shadeTo.set(from, to)
        }
        // Another frame has other colours here: this one only.
        if (to !== from) setPixelByIndex(x, y, to, false)
    }

    /* A shape being dragged sits on the layer itself, over a note of what was
       there (cell number -> colour). Each move touches only the cells that
       left or joined it: a big filled shape is tens of thousands. */
    const shapeOver = new Map<number, number>()
    const shapeDrawn = new Map<number, number>()
    let shapeLayer: Layer | null = null
    function putShapeCell(cell: number, color: number) {
        const w = editorData.value.width
        const x = cell % w, y = (cell - x) / w, key = `${x}_${y}`
        if (color < 0) delete shapeLayer!.pixels[key]
        else shapeLayer!.pixels[key] = color
        markDirtyPixel(x + shapeLayer!.x, y + shapeLayer!.y)
    }
    function undrawShape() {
        if (shapeLayer) shapeOver.forEach((color, cell) => putShapeCell(cell, color))
        shapeOver.clear()
        shapeDrawn.clear()
    }
    function showShape(next: Map<number, number>) {
        const layer = toRaw(editorData.value.layers[currentLayerIndex.value]!)
        if (layer !== shapeLayer || layerLocked.value) undrawShape()
        shapeLayer = layer
        if (layerLocked.value) return
        layerActive.value = true
        const w = editorData.value.width
        shapeOver.forEach((color, cell) => {
            if (next.has(cell)) return
            putShapeCell(cell, color)
            shapeOver.delete(cell)
            shapeDrawn.delete(cell)
        })
        next.forEach((color, cell) => {
            if (shapeDrawn.get(cell) === color) return
            const x = cell % w
            if (!shapeOver.has(cell)) shapeOver.set(cell, layer.pixels[`${x}_${(cell - x) / w}`] ?? -1)
            shapeDrawn.set(cell, color)
            putShapeCell(cell, color)
        })
        drawTurn.value++
    }
    function drawShape(points: Pt[], size: number) {
        const ink = inkIndex(), w = editorData.value.width
        const next = new Map<number, number>()
        eachInk(points, size, (x, y) => next.set(y * w + x, ink))
        showShape(next)
    }

    /* A gradient fills the selection, or without one what a plain fill from
       the same cell would: worked out once, before it paints over it. */
    let gradientArea: Pt[] = []
    function beginGradient(p: Pt) {
        const {width, height, layers} = editorData.value
        const cells = selectionState.value.bounds.active ? selectionCells()
            : colorCells(layers[currentLayerIndex.value]!.pixels, p, width, height, !colorEverywhere.value)
        gradientArea = [...cells].map(key2Point).filter(c => c.x >= 0 && c.y >= 0 && c.x < width && c.y < height)
    }
    function drawGradient(a: Pt, b: Pt) {
        const first = currentColorIndex.value, second = secondColorIndex.value, w = editorData.value.width
        showShape(new Map(gradientArea.map(({x, y}) => [y * w + x, ditherPast(a, b, x, y) ? second : first])))
    }
    /** The shape stays: on every frame too, when that mode is on. */
    function endShape() {
        const w = editorData.value.width
        if (allFrames.value) shapeDrawn.forEach((color, cell) => setPixelByIndex(cell % w, Math.floor(cell / w), color))
        dropShape()
    }
    /** The layer was put back by other means (a pinch): forget the shape. */
    function dropShape() {
        shapeOver.clear()
        shapeDrawn.clear()
        shapeLayer = null
    }

    function bucketFill(x: number, y: number, rootColorIndex: number): void {
        const target = inkIndex();
        if (target === rootColorIndex || layerLocked.value) return;
        const W = editorData.value.width;
        const H = editorData.value.height;
        const pixels = editorData.value.layers[currentLayerIndex.value]!.pixels;
        if (colorEverywhere.value) {
            for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
                if ((pixels[`${cx}_${cy}`] ?? -1) === rootColorIndex && checkKeyInSelection(`${cx}_${cy}`)) setPixelByIndex(cx, cy, target);
            }
            drawTurn.value++;
            return;
        }
        const stack: Array<[number, number]> = [[x, y]];
        while (stack.length) {
            const next = stack.pop()!;
            const {x: cx, y: cy} = wrapPt({x: next[0], y: next[1]});
            if (cx < 0 || cx >= W || cy < 0 || cy >= H) continue;
            if (!checkKeyInSelection(`${cx}_${cy}`)) continue;
            const cur = pixels[`${cx}_${cy}`] ?? -1;
            if (cur !== rootColorIndex) continue;
            setPixelByIndex(cx, cy, target);
            stack.push([cx + 1, cy]);
            stack.push([cx - 1, cy]);
            stack.push([cx, cy + 1]);
            stack.push([cx, cy - 1]);
        }
        drawTurn.value++;
    }

    function removeColor(index: number) {
        if (editorData.value.colors.length <= 1) return
        forEachLayer(layer => {
            const next: { [key: string]: number } = {}
            Object.keys(layer.pixels).forEach(key => {
                const v = layer.pixels[key]!
                if (v === index) return
                next[key] = v > index ? v - 1 : v
            })
            layer.pixels = markRaw(next)
        })
        editorData.value.colors.splice(index, 1)
        if (currentColorIndex.value >= editorData.value.colors.length) {
            currentColorIndex.value = editorData.value.colors.length - 1
        } else if (currentColorIndex.value > index) {
            currentColorIndex.value--
        }
        saveState()
    }

    function cleanupUnusedColorsIn(data: EditorData): boolean {
        const used = new Set<number>()
        forEachLayerOf(data, layer => {
            Object.values(layer.pixels).forEach(v => used.add(v))
        })
        if (used.size === data.colors.length) return false
        const remap: number[] = []
        const newColors: string[] = []
        data.colors.forEach((c, i) => {
            if (used.has(i)) {
                remap[i] = newColors.length
                newColors.push(c)
            } else {
                remap[i] = -1
            }
        })
        if (newColors.length === 0 && data.colors.length > 0) {
            newColors.push(data.colors[0]!)
            remap[0] = 0
        }
        data.colors = newColors
        forEachLayerOf(data, layer => {
            const next: { [key: string]: number } = {}
            Object.keys(layer.pixels).forEach(key => {
                const mapped = remap[layer.pixels[key]!]
                if (mapped !== undefined && mapped >= 0) next[key] = mapped
            })
            layer.pixels = markRaw(next)
        })
        return true
    }

    /* Returns how many boards it changed, so the caller can say whether it
       touched the whole canvas or just the piece in front of you. */
    function cleanupUnusedColors(): number {
        const targets = housekeepingTargets()
        let changed = 0
        for (const data of targets) if (cleanupUnusedColorsIn(data)) changed++
        if (!changed) return 0
        if (currentColorIndex.value >= editorData.value.colors.length) {
            currentColorIndex.value = editorData.value.colors.length - 1
        }
        boardsRev.value++
        saveState()
        // Only the active board rides along in history; the others are
        // written straight to the workspace snapshot, as setBg does.
        if (targets.length > 1) saveWorkspaceLayout()
        return changed
    }

    /* Pixels per colour index, over every layer and frame. Merging keeps
       whichever colour of a group the artwork leans on hardest, so the
       picture shifts as little as it can. */
    function colorUsage(): number[] {
        const counts = new Array(editorData.value.colors.length).fill(0)
        forEachLayer(layer => {
            for (const key of Object.keys(layer.pixels)) {
                const v = layer.pixels[key]!
                if (v >= 0 && v < counts.length) counts[v]++
            }
        })
        return counts
    }

    // hexColorDelta wants six bare hex digits and returns 1 for a pair that
    // matches exactly. Anything else in the slot is left to stand alone
    // rather than silently grouped with whatever NaN compares against.
    function bareHex(hex: string | undefined): string | null {
        const h = (hex || '').replace('#', '').trim()
        return /^[0-9a-fA-F]{6}$/.test(h) ? h : null
    }

    /* Colours grouped by how alike they look, on the same similarity scale
       isSameColor uses. Greedy and in palette order: a colour joins the
       first group whose anchor it resembles, so the same palette always
       groups the same way and the slider's preview matches what the merge
       will do. Only groups worth merging come back. */
    function similarColorGroups(threshold: number): number[][] {
        const colors = editorData.value.colors
        const groups: number[][] = []
        const anchors: string[] = []
        for (let i = 0; i < colors.length; i++) {
            const hex = bareHex(colors[i])
            if (hex === null) continue
            let placed = false
            for (let g = 0; g < groups.length; g++) {
                if (hexColorDelta(anchors[g]!, hex) >= threshold) {
                    groups[g]!.push(i)
                    placed = true
                    break
                }
            }
            if (!placed) {
                groups.push([i])
                anchors.push(hex)
            }
        }
        return groups.filter(g => g.length > 1)
    }

    /* Repoint each group's pixels onto the colour the artwork uses most and
       drop the others. Returns how many colours went.

       Groups are made disjoint as they are read, so a colour claimed by an
       earlier group cannot be swallowed by a later one -- a survivor must
       never itself be one of the removed, or the pixels pointed at it would
       land nowhere. */
    function mergeColorGroups(groups: number[][]): number {
        const n = editorData.value.colors.length
        const usage = colorUsage()
        const winner = new Map<number, number>()
        const doomed = new Set<number>()
        const claimed = new Set<number>()

        for (const raw of groups) {
            const group = [...new Set(raw)]
                .filter(i => Number.isInteger(i) && i >= 0 && i < n && !claimed.has(i))
            if (group.length < 2) continue
            // Most pixels wins; the lower index breaks a tie, so the result
            // does not depend on the order the group was built in.
            const keep = group.reduce((a, b) =>
                (usage[b]! > usage[a]! || (usage[b] === usage[a] && b < a)) ? b : a)
            for (const i of group) {
                claimed.add(i)
                if (i !== keep) {
                    winner.set(i, keep)
                    doomed.add(i)
                }
            }
        }
        if (!doomed.size) return 0

        const shift: number[] = []
        const newColors: string[] = []
        for (let i = 0; i < n; i++) {
            if (doomed.has(i)) { shift[i] = -1; continue }
            shift[i] = newColors.length
            newColors.push(editorData.value.colors[i]!)
        }
        const finalIndex = (i: number) => {
            const target = winner.has(i) ? winner.get(i)! : i
            const next = shift[target]
            return next === undefined ? -1 : next
        }

        editorData.value.colors = newColors
        forEachLayer(layer => {
            const next: { [key: string]: number } = {}
            for (const key of Object.keys(layer.pixels)) {
                const mapped = finalIndex(layer.pixels[key]!)
                if (mapped >= 0) next[key] = mapped
            }
            layer.pixels = markRaw(next)
        })
        if (currentColorIndex.value >= newColors.length) {
            currentColorIndex.value = newColors.length - 1
        }
        markFullRedraw()
        drawTurn.value++
        saveState()
        return doomed.size
    }

    function trimHiddenPixelsIn(data: EditorData): number {
        const w = data.width, h = data.height
        let removed = 0
        forEachLayerOf(data, layer => {
            const lx = layer.x || 0, ly = layer.y || 0
            const keys = Object.keys(layer.pixels)
            const next: { [key: string]: number } = {}
            for (const key of keys) {
                const {x: kx, y: ky} = key2Point(key)
                const x = kx + lx, y = ky + ly
                if (x < 0 || y < 0 || x >= w || y >= h) { removed++; continue }
                next[key] = layer.pixels[key]!
            }
            if (Object.keys(next).length !== keys.length) layer.pixels = markRaw(next)
        })
        return removed
    }

    function trimHiddenPixels(): { removed: number; boards: number } {
        const targets = housekeepingTargets()
        let removed = 0
        let boardsTouched = 0
        for (const data of targets) {
            const n = trimHiddenPixelsIn(data)
            if (n) { removed += n; boardsTouched++ }
        }
        if (removed) {
            boardsRev.value++
            markFullRedraw()
            drawTurn.value++
            saveState()
            if (targets.length > 1) saveWorkspaceLayout()
        }
        return {removed, boards: boardsTouched}
    }

    /* Copies the selected area into a new board of its own size, every layer
       clipped to it and kept as a layer, same palette. The source board is
       left untouched. Returns the new board's id, or null when the area holds
       nothing. */
    function selectionToBoard(): string | null {
        const b = selectionState.value.bounds
        if (!b.active) return null
        const src = editorData.value
        const minX = Math.max(0, b.minX), minY = Math.max(0, b.minY)
        const maxX = Math.min(src.width - 1, b.maxX), maxY = Math.min(src.height - 1, b.maxY)
        if (maxX < minX || maxY < minY) return null
        const layers: Layer[] = []
        for (const layer of src.layers) {
            const lx = layer.x || 0, ly = layer.y || 0
            const pixels: { [key: string]: number } = {}
            for (const key of Object.keys(layer.pixels)) {
                const {x, y} = key2Point(key)
                const ax = x + lx, ay = y + ly
                if (ax < minX || ax > maxX || ay < minY || ay > maxY || !checkKeyInSelection(`${ax}_${ay}`)) continue
                pixels[`${ax - minX}_${ay - minY}`] = layer.pixels[key]!
            }
            if (Object.keys(pixels).length) layers.push({name: layer.name, pixels, x: 0, y: 0})
        }
        if (!layers.length) return null
        const data = markRawPixels({
            ...cloneDeep(DEFAULT_EDITOR_DATA),
            id: generateUUID(),
            name: `${src.name || 'Board'} crop`,
            width: maxX - minX + 1,
            height: maxY - minY + 1,
            colors: [...src.colors],
            palette: src.palette ?? null,
            layers,
            updated: new Date().toISOString(),
        } as EditorData)
        return addBoardWithData(data)
    }

    function mergeSelectedBlock(): { w: number; h: number } | null {
        const b = selectionState.value.bounds
        if (!b.active) return null
        const bw = Math.max(1, b.maxX - b.minX + 1)
        const bh = Math.max(1, b.maxY - b.minY + 1)
        if (bw <= 1 && bh <= 1) return null
        const w = editorData.value.width, h = editorData.value.height
        const phaseX = ((b.minX % bw) + bw) % bw
        const phaseY = ((b.minY % bh) + bh) % bh
        const leadX = phaseX > 0 ? 1 : 0
        const leadY = phaseY > 0 ? 1 : 0
        const outW = leadX + Math.max(1, Math.ceil((w - phaseX) / bw))
        const outH = leadY + Math.max(1, Math.ceil((h - phaseY) / bh))

        const cellSlots = (X: number, Y: number): number => {
            const x0 = leadX && X === 0 ? 0 : phaseX + (X - leadX) * bw
            const x1 = Math.min(w, leadX && X === 0 ? phaseX : phaseX + (X - leadX + 1) * bw)
            const y0 = leadY && Y === 0 ? 0 : phaseY + (Y - leadY) * bh
            const y1 = Math.min(h, leadY && Y === 0 ? phaseY : phaseY + (Y - leadY + 1) * bh)
            return Math.max(0, x1 - x0) * Math.max(0, y1 - y0)
        }

        forEachLayer(layer => {
            const lx = layer.x || 0, ly = layer.y || 0
            const votes = new Map<string, Map<number, number>>()
            for (const key of Object.keys(layer.pixels)) {
                const {x: kx, y: ky} = key2Point(key)
                const ax = kx + lx, ay = ky + ly
                if (ax < 0 || ay < 0 || ax >= w || ay >= h) continue
                const X = Math.floor((ax - phaseX) / bw) + leadX
                const Y = Math.floor((ay - phaseY) / bh) + leadY
                const cell = `${X}_${Y}`
                let m = votes.get(cell)
                if (!m) { m = new Map(); votes.set(cell, m) }
                const v = layer.pixels[key]!
                m.set(v, (m.get(v) || 0) + 1)
            }
            const next: { [key: string]: number } = {}
            votes.forEach((m, cell) => {
                let best = -1, bestN = 0, painted = 0
                m.forEach((n, v) => { painted += n; if (n > bestN) { bestN = n; best = v } })
                if (best < 0) return
                const {x: X, y: Y} = key2Point(cell)
                if (painted * 2 < cellSlots(X, Y)) return
                next[cell] = best
            })
            layer.pixels = markRaw(next)
            layer.x = 0
            layer.y = 0
        })
        editorData.value.width = outW
        editorData.value.height = outH
        selectionState.value.bounds.active = false
        selectionState.value.selecting = false
        markFullRedraw()
        drawTurn.value++
        boardsRev.value++
        saveState()
        return {w: outW, h: outH}
    }

    function mergeLayers(indices: number[]): boolean {
        const list = [...new Set(indices)]
            .filter(i => i >= 0 && i < editorData.value.layers.length)
            .sort((a, b) => a - b)
        if (list.length < 2) return false
        const merged: { [key: string]: number } = {}
        for (const i of list) {
            const layer = editorData.value.layers[i]!
            const lx = layer.x || 0, ly = layer.y || 0
            for (const key of Object.keys(layer.pixels)) {
                const {x, y} = key2Point(key)
                merged[`${x + lx}_${y + ly}`] = layer.pixels[key]!
            }
        }
        const target = editorData.value.layers[list[0]!]!
        target.pixels = markRaw(merged)
        target.x = 0
        target.y = 0
        for (let j = list.length - 1; j >= 1; j--) {
            editorData.value.layers.splice(list[j]!, 1)
        }
        currentLayerIndex.value = list[0]!
        layerActive.value = true
        markFullRedraw()
        drawTurn.value++
        saveState()
        return true
    }

    const clipboard = shallowRef<null | {
        kind: 'selection' | 'layer' | 'board'
        width: number
        height: number
        pixels: { [key: string]: string }
    }>(null)

    /* The active scope's pixels as board-space hex: the selected area or the
       current layer, or every layer flattened top-down for the board. */
    function scopeHexPixels(merged = false): { [key: string]: string } {
        const scope = activeScope.value
        const colors = editorData.value.colors
        const out: { [key: string]: string } = {}
        if (!merged && (scope === 'selection' || scope === 'layer')) {
            const layer = editorData.value.layers[currentLayerIndex.value]!
            const lx = layer.x || 0, ly = layer.y || 0
            for (const key of Object.keys(layer.pixels)) {
                const {x, y} = key2Point(key)
                const ax = x + lx, ay = y + ly
                if (scope === 'selection' && !checkKeyInSelection(`${ax}_${ay}`)) continue
                const hex = colors[layer.pixels[key]!]
                if (hex) out[`${ax}_${ay}`] = hex
            }
        } else {
            for (let i = editorData.value.layers.length - 1; i >= 0; i--) {
                const layer = editorData.value.layers[i]!
                const lx = layer.x || 0, ly = layer.y || 0
                for (const key of Object.keys(layer.pixels)) {
                    const {x, y} = key2Point(key)
                    const ak = `${x + lx}_${y + ly}`
                    if (ak in out || (merged && (layer.hidden || !checkKeyInSelection(ak)))) continue
                    const hex = colors[layer.pixels[key]!]
                    if (hex) out[ak] = hex
                }
            }
        }
        return out
    }

    /** `merged`: what all the layers show there, not the current one alone. */
    function copyActiveScope(merged = false): 'selection' | 'layer' | 'board' | null {
        const scope = activeScope.value
        const out = scopeHexPixels(merged)
        if (!Object.keys(out).length) return null
        clipboard.value = {
            kind: scope,
            width: editorData.value.width,
            height: editorData.value.height,
            pixels: out,
        }
        return scope
    }

    function pasteClipboard(): 'layer' | 'board' | null {
        const clip = clipboard.value
        if (!clip) return null
        if (clip.kind === 'board') {
            const data = markRawPixels({
                ...cloneDeep(DEFAULT_EDITOR_DATA),
                id: generateUUID(),
                name: `${editorData.value.name || 'Board'} copy`,
                width: clip.width,
                height: clip.height,
                colors: [] as string[],
                layers: [{name: 'Layer 1', pixels: {}, x: 0, y: 0}],
                updated: new Date().toISOString(),
            } as EditorData)
            for (const key of Object.keys(clip.pixels)) {
                data.layers[0]!.pixels[key] = findOrCreateColor(clip.pixels[key]!, data.colors)
            }
            addBoardWithData(data)
            return 'board'
        }
        const colors = editorData.value.colors
        const pixels: { [key: string]: number } = {}
        for (const key of Object.keys(clip.pixels)) {
            pixels[key] = findOrCreateColor(clip.pixels[key]!, colors)
        }
        editorData.value.layers.push({name: 'Pasted', pixels: markRaw(pixels), x: 0, y: 0})
        currentLayerIndex.value = editorData.value.layers.length - 1
        layerActive.value = true
        editorData.value.colors = colors.map(c => c.toUpperCase())
        markFullRedraw()
        drawTurn.value++
        saveState()
        return 'layer'
    }

    /* Copies (or moves) the active scope -- selection, layer or whole board --
       into another board, as a new layer at the same position. A move clears
       the source area first, as its own undo step on the source board. The
       target becomes the active board; a null target is a new board of the
       source's size, placed after the others. Returns the pixels sent. */
    function transferScope(targetId: string | null, move: boolean): number {
        if (targetId !== null && (targetId === activeBoardId.value || !boards.value.some(b => b.id === targetId))) return 0
        const scope = activeScope.value
        const pixels = scopeHexPixels()
        const count = Object.keys(pixels).length
        if (!count) return 0
        const srcName = editorData.value.name || 'Board'
        const srcW = editorData.value.width, srcH = editorData.value.height
        if (move) {
            if (scope === 'board') {
                for (const layer of editorData.value.layers) layer.pixels = markRaw({})
                markFullRedraw()
                drawTurn.value++
                saveState()
            } else {
                clearCurrentLayer()
            }
        }
        if (targetId === null) addBoard(srcW, srcH)
        else setActiveBoard(targetId)
        const colors = editorData.value.colors
        const out: { [key: string]: number } = {}
        for (const key of Object.keys(pixels)) out[key] = findOrCreateColor(pixels[key]!, colors)
        editorData.value.layers.push({name: srcName, pixels: markRaw(out), x: 0, y: 0})
        currentLayerIndex.value = editorData.value.layers.length - 1
        layerActive.value = true
        editorData.value.colors = colors.map(c => c.toUpperCase())
        markFullRedraw()
        drawTurn.value++
        saveState()
        return count
    }

    function applyPalette(colors: string[], mode: 'replace' | 'append' = 'replace', paletteId: number | null = null) {
        const incoming = (colors || []).filter(Boolean).map(c => c.toUpperCase())
        if (!incoming.length) return
        if (mode === 'append') {
            incoming.forEach(hex => findOrCreateColor(hex, editorData.value.colors))
        } else {
            const cur = editorData.value.colors
            const n = Math.max(cur.length, incoming.length)
            const next: string[] = []
            for (let i = 0; i < n; i++) next.push(incoming[i] ?? cur[i]!)
            editorData.value.colors = next
            if (currentColorIndex.value >= next.length) currentColorIndex.value = next.length - 1
        }
        editorData.value.palette = paletteId
        markFullRedraw()
        drawTurn.value++
        saveState()
    }

    // ── Agent ops ────────────────────────────────────────────────────────
    // The editing agent answers with a short list of mechanical edits. They
    // are carried out here so nothing is redrawn and one history entry covers
    // the whole answer.
    type AgentOp =
        | { op: 'replace_color'; index: number; to: string }
        | { op: 'remove_color'; index: number }
        | { op: 'add_outline'; color: string }
        | { op: 'flip'; axis: 'h' | 'v' }

    function outlineSilhouette(color: string): number {
        const colors = editorData.value.colors
        let ci = colors.indexOf(color)
        if (ci < 0) {
            colors.push(color)
            ci = colors.length - 1
        }
        // Walk the drawn pixels once and collect the empty neighbours; writing
        // while walking would outline the outline.
        const layer = editorData.value.layers[currentLayerIndex.value]!
        const filled = layer.pixels
        const {width, height} = editorData.value
        const edge = new Set<string>()
        for (const key of Object.keys(filled)) {
            const {x, y} = key2Point(key)
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
                const nx = x + dx, ny = y + dy
                if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
                const k = `${nx}_${ny}`
                if (filled[k] === undefined) edge.add(k)
            }
        }
        edge.forEach(k => {
            const {x, y} = key2Point(k)
            setPixelByIndex(x, y, ci)
        })
        return edge.size
    }

    /** A line of the current colour round what the layer (or the selection on
     *  it) shows; on every frame when that mode is on. */
    function outlineLayer(): boolean {
        const ink = currentColorIndex.value >= 0 ? currentColorIndex.value : secondColorIndex.value
        if (layerLocked.value || ink < 0) return false
        const {width, height} = editorData.value
        let drawn = 0
        const outline = (layer: Layer) => {
            const from = Object.keys(layer.pixels).filter(key => layer.pixels[key]! >= 0 && checkKeyInSelection(key))
            const edge = outlineCells(layer.pixels, from, width, height)
            edge.forEach(key => { layer.pixels[key] = ink })
            drawn += edge.size
        }
        if (allFrames.value) onEveryFrame(currentLayerIndex.value, outline)
        else outline(editorData.value.layers[currentLayerIndex.value]!)
        if (drawn) saveState()
        return drawn > 0
    }

    /* Hue, saturation and lightness, shown while the sliders move. The whole
       board is a palette edit: every layer and frame follows. A selection gets
       colors of its own at the end of the palette first, so nothing outside
       it changes; those the palette already had are folded away at the end. */
    type Tint = {data: EditorData; base: string[]; from: number[]; cells: {layer: Layer; at: [string, number][]}[]}
    const tint = shallowRef<Tint | null>(null)

    function startTint(): Tint {
        const data = editorData.value, base = [...data.colors], from: number[] = []
        const cells: Tint['cells'] = []
        if (selectionState.value.bounds.active) {
            const take = (layer: Layer) => {
                const at: [string, number][] = []
                for (const key of Object.keys(layer.pixels)) {
                    const color = layer.pixels[key]!
                    if (color < 0 || !checkKeyInSelection(key)) continue
                    at.push([key, color])
                    if (!from.includes(color)) from.push(color)
                    layer.pixels[key] = base.length + from.indexOf(color)
                }
                if (at.length) cells.push({layer, at})
            }
            if (allFrames.value) onEveryFrame(currentLayerIndex.value, take)
            else take(data.layers[currentLayerIndex.value]!)
        }
        return tint.value = {data, base, from, cells}
    }

    function tintColors(hue: number, saturation: number, lightness: number) {
        const inSelection = selectionState.value.bounds.active
        if (inSelection && layerLocked.value) return
        const {base, from} = tint.value ?? startTint()
        const shift = (hex: string) => hue || saturation || lightness ? tintHex(hex, hue, saturation, lightness) : hex
        editorData.value.colors = inSelection ? [...base, ...from.map(i => shift(base[i]!))] : base.map(shift)
        markFullRedraw()
        drawTurn.value++
    }

    /** Ends the preview, keeping what it shows. False when nothing changed. */
    function settleTint(): boolean {
        const t = tint.value
        tint.value = null
        if (!t || t.data !== editorData.value) return false
        const {base, from, cells} = t, shown = editorData.value.colors
        if (!cells.length) return shown.some((hex, i) => hex !== base[i])
        const colors = [...base]
        const to = new Map(from.map((was, n) => {
            const hex = shown[base.length + n]!
            let i = hex === base[was] ? was : colors.findIndex(c => c.toUpperCase() === hex.toUpperCase())
            if (i < 0) i = colors.push(hex) - 1
            return [was, i]
        }))
        cells.forEach(({layer, at}) => at.forEach(([key, was]) => { layer.pixels[key] = to.get(was)! }))
        editorData.value.colors = colors
        markFullRedraw()
        drawTurn.value++
        return from.some(was => to.get(was) !== was)
    }

    function endTint() {
        if (settleTint()) saveState()
    }

    /** The canvas cut down to the selection, or to what is drawn on it. */
    function crop(): boolean {
        const {width, height} = editorData.value
        let {minX, minY, maxX, maxY} = selectionState.value.bounds
        if (!selectionState.value.bounds.active) {
            minX = minY = Infinity
            maxX = maxY = -1
            forEachLayer(layer => Object.keys(layer.pixels).forEach(key => {
                if (layer.pixels[key]! < 0) return
                const p = key2Point(key), x = p.x + layer.x, y = p.y + layer.y
                if (x < 0 || y < 0 || x >= width || y >= height) return
                minX = Math.min(minX, x); maxX = Math.max(maxX, x)
                minY = Math.min(minY, y); maxY = Math.max(maxY, y)
            }))
        }
        minX = Math.max(0, minX); minY = Math.max(0, minY)
        maxX = Math.min(width - 1, maxX); maxY = Math.min(height - 1, maxY)
        if (maxX < minX || maxY < minY || (maxX - minX + 1 === width && maxY - minY + 1 === height)) return false
        selectionState.value.bounds = {minX: 0, minY: 0, maxX: 0, maxY: 0, active: false}
        resize({width: maxX - minX + 1, height: maxY - minY + 1, shift: {x: -minX, y: -minY}})
        return true
    }

    function flipCanvas(axis: 'h' | 'v'): number {
        const {width, height} = editorData.value
        let touched = 0
        forEachLayer(layer => {
            const next: { [key: string]: number } = {}
            Object.keys(layer.pixels).forEach(key => {
                const {x, y} = key2Point(key)
                const nx = axis === 'h' ? width - 1 - x : x
                const ny = axis === 'v' ? height - 1 - y : y
                next[`${nx}_${ny}`] = layer.pixels[key]!
                touched++
            })
            layer.pixels = markRaw(next)
        })
        markFullRedraw()
        return touched
    }

    /** Put art the agent redrew either onto this board or onto a new one.
     *
     * On this board it replaces the active layer's pixels and the palette and
     * takes one history entry, so Ctrl+Z puts the old sprite back. As a new
     * board the old one stays untouched next to it. */
    /** Art an image model drew carries the AI label (meta.ai). Set on the
     *  board the art lands on; the server keeps it once saved. Edits by the
     *  agent that draw nothing new -- recolour, outline, flip -- don't set it. */
    function markAiDrawn(data: EditorData) {
        // Mutated in place: the animation code holds references into meta.
        if (!data.meta) data.meta = {}
        data.meta.ai = true
    }

    function applyAgentArt(
        colors: string[],
        pixels: { [key: string]: number },
        width: number,
        height: number,
        asNewBoard = false,
    ): string | null {
        if (asNewBoard) {
            const data = markRawPixels({
                ...cloneDeep(DEFAULT_EDITOR_DATA),
                id: generateUUID(),
                name: 'Agent edit',
                width, height,
                colors: [...colors],
                layers: [{name: 'Layer 1', pixels, x: 0, y: 0}],
                updated: new Date().toISOString(),
            } as EditorData)
            markAiDrawn(data)
            const id = addBoardWithData(data)
            setActiveBoard(id)
            return id
        }
        const anim = editorData.value.meta?.animation
        const onlyLayer = editorData.value.layers.length === 1 && !anim?.frames?.length
        let mapped = pixels
        if (onlyLayer) {
            // Nothing else references the palette, so take the agent's as-is
            // and leave no unused entries behind.
            editorData.value.colors = [...colors]
        } else {
            // Other layers and frames store colour INDICES, so replacing the
            // palette outright silently repainted them — a red layer came back
            // green. Merge into the existing palette and remap the art onto it.
            const palette = editorData.value.colors
            const remap = colors.map(hex => findOrCreateColor(hex, palette))
            mapped = {}
            for (const key of Object.keys(pixels)) mapped[key] = remap[pixels[key]!] ?? 0
        }
        const layer = editorData.value.layers[currentLayerIndex.value]!
        layer.pixels = markRaw(mapped)
        layer.x = 0
        layer.y = 0
        markAiDrawn(editorData.value)
        markFullRedraw()
        drawTurn.value++
        saveState()
        return null
    }

    /** Append frames the agent generated, right after the current one.
     *
     * Each grid becomes one single-layer frame; its colours are merged into
     * the board's palette by hex, so a frame drawn in the board's own colours
     * (the fit pipeline snaps them) adds no palette entries at all. On a
     * static board ensureAnimation first wraps the existing layers as frame 1
     * — the caller drops a leading "base" frame for that case — and the plan's
     * fps becomes the animation's. One history entry: undo removes the lot. */
    function applyAgentFrames(
        frameGrids: { colors: string[]; pixels: { [key: string]: number } }[],
        fpsWanted?: number,
    ): number {
        if (!frameGrids.length) return 0
        const hadAnim = !!editorData.value.meta?.animation?.frames?.length
        ensureAnimation()
        const anim = editorData.value.meta!.animation!
        if (!hadAnim && fpsWanted) anim.fps = Math.max(2, Math.min(24, fpsWanted))
        const duration = Math.round(1000 / (anim.fps || 10))
        // A fresh animation plays at one speed throughout: ensureAnimation gave
        // the wrapped first frame its 100ms default, which is not this plan's.
        if (!hadAnim) for (const f of anim.frames) f.duration = duration
        const palette = editorData.value.colors
        const at = Math.max(0, currentFrameIndex.value)
        let added = 0
        for (const g of frameGrids) {
            if (anim.frames.length >= MAX_FRAMES) {
                toast.error($i18n.t('c_PXEditor.maxFrames', {max: MAX_FRAMES}))
                break
            }
            const remap = g.colors.map(hex => findOrCreateColor(hex.toUpperCase(), palette))
            const pixels: { [key: string]: number } = {}
            for (const key of Object.keys(g.pixels)) pixels[key] = remap[g.pixels[key]!] ?? 0
            anim.frames.splice(at + 1 + added, 0, {
                id: generateUUID(),
                layers: [{name: 'Layer 1', pixels: markRaw(pixels), x: 0, y: 0}],
                duration,
            })
            shiftTagsOnInsert(at + 1 + added)
            added++
        }
        if (!added) return 0
        markAiDrawn(editorData.value)
        setActiveFrame(at + added)
        saveState()
        return added
    }

    function applyAgentOps(ops: AgentOp[]): { applied: number; pixels: number } {
        let applied = 0
        let pixels = 0
        for (const op of ops) {
            if (op.op === 'replace_color') {
                const colors = editorData.value.colors
                if (op.index < 0 || op.index >= colors.length) continue
                // Repainting is a palette edit: every pixel of that colour
                // follows for free, so there is nothing to walk.
                colors[op.index] = op.to
                markFullRedraw()
                applied++
            } else if (op.op === 'remove_color') {
                if (op.index < 0 || op.index >= editorData.value.colors.length) continue
                removeColor(op.index)
                markFullRedraw()
                applied++
            } else if (op.op === 'add_outline') {
                pixels += outlineSilhouette(op.color)
                applied++
            } else if (op.op === 'flip') {
                pixels += flipCanvas(op.axis)
                applied++
            }
        }
        if (applied) {
            drawTurn.value++
            saveState()
        }
        return {applied, pixels}
    }

    function clearCurrentLayer() {
        const {bounds} = selectionState.value
        if (allFrames.value && bounds.active && !layerLocked.value) {
            onEveryFrame(currentLayerIndex.value, layer => { layer.pixels = markRaw(splitPixels(layer.pixels, bounds)[1]) })
        } else getContentInBound(true)
        saveState();
    }

    function toggleMirror(direction: 'vertical' | 'horizontal') {
        if (direction === 'vertical') {
            mirrorVertical.value = !mirrorVertical.value;
        } else if (direction === 'horizontal') {
            mirrorHorizontal.value = !mirrorHorizontal.value;
        }
    }

    /** The cells of a selection, off the canvas too. */
    function boundsCells(b: Bounds): Map<string, true> {
        const out = new Map<string, true>()
        for (let y = b.minY; y <= b.maxY; y++) for (let x = b.minX; x <= b.maxX; x++) {
            if (!b.mask || b.mask.has(`${x - b.minX}_${y - b.minY}`)) out.set(`${x}_${y}`, true)
        }
        return out
    }
    const maskIn = (cells: Map<string, true>, x: number, y: number) => markRaw(new Set([...cells.keys()].map(key => {
        const p = key2Point(key)
        return `${p.x - x}_${p.y - y}`
    })))

    /* Dragging a handle of the selection: its pixels float in the virtual
       layer, as when it is moved, and every step starts again from what was
       lifted, so a drag back and forth loses nothing. A step can touch every
       pixel of a big board, so it works on plain numbers, row by row: 0 is
       outside the selection, 1 an empty pixel in it, else the color + 2. */
    type Cells = {box: Box; at: Int32Array}
    let lifted: {from: Bounds; pixels: { [key: string]: number }; cells: Cells; pull: Pull | null} | null = null
    /** The shape being dragged, when it isn't a plain rectangle. */
    const liftedShape = shallowRef<Cells | null>(null)

    function cellsOf(pixels: { [key: string]: number }, b: Bounds): Cells {
        const w = b.maxX - b.minX + 1, h = b.maxY - b.minY + 1, at = new Int32Array(w * h)
        if (b.mask) b.mask.forEach(key => { const {x, y} = key2Point(key); at[y * w + x] = 1 })
        else at.fill(1)
        for (const key of Object.keys(pixels)) {
            const {x, y} = key2Point(key)
            if (pixels[key]! >= 0) at[(y - b.minY) * w + x - b.minX] = pixels[key]! + 2
        }
        return {box: {x: b.minX, y: b.minY, w, h}, at}
    }
    function pullCells(cells: Cells, {box, at}: Pull): Cells {
        const out = new Int32Array(box.w * box.h)
        for (let y = 0, i = 0; y < box.h; y++) for (let x = 0; x < box.w; x++, i++) {
            const from = at(box.x + x, box.y + y)
            if (from >= 0) out[i] = cells.at[from]!
        }
        return {box, at: out}
    }
    /** Its pixels, or only those on the board. */
    function cellPixels({box, at}: Cells, onBoard = false): { [key: string]: number } {
        const {width, height} = editorData.value, out: { [key: string]: number } = {}
        for (let y = 0, i = 0; y < box.h; y++) for (let x = 0; x < box.w; x++, i++) {
            if (at[i]! < 2) continue
            const px = box.x + x, py = box.y + y
            if (!onBoard || (px >= 0 && py >= 0 && px < width && py < height)) out[`${px}_${py}`] = at[i]! - 2
        }
        return out
    }

    function liftSelection() {
        const b = {...selectionState.value.bounds}
        immigrateVirtualLayer()
        const pixels = virtualLayer.value.pixels
        lifted = {from: b, pixels, cells: cellsOf(pixels, b), pull: null}
    }
    function showLifted(pull: Pull, crop: boolean) {
        const cells = pullCells(lifted!.cells, pull), {x: x0, y: y0, w, h} = cells.box
        let minX = w, minY = h, maxX = -1, maxY = -1, count = 0
        for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
            if (!cells.at[i]) continue
            count++
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            maxY = y
        }
        // Squeezing a few scattered cells can miss every one of them.
        if (!count) return
        if (!crop) { minX = minY = 0; maxX = w - 1; maxY = h - 1 }
        lifted!.pull = pull
        virtualLayer.value.pixels = markRaw(cellPixels(cells, true))
        liftedShape.value = count === (maxX - minX + 1) * (maxY - minY + 1) ? null : cells
        selectionState.value.bounds = {minX: x0 + minX, minY: y0 + minY, maxX: x0 + maxX, maxY: y0 + maxY, active: true}
        markFullRedraw()
        drawTurn.value++
    }
    function stretchLifted(to: Box) {
        if (lifted) showLifted(fitBox(lifted.cells.box, to), false)
    }
    function spinLifted(degrees: number) {
        if (lifted) showLifted(spinBox(lifted.cells.box, degrees), true)
    }
    /** Lays it down where it is, or with `back` as it was. The caller saves. */
    function dropLifted(back = false) {
        if (!lifted) return
        const {from, pixels, cells, pull} = lifted
        const shape = liftedShape.value
        lifted = liftedShape.value = null
        if (back || !pull) {
            virtualLayer.value.pixels = markRaw(pixels)
            selectionState.value.bounds = from
            mergeVirtualLayer()
            return
        }
        virtualLayer.value.pixels = markRaw(cellPixels(pullCells(cells, pull)))
        if (shape) {
            const {minX, minY} = selectionState.value.bounds, {box, at} = shape, mask = new Set<string>()
            for (let y = 0, i = 0; y < box.h; y++) for (let x = 0; x < box.w; x++, i++) {
                if (at[i]) mask.add(`${box.x + x - minX}_${box.y + y - minY}`)
            }
            selectionState.value.bounds.mask = markRaw(mask)
        }
        mergeVirtualLayer()
        onOtherFrames(layer => {
            const [inside, rest] = splitPixels(layer.pixels, from)
            layer.pixels = markRaw(Object.assign(rest, cellPixels(pullCells(cellsOf(inside, from), pull))))
        })
    }
    /** With the all-frames mode on: the current layer in the other frames. */
    function onOtherFrames(fn: (layer: Layer) => void) {
        const layer = editorData.value.layers[currentLayerIndex.value]!
        if (allFrames.value) onEveryFrame(currentLayerIndex.value, l => { if (l !== layer) fn(l) })
    }

    /** Turns, flips or scales the selection -- the whole layer without one --
     *  and takes the selection's outline along. */
    function remapPixels(make: (box: { x: number; y: number; w: number; h: number }) => Remap): void {
        if (layerLocked.value) return
        const b = selectionState.value.bounds
        const remap = make(b.active
            ? {x: b.minX, y: b.minY, w: b.maxX - b.minX + 1, h: b.maxY - b.minY + 1}
            : {x: 0, y: 0, w: editorData.value.width, h: editorData.value.height})
        const {x, y, w, h} = remap.box
        let mask: Set<string> | undefined
        if (b.active && b.mask) {
            mask = maskIn(remap.map(boundsCells(b)), x, y)
            // Halving a few scattered cells can miss every one of them.
            if (!mask.size) return
        }
        noteSelection()
        const turn = (layer: Layer) => {
            const [inside, next] = b.active ? splitPixels(layer.pixels, b) : [layer.pixels, {} as { [key: string]: number }]
            remap.map(new Map(Object.entries(inside))).forEach((v, key) => { next[key] = v })
            layer.pixels = markRaw(next)
        }
        turn(editorData.value.layers[currentLayerIndex.value]!)
        onOtherFrames(turn)
        if (b.active) {
            selectionState.value.bounds = {minX: x, minY: y, maxX: x + w - 1, maxY: y + h - 1, active: true, mask}
        }
        saveState()
    }

    const flipSelectionHorizontal = () => remapPixels(box => flipBox(box, 'x'))
    const flipSelectionVertical = () => remapPixels(box => flipBox(box, 'y'))
    const rotateSelection = () => remapPixels(turnBox)
    const scaleSelection = (factor: number) => {
        if (!selectionState.value.bounds.active) return
        const {width, height} = editorData.value
        // Doubled without end it froze the page.
        const b = selectionState.value.bounds
        if ((b.maxX - b.minX + 1) * factor > width * 2 || (b.maxY - b.minY + 1) * factor > height * 2) return
        remapPixels(box => scaleBox(box, factor, width, height))
    }

    let cutFrom: Bounds | null = null
    function immigrateVirtualLayer() {
        noteSelection()
        cutFrom = selFrom
        virtualLayer.value.pixels = markRaw(getContentInBound(true));
        editorData.value.layers.splice(currentLayerIndex.value + 1, 0, virtualLayer.value);
        markFullRedraw()
        drawTurn.value++;
    }

    const allFrames = ref(false)

    function translateLayer(layer: Layer, dx: number, dy: number) {
        const moved: { [key: string]: number } = {}
        Object.keys(layer.pixels).forEach(key => {
            const {x, y} = key2Point(key)
            moved[`${x + dx}_${y + dy}`] = layer.pixels[key]!
        })
        layer.pixels = markRaw(moved)
    }

    /* Shifts whole layers by (dx, dy) -- the move tool with several layers
       picked. Live during a drag; the caller saves the step at the end. */
    function translateLayers(indices: number[], dx: number, dy: number) {
        if (!dx && !dy) return
        for (const i of indices) {
            const layer = editorData.value.layers[i]
            if (layer && !layer._virtual && !layer.locked) translateLayer(layer, dx, dy)
        }
        markFullRedraw()
        drawTurn.value++
    }

    function mergeVirtualLayer() {
        if (selFrom && sameBounds(selFrom, selectionState.value.bounds)) selFrom = null
        const vi = editorData.value.layers.indexOf(virtualLayer.value)
        if (vi <= 0) {
            virtualLayer.value.pixels = markRaw({})
            virtualLayer.value.x = 0
            virtualLayer.value.y = 0
            markFullRedraw()
            drawTurn.value++;
            return
        }

        const host = editorData.value.layers[vi - 1]!
        const {x: dx, y: dy, pixels: moved} = virtualLayer.value
        const under = host.pixels
        for (const key of Object.keys(moved)) {
            const {x, y} = key2Point(key)
            under[`${x + dx}_${y + dy}`] = moved[key] ?? -1
        }
        editorData.value.layers.splice(vi, 1);

        const cut = cutFrom
        cutFrom = null
        if (cut && (dx || dy)) onOtherFrames(layer => {
            const [inside, rest] = splitPixels(layer.pixels, cut)
            for (const key of Object.keys(inside)) {
                const {x, y} = key2Point(key)
                rest[`${x + dx}_${y + dy}`] = inside[key]!
            }
            layer.pixels = markRaw(rest)
        })

        if (allFrames.value && (dx || dy) && !selectionState.value.bounds.active) {
            const anim = editorData.value.meta?.animation
            if (anim?.frames?.length) {
                const all: Layer[] = [...(anim.shared ?? [])]
                anim.frames.forEach(f => all.push(...(f.layers ?? [])))
                all.forEach(l => {
                    if (l !== host) translateLayer(l, dx, dy)
                })
            }
        }

        virtualLayer.value.pixels = markRaw({})
        virtualLayer.value.x = 0
        virtualLayer.value.y = 0
        markFullRedraw()
        drawTurn.value++;
    }

    /* Drops the content being moved (the lifted virtual layer) onto another
       board instead of back onto this one: it leaves this board (one undo
       step here) and lands on the target as a new layer, at the spot it was
       dropped on the desk. The target becomes active. `copy` (Alt held)
       puts the content back where it was lifted from instead, so only a copy
       goes over. Returns the pixels. */
    function dropVirtualOnBoard(targetId: string, copy = false): number {
        const src = boards.value.find(b => b.id === activeBoardId.value)
        const target = boards.value.find(b => b.id === targetId)
        const vi = editorData.value.layers.indexOf(virtualLayer.value)
        if (!src || !target || targetId === activeBoardId.value || vi < 0) return 0
        const dx = virtualLayer.value.x + Math.round(src.x - target.x)
        const dy = virtualLayer.value.y + Math.round(src.y - target.y)
        const srcColors = editorData.value.colors
        const hex: { [key: string]: string } = {}
        for (const key of Object.keys(virtualLayer.value.pixels)) {
            const c = srcColors[virtualLayer.value.pixels[key]!]
            if (!c) continue
            const {x, y} = key2Point(key)
            hex[`${x + dx}_${y + dy}`] = c
        }
        const srcName = editorData.value.name || 'Board'
        if (copy) {
            // Back to where it was lifted from: merge at no offset.
            virtualLayer.value.x = 0
            virtualLayer.value.y = 0
            mergeVirtualLayer()
        } else {
            editorData.value.layers.splice(vi, 1)
            virtualLayer.value.pixels = markRaw({})
            virtualLayer.value.x = 0
            virtualLayer.value.y = 0
            markFullRedraw()
            drawTurn.value++
        }
        selectionState.value.bounds.active = false
        if (!copy) saveState()
        const count = Object.keys(hex).length
        setActiveBoard(targetId)
        if (!count) return 0
        const colors = editorData.value.colors
        const out: { [key: string]: number } = {}
        for (const key of Object.keys(hex)) out[key] = findOrCreateColor(hex[key]!, colors)
        editorData.value.layers.push({name: srcName, pixels: markRaw(out), x: 0, y: 0})
        currentLayerIndex.value = editorData.value.layers.length - 1
        layerActive.value = true
        editorData.value.colors = colors.map(c => c.toUpperCase())
        markFullRedraw()
        drawTurn.value++
        saveState()
        return count
    }

    function move(dx: number, dy: number): void {
        virtualLayer.value.x += dx
        virtualLayer.value.y += dy
        markFullRedraw()
        drawTurn.value++;
    }

    /** `anchor` is the part of the art that stays put: 0 left / top, 1 middle,
     *  2 right / bottom. The canvas grows or shrinks on the other sides. */
    function resize({width, height, anchor = {x: 0, y: 0}, shift}: { width: number; height: number; anchor?: Pt; shift?: Pt }): void {
        const dx = shift ? shift.x : Math.floor((width - editorData.value.width) * anchor.x / 2)
        const dy = shift ? shift.y : Math.floor((height - editorData.value.height) * anchor.y / 2)
        if (dx || dy) {
            forEachLayer(layer => translateLayer(layer, dx, dy))
            const guides: any = editorData.value.meta?.guides
            if (guides?.v) guides.v = guides.v.map((v: number) => v + dx).filter((v: number) => v >= 0 && v <= width)
            if (guides?.h) guides.h = guides.h.map((v: number) => v + dy).filter((v: number) => v >= 0 && v <= height)
            const s = selectionState.value.bounds
            s.minX += dx; s.maxX += dx; s.minY += dy; s.maxY += dy
            sharedRev.value++
        }
        editorData.value.width = width
        editorData.value.height = height
        const b = selectionState.value.bounds
        if (b.active) {
            if (b.minX > width - 1 || b.minY > height - 1 || b.maxX < 0 || b.maxY < 0) {
                b.active = false
                selectionState.value.selecting = false
            } else {
                b.maxX = Math.min(b.maxX, width - 1)
                b.maxY = Math.min(b.maxY, height - 1)
            }
        }
        saveState();
    }

    /** How many local artworks are waiting to be uploaded. */
    function localPendingCount() {
        const workspaces: { [key: string]: EditorData } = getStorageItem('workspaces')
        return Object.values(workspaces).filter(w => w && validateEditorData(w)).length
    }

    /** `onProgress` lets a caller show what is happening; uploads are one at a
     *  time already, so it fires per artwork. */
    async function syncLocalToCloud(onProgress?: (done: number, total: number) => void) {
        if (!auth.isLogged) return
        const workspaces: { [key: string]: EditorData } = getStorageItem('workspaces')
        const keys = Object.keys(workspaces)
        if (keys.length === 0) return
        const total = keys.filter(k => workspaces[k] && validateEditorData(workspaces[k]!)).length
        onProgress?.(0, total)

        let synced = 0
        const failed: string[] = []
        for (const key of keys) {
            const item = workspaces[key]
            if (!item || !validateEditorData(item)) continue
            try {
                const payload = {
                    name: item.name || 'Untitled',
                    desc: item.desc || '',
                    tags: item.tags || [],
                    width: item.width,
                    height: item.height,
                    colors: item.colors,
                    layers: item.layers,
                    template: item.template,
                    id_string: '',
                    map_numbers: layers2MapNumbers(item),
                    is_public: item.is_public,
                    meta: item.meta ?? {},
                }
                await useNativeFetch<SharedPage>(`/coloring/shared-pages/`, {
                    method: 'POST',
                    body: payload
                })
                synced++
                onProgress?.(synced, total)
            } catch (e) {
                failed.push(key)
                console.error(`Failed to sync workspace ${key}:`, e)
            }
        }
        if (failed.length === 0) {
            localStorage.setItem('workspaces', '{}')
            localStorage.setItem('histories', '{}')
            localStorage.setItem('workspace_current', '')
            try { localStorage.removeItem('workspace_layout') } catch {  }
            void clearWorkspaceFull()
            localWS.value = {}
            histories.value = {}
        } else {
            const keep: { [key: string]: EditorData } = {}
            for (const key of failed) keep[key] = workspaces[key]!
            try { localStorage.setItem('workspaces', JSON.stringify(keep)) } catch {  }
            localWS.value = keep
            toast.error($i18n.t('c_PXEditor.syncFailed', {count: failed.length}, failed.length))
        }
        if (synced > 0) {
            toast.success($i18n.t('c_PXEditor.synced', {count: synced}, synced))
        }
    }

    return {
        editorData,
        boards,
        activeBoardId,
        boardsRev,
        setActiveBoard,
        addBoard,
        addBoardWithData,
        moveBoard,
        removeBoard,
        saveWorkspaceLayout,
        suspended,
        keepLocal,
        handOver,
        takeOver,
        settle,
        onSettled,
        currentTool,
        brushSize,
        setBrushSize,
        stampData,
        setStamp,
        stampAt,
        tileBrush,
        brushSnap,
        brushIso,
        brushFlipH,
        brushFlipV,
        brushErase,
        brushRecents,
        brushGrid,
        activeTerrain,
        setTileBrush,
        brushCellAt,
        brushOrigin,
        placeTile,
        bgConfig,
        setBg,
        setArtTileset,
        currentColorIndex,
        pickedColorIndex,
        colorIndexAt,
        currentLayerIndex,
        layerActive,
        nothingSelected,
        selectNothing,
        activeScope,
        activateLayer,
        mirrorHorizontal,
        mirrorVertical,
        localWS,
        localPendingCount,
        selectionState,
        validBounds,
        drawTurn,
        hoverCell,
        boardAddedRev,
        consumeRenderDirty,
        markFullRedraw,
        history,
        historyIndex,
        load,
        flipSelectionHorizontal,
        flipSelectionVertical,
        undo,
        redo,
        canUndo,
        canRedo,
        addLayer,
        deleteLayer,
        toggleLayerVisibility,
        moveLayer,
        immigrateVirtualLayer,
        layerCount,
        applyAgentOps,
        applyAgentArt,
        applyAgentFrames,
        pickColorAt,
        useColor,
        mergeVirtualLayer,
        move,
        resetEditorData,
        setTool,
        paint,
        resize,
        clearCurrentLayer,
        toggleMirror,
        saveState,
        checkKeyInSelection,
        liftSelection,
        stretchLifted,
        spinLifted,
        dropLifted,
        liftedShape,
        selectCells,
        selectAll,
        invertSelection,
        selectColorAt,
        combineSelection,
        resizeSelection,
        deselect,
        reselect,
        colorEverywhere,
        fillMode,
        beginGradient,
        drawGradient,
        outlineLayer,
        tint,
        tintColors,
        endTint,
        crop,
        reverseFrames,
        secondColorIndex,
        swapColors,
        selectMode,
        rotateSelection,
        scaleSelection,
        erasing,
        seamless,
        wrapPt,
        shapeKind,
        shapeFilled,
        drawShape,
        endShape,
        dropShape,
        shadeDir,
        beginShade,
        layerLocked,
        toggleLayerLock,
        cycleLayerDim,
        bucketFill,
        removeColor,
        cleanupUnusedColors,
        colorUsage,
        similarColorGroups,
        mergeColorGroups,
        trimHiddenPixels,
        mergeSelectedBlock,
        selectionToBoard,
        boardRenumbered,
        isBlank,
        clipboard,
        copyActiveScope,
        pasteClipboard,
        transferScope,
        moveLayersTo,
        translateLayers,
        dropVirtualOnBoard,
        mergeLayers,
        applyPalette,
        save,
        saveNow,
        saveError,
        flush,
        syncLocalToCloud,
        importFiles,
        insertImage,
        loadAnimationFrames,
        allFrames,
        cycleGridMode,
        setGridMode,
        setGridCell,
        currentFrameIndex,
        onionSkin,
        isPlaying,
        sharedRev,
        frames,
        frameCount,
        isAnimated,
        fps,
        loopAnimation,
        sharedLayers,
        editingShared,
        editShared,
        ensureAnimation,
        addFrame,
        duplicateFrame,
        deleteFrame,
        moveFrame,
        setActiveFrame,
        setFrameDuration,
        setFps,
        toggleLoop,
        tags,
        activeTagId,
        activeTag,
        addTag,
        updateTag,
        deleteTag,
    }
})
