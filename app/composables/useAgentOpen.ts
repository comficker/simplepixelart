const OPEN_KEY = 'agent_open'

/**
 * Whether the editor's agent tab is open. On its own, apart from
 * useAgentPanel, because the README (on every tool page, Home among them)
 * reads it: importing useAgentPanel there pulled the whole editor store
 * into pages that have no canvas.
 *
 * Worth keeping across a reload: someone mid-conversation expects to still
 * be in it. Client-side only, and read after mount. A cookie would let the
 * server render it, but putting it in SSR state made the server answer
 * every request with whatever the last one had set -- one visitor's open
 * panel became everyone's. The cost is that the panel appears a beat after
 * hydration, which on an editor that boots for seconds is not a cost.
 */
export default function useAgentOpen() {
    const open = useState('agent-open', () => false)
    const openLoaded = useState('agent-open-loaded', () => false)

    if (import.meta.client) {
        onMounted(() => {
            if (openLoaded.value) return
            openLoaded.value = true
            try { open.value = localStorage.getItem(OPEN_KEY) === '1' } catch { /* private mode */ }
        })
        watch(open, (value) => {
            try { localStorage.setItem(OPEN_KEY, value ? '1' : '0') } catch { /* quota */ }
        })
    }
    return open
}
