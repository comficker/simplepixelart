import {isWindowsApp} from '~/helper/windows-app'
import {workspaceWritten} from '~/helper/workspaceSnapshot'

/* The Windows app and Edge share one storage, and an editor keeps the whole
   workspace in memory: with the app and a tab of the site both open, the one
   that saved last wrote over the other's strokes.

   So only the window in use may save. Coming into use it asks the other kind
   for the workspace; that one stores what is waiting, stops saving, and
   answers. Tabs of the site do not ask each other: with no app open nothing
   here ever acts. */

type Message = {type: 'hello' | 'here' | 'take' | 'wait' | 'done', from: string, app: boolean, to?: string}

const ANSWER_MS = 400
const FLUSH_MS = 8000
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export function useEditorHandover() {
  const store = useEditor()
  // Waiting for the other window: the editor must not take strokes.
  const busy = ref(false)
  let channel: BroadcastChannel | null = null
  const me = {from: '', app: false}
  const waiting = new Set<string>()
  let asking = false
  let round = 0
  let left = ''

  const send = (type: Message['type'], to?: string) => channel?.postMessage({...me, type, to} as Message)
  const stored = () => ['workspaces', 'workspace_current', 'workspace_layout'].map(k => localStorage.getItem(k)).join('\n')

  async function take() {
    const mine = ++round
    asking = true
    waiting.clear()
    if (store.suspended) busy.value = true
    send('take')
    await sleep(ANSWER_MS)
    asking = false
    for (let i = 0; waiting.size && i < 100; i++) await sleep(100)
    if (mine === round) await finish()
  }

  async function finish() {
    const wasSuspended = store.suspended
    if (!wasSuspended && !busy.value) return
    // Suspended while loading, so the load itself saves nothing.
    store.suspended = true
    try {
      if (!wasSuspended || stored() !== left) await store.load(undefined)
    } finally {
      store.suspended = false
      busy.value = false
    }
  }

  async function giveAway(to: string) {
    round++
    send('wait', to)
    if (!store.suspended) {
      await Promise.race([store.flush().catch(() => {}), sleep(FLUSH_MS)])
      store.suspended = true
      await workspaceWritten()
      left = stored()
    }
    busy.value = false
    send('done', to)
  }

  function onMessage({data: m}: MessageEvent<Message>) {
    if (m.app === me.app || (m.to && m.to !== me.from)) return
    if (m.type === 'take') void giveAway(m.from)
    else if (m.type === 'hello') { if (!store.suspended) send('here', m.from) }
    else if (m.type === 'here') { store.suspended = true; left = '' }
    else if (m.type === 'wait') { if (asking) { waiting.add(m.from); busy.value = true } }
    else if (m.type === 'done') waiting.delete(m.from)
  }

  const onFocus = () => { if (store.suspended) void take() }

  /** Call once the editor has loaded its workspace. */
  function start() {
    if (typeof BroadcastChannel === 'undefined') return
    me.from = generateId()
    me.app = isWindowsApp()
    channel = new BroadcastChannel('spa-editor')
    channel.onmessage = onMessage
    window.addEventListener('focus', onFocus)
    // Opened behind another window: leave the workspace with the one in use.
    if (document.hasFocus()) void take()
    else send('hello')
  }

  onBeforeUnmount(() => {
    round++
    window.removeEventListener('focus', onFocus)
    channel?.close()
    channel = null
    store.suspended = false
  })

  return {busy, start}
}

function generateId() {
  return Math.random().toString(36).slice(2)
}
