<script setup lang="ts">
import useStatefulCookie from '~/composables/useStatefulCookie'
import {LOCALES} from '~/helper/locales'
const editorBoot = useEditorBoot()
const {style: resultsColsStyle, measure: measureResults} = useResultsCols()
// The grid's page size follows the screen's shape when a column count is
// picked in settings (useResultsCols): measure the content area once loaded
// and again after a resize settles.
if (import.meta.client) {
  let t: ReturnType<typeof setTimeout> | null = null
  const measure = () => {
    const box = document.querySelector('.main > .container') as HTMLElement | null
    measureResults(box?.clientWidth || window.innerWidth, window.innerHeight)
  }
  const onResize = () => {
    if (t) clearTimeout(t)
    t = setTimeout(measure, 400)
  }
  onMounted(() => {
    measure()
    window.addEventListener('resize', onResize)
  })
  onBeforeUnmount(() => window.removeEventListener('resize', onResize))
}
// html lang plus the hreflang set. Without it /ja served lang="en" and no
// alternate links at all, so the localised URLs had nothing telling Google
// what they were or who they were for.
const localeHead = useLocaleHead({dir: true, lang: true, seo: true})
const OG_LOCALE: Record<string, string> = Object.fromEntries(LOCALES.map(l => [l.language.replace('-', '_'), l.og]))
const seoAltFlag = useSeoAlternatesFlag()
const route = useRoute()
useHead({
  htmlAttrs: {
    style: resultsColsStyle,
    lang: computed(() => localeHead.value?.htmlAttrs?.lang),
    dir: computed(() => localeHead.value?.htmlAttrs?.dir),
  },
  // A page whose localised copies are noindex (untranslated, or noindex
  // itself) keeps only en + x-default, so Google stops crawling 6 dead copies
  // of every art/palette/tag page.
  link: computed(() => {
    const links = localeHead.value?.link || []
    const flag = seoAltFlag.value
    if (!flag || flag.path !== route.path || !flag.hide()) return links
    return links.filter((l: any) => !l.hreflang || l.hreflang === 'x-default' || l.hreflang === 'en')
  }),
  // og:locale wants language_TERRITORY (ogp.me); the i18n module writes the
  // bare language ("en", "ja", "zh_Hans"), which onpage-minimum flags.
  meta: computed(() => (localeHead.value?.meta || []).map((m: any) =>
      m.property === 'og:locale' || m.property === 'og:locale:alternate'
          ? {...m, content: OG_LOCALE[m.content] || m.content}
          : m)),
})
const loginModal = useLoginModal()
// First visit: the boot-log welcome (WelcomeLog), loaded on its own chunk
// only when it will show, once the page has loaded and gone idle, so it never
// weighs on a first render. Not on the editor (it opens on its own board
// setup), nor on the other workspaces -- tileset, tilemap, slicer: it talks
// about the pixel editor and its "Start drawing" sent someone who came to
// build a tileset off to /editor. Nor the sign-in flow, crawlers, audit tools.
const showWelcome = ref(false)
if (import.meta.client) {
  onMounted(() => {
    const skip = () => {
      try { if (localStorage.getItem('welcome_seen')) return true } catch { return true }
      if (/bot|crawl|spider|slurp|lighthouse|headless|preview/i.test(navigator.userAgent) || navigator.webdriver) return true
      return /^\/(?:[a-z]{2}\/)?(?:editor|auth|tilesets\/(?:editor|slicer)|tilemaps\/editor)(?:\/|$)/.test(route.path)
    }
    // Not on a timer: it waits for the visitor's first scroll, tap or key.
    // A dialog that opened by itself seconds after load was the last thing
    // to change on screen, so it set the page's Speed Index (8.2s on PSI
    // mobile), and it interrupted someone who had not done anything yet.
    const open = () => {
      if (skip()) return
      const EVENTS = ['scroll', 'pointerdown', 'keydown'] as const
      const first = () => {
        for (const e of EVENTS) window.removeEventListener(e, first, true)
        setTimeout(() => { if (!skip()) showWelcome.value = true }, 600)
      }
      for (const e of EVENTS) window.addEventListener(e, first, {capture: true, passive: true})
    }
    if (document.readyState === 'complete') open()
    else window.addEventListener('load', open, {once: true})
  })
}
const cmdk = useCommandPalette()
const rebuildVeil = useRebuildVeil()
const sideState = useStatefulCookie('dash_side')
const sideCollapsed = computed(() => sideState.value === 'collapsed')
const editorBootBg = ref('#1b1b1f')
if (import.meta.client) {
  // The palette is loaded on demand, so the shortcut that loads it lives here
  // rather than inside it.
  const onCmdK = (e: KeyboardEvent) => {
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      cmdk.toggle()
    }
  }
  window.addEventListener('keydown', onCmdK)
  onBeforeUnmount(() => window.removeEventListener('keydown', onCmdK))

  const router = useRouter()
  const FS_KEY = 'editor_fullscreen'
  router.beforeEach((to, from) => {
    if (to.path !== '/editor') return


    if (!from.matched.length || from.path === '/editor') return
    let fsOn = false
    try { const v = localStorage.getItem(FS_KEY); fsOn = !!v && v !== 'off' } catch {  }
    if (!fsOn) return
    try {
      const d = JSON.parse(localStorage.getItem('workspace_desk') || 'null')
      editorBootBg.value = (d && typeof d.bg === 'string' && /^#[0-9a-fA-F]{6}$/.test(d.bg)) ? d.bg : '#1b1b1f'
    } catch { editorBootBg.value = '#1b1b1f' }
    editorBoot.value = true
  })


  router.afterEach((to) => {
    if (to.path !== '/editor') editorBoot.value = false
  })
}
</script>

