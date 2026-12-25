import {isWindowsApp} from '~/helper/windows-app'
import {workspaceWritten} from '~/helper/workspaceSnapshot'
import type {CloudSave, Debt} from '~/stores/editor.store'

/* The Windows app and Edge share one storage, and an editor keeps the whole
   workspace in memory: with the app and a tab of the site both open, the one
   that saved last wrote over the other's strokes.

   So only the window in use may save. Coming into use it asks the other kind
   for the workspace. That one writes what it holds to the storage at once,
   stops saving, and hands over what the cloud is still owed. Tabs of the site
   do not ask each other: with no app open nothing here ever acts. */

type Message = {from: string, app: boolean, to?: string} & (
  | {type: 'hello' | 'here'}
  | {type: 'take', at: number}
  | {type: 'done', active: boolean, debt?: Debt}
  | {type: 'bye', debt: Debt}
  | {type: 'settled', save: CloudSave}
)
type Body<T = Message> = T extends Message ? Omit<T, 'from' | 'app' | 'to'> : never

// How long to wait for the other window. A request older than LATE_MS finds
// its sender already at work: a tab that slept through it, say.
const ANSWER_MS = 1500
const LATE_MS = 1000
const sleep = (ms: number) => new Promise<null>(r => setTimeout(() => r(null), ms))

export function useEditorHandover() {
  const store = useEditor()
  // Between two windows: the editor must not take strokes.
  const busy = ref(false)
  let channel: BroadcastChannel | null = null
  const me = {from: '', app: false}
  let round = 0
  let answer: ((debt: Debt) => void) | null = null
  // The other kind of window has been heard from.
  let peer = false
  // The window that had the workspace closed, leaving this undone.
  let left: Debt | null = null
  // The storage as it was handed over: unchanged, there is nothing to load.
  let handed = ''

  const send = (body: Body, to?: string) => channel?.postMessage({...me, ...body, to})
  const stored = () => ['workspaces', 'workspace_current', 'workspace_layout'].map(k => localStorage.getItem(k)).join('\n')

  async function take() {
    const mine = ++round
    if (store.suspended) busy.value = true
    const answered = new Promise<Debt>((r) => { answer = r })
    send({type: 'take', at: Date.now()})
    const debt = left ?? await Promise.race([answered, sleep(ANSWER_MS)])
    if (mine !== round) return
    answer = null
    if (debt || store.suspended) await finish(mine, debt)
  }

  async function finish(mine: number, debt: Debt | null) {
    const changed = !store.suspended || stored() !== handed
    busy.value = true
    // Suspended while loading, so the load itself saves nothing.
    store.suspended = true
    try {
      if (changed) await store.load(undefined)
    } finally {
      if (mine === round) {
        left = null
        store.suspended = false
        busy.value = false
        store.takeOver(debt)
      }
    }
  }

  async function giveAway(to: string, at: number) {
    const mine = ++round
    const late = Date.now() - at > LATE_MS
    const active = !store.suspended
    left = null
    // Late, the storage already holds newer work than this window does.
    const debt = active && !late ? store.handOver() : undefined
    store.suspended = true
    if (active) handed = late ? '' : stored()
    // Asked while in use: hold still, then see which window really is.
    busy.value = document.hasFocus()
    await workspaceWritten()
    send({type: 'done', active: !!debt, debt}, to)
    if (!busy.value) return
    await sleep(250)
    if (mine !== round) return
    if (document.hasFocus()) void take()
    else busy.value = false
  }

  function onMessage({data: m}: MessageEvent<Message>) {
    // For every window: the one that owes the cloud this piece may be a tab.
    if (m.type === 'settled') return store.settle(m.save)
    if (m.app === me.app || (m.to && m.to !== me.from)) return
    peer = true
    if (m.type === 'take') void giveAway(m.from, m.at)
    else if (m.type === 'done') { if (m.active) answer?.(m.debt!) }
    else if (m.type === 'bye') left = m.debt
    else if (m.type === 'hello') { if (!store.suspended) send({type: 'here'}, m.from) }
    else if (m.type === 'here') { store.suspended = true; handed = '' }
  }

  const onFocus = () => { if (store.suspended) void take() }
  // Written the moment the window is left, not when the other one asks.
  const onBlur = () => { if (peer && !store.suspended) store.keepLocal() }
  const leave = () => { if (peer && !store.suspended) send({type: 'bye', debt: store.keepLocal()}) }

  /** Call once the editor has loaded its workspace. */
  function start() {
    if (typeof BroadcastChannel === 'undefined') return
    me.from = Math.random().toString(36).slice(2)
    me.app = isWindowsApp()
    channel = new BroadcastChannel('spa-editor')
    channel.onmessage = onMessage
    store.onSettled(save => send({type: 'settled', save}))
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    window.addEventListener('pagehide', leave)
    // Opened behind another window: leave the workspace with the one in use.
    if (document.hasFocus()) void take()
    else send({type: 'hello'})
  }

  onBeforeUnmount(() => {
    round++
    window.removeEventListener('focus', onFocus)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('pagehide', leave)
    leave()
    channel?.close()
    channel = null
    store.onSettled(null)
    store.suspended = false
    busy.value = false
  })

  return {busy, start}
}