<template>
  <div class="main-wrapper dash" :class="{'side-collapsed': sideCollapsed}">
    <UiTopProgress/>
    <PartialSidebar/>
    <div class="dash-main">
      <PartialHeader/>
      <PartialTopbar/>
      <main class="main">
        <div class="container">
          <NuxtPage :transition="{ name: 'page', mode: 'out-in' }"/>
        </div>
      </main>
      <PartialFooter/>
      <ClientOnly><PartialAndroidBar/></ClientOnly>
    </div>
    <LazyUiCommandPalette v-if="cmdk.loaded.value"/>
    <LazyWelcomeLog v-if="showWelcome" @close="showWelcome = false"/>
    <PartialLoginModal v-if="loginModal.open.value" @close="loginModal.hide()" @success="loginModal.done()"/>
    <PartialSyncPrompt/>
    <PartialFeedbackCard/>
    <UiConfirmHost/>
    <ClientOnly>
      <PartialConsentBanner/>
    </ClientOnly>
    <Teleport to="body">
      <UiSonner position="bottom-right"/>
    </Teleport>
    <Teleport to="body">
      <Transition name="editor-boot">
        <div v-if="editorBoot" class="editor-boot-veil" :style="{ background: editorBootBg }" aria-hidden="true">
          <div class="eb-loader">
            <span
                v-for="i in 9"
                :key="i"
                :style="{ animationDelay: ((Math.floor((i - 1) / 3) + (i - 1) % 3) * 0.11) + 's' }"
            />
          </div>
        </div>
      </Transition>
    </Teleport>
    <Teleport to="body">
      <Transition name="editor-boot">
        <div v-if="rebuildVeil.open.value" class="editor-boot-veil rebuild-veil" role="status" aria-live="polite">
          <div class="eb-loader" aria-hidden="true">
            <span
                v-for="i in 9"
                :key="i"
                :style="{ animationDelay: ((Math.floor((i - 1) / 3) + (i - 1) % 3) * 0.11) + 's' }"
            />
          </div>
          <p class="rebuild-veil-label">{{ rebuildVeil.label.value }}</p>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style>
/* The rebuild veil uses the editor's boot chrome, plus room for a line of
   text under the loader -- and the (new) theme's background, which the boot
   veil's fixed colour below would otherwise win over. */
.editor-boot-veil.rebuild-veil {
  flex-direction: column;
  gap: var(--space-4);
  background: var(--background);
}

.rebuild-veil-label {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.editor-boot-veil {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #1b1b1f;
}
.editor-boot-enter-active {
  transition: opacity 0.18s ease;
}
.editor-boot-enter-from {
  opacity: 0;
}
.editor-boot-leave-active {
  transition: opacity 0.45s ease;
}
.editor-boot-leave-to {
  opacity: 0;
}
.eb-loader {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}
.eb-loader span {
  width: 12px;
  height: 12px;
  border-radius: var(--radius-sm);
  background: var(--primary, #5b6ee1);
  opacity: 0.18;
  transform: scale(0.7);
  animation: eb-pulse 1.15s ease-in-out infinite;
}
@keyframes eb-pulse {
  0%, 70%, 100% { opacity: 0.18; transform: scale(0.7); }
  35% { opacity: 1; transform: scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .eb-loader span { animation-duration: 0s; opacity: 0.6; transform: none; }
}

.page-enter-active,
.page-leave-active {
  transition: opacity 180ms ease, transform 220ms cubic-bezier(.22,.61,.36,1);
}
.page-enter-from {
  opacity: 0;
  transform: translateY(4px);
}
.page-leave-to {
  opacity: 0;
  transform: translateY(-2px);
}
/* The leaving page is already unmounted (its template refs are null) but
   stays on screen for the animation; a pointer event landing on it ran
   handlers against a null element. */
.page-leave-active {
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .page-enter-active,
  .page-leave-active {
    transition: none;
  }
  .page-enter-from,
  .page-leave-to {
    transform: none;
  }
}
</style>
