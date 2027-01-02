<script setup lang="ts">
// The site's menu below 1024px, where the sidebar is hidden: the same groups,
// every row named.
import {NAV_SECTIONS, PRIMARY_NAV} from '~/helper/nav'

const emit = defineEmits<{ close: [] }>()
const auth = useAuthStore()
const loginModal = useLoginModal()
const {openFeedback} = useFeedback()
const {current, themes, locale, localeList, pickTheme, pickLocale} = useSitePrefs()

const HOME = {key: 'home', to: '/', icon: 'icon-home', i18n: 'nav.home'}
const COLORING = {key: 'coloring', to: '/color-by-number', icon: 'icon-brush', i18n: 'nav.coloring'}
const sections = [
  {key: 'c_Sidebar.main', items: [HOME, ...PRIMARY_NAV, COLORING]},
  ...NAV_SECTIONS,
]

const route = useRoute()
watch(() => route.fullPath, () => emit('close'))

// Each of these opens something of its own, which this sheet would cover.
function leave(then: () => void) {
  emit('close')
  nextTick(then)
}
</script>

<template>
  <UiModal :title="$t('nav.menu')" class="site-menu" @close="emit('close')">
    <div class="site-menu-body">
      <section v-for="sec in sections" :key="sec.key">
        <h2 class="site-menu-cap">{{ $t(sec.key) }}</h2>
        <nav class="site-menu-rows" :aria-label="$t(sec.key)">
          <NuxtLinkLocale
              v-for="i in sec.items"
              :key="i.key"
              :to="i.to"
              class="site-menu-row"
              exact-active-class="is-current"
              @click="emit('close')"
          >
            <span class="icon" :class="i.icon"/><span>{{ $t(i.i18n) }}</span>
          </NuxtLinkLocale>
        </nav>
      </section>

      <section class="site-menu-prefs">
        <label>
          <span>{{ $t('c_TopPrefs.language') }}</span>
          <select :value="locale" @change="(e) => leave(() => pickLocale((e.target as HTMLSelectElement).value))">
            <option v-for="l in localeList" :key="l.code" :value="l.code">{{ l.name }}</option>
          </select>
        </label>
        <label>
          <span>{{ $t('c_TopPrefs.theme') }}</span>
          <select :value="current" @change="(e) => leave(() => pickTheme((e.target as HTMLSelectElement).value))">
            <option v-for="t in themes" :key="t.id" :value="t.id">{{ $t(t.i18n) }}</option>
          </select>
        </label>
        <nav class="site-menu-rows">
          <NuxtLinkLocale to="/settings" class="site-menu-row" exact-active-class="is-current" @click="emit('close')">
            <span class="icon icon-cog"/><span>{{ $t('common.settings') }}</span>
          </NuxtLinkLocale>
          <button type="button" class="site-menu-row" @click="leave(() => openFeedback('header'))">
            <span class="icon icon-chat"/><span>{{ $t('c_Feedback.title') }}</span>
          </button>
        </nav>
      </section>
    </div>

    <div v-if="!auth.isLogged" class="site-menu-foot">
      <button type="button" class="btn" @click="leave(() => loginModal.show())">{{ $t('c_SocialAuth.login') }}</button>
      <button type="button" class="btn primary" @click="leave(() => loginModal.show(undefined, 'register'))">{{ $t('c_LoginModal.createAccount') }}</button>
    </div>
  </UiModal>
</template>

<style>
html:has(.site-menu) {
  overflow: hidden;
}

/* The shared dialog, docked to the left edge at full height. */
.share-overlay:has(> .site-menu) {
  align-items: stretch;
  justify-content: flex-start;
  padding: 0;
}

.share-modal.ui-modal.site-menu {
  gap: 0;
  width: min(22.5rem, calc(100vw - 2.5rem));
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border-width: 0 1px 0 0;
  border-radius: 0;
  animation: site-menu-in 180ms cubic-bezier(.22, .61, .36, 1);
}

@keyframes site-menu-in {
  from { transform: translateX(-24px); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .share-modal.ui-modal.site-menu { animation: none; }
}

.site-menu > .ui-modal-head {
  flex-shrink: 0;
  justify-content: center;
  min-height: 56px;
  padding: 0 var(--space-5);
  border-bottom: 1px solid var(--border);
}

.site-menu-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.site-menu-body > section {
  padding: var(--space-3) var(--space-3);
}

.site-menu-body > section + section {
  border-top: 1px solid var(--border);
}

.site-menu-cap {
  margin: 0;
  padding: var(--space-1) var(--space-2);
  font-family: inherit;
  font-size: var(--text-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}

.site-menu-rows {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.site-menu-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  min-height: 44px;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.25;
  text-align: left;
  color: var(--foreground);
}

.site-menu-row > span:last-child {
  min-width: 0;
  overflow-wrap: anywhere;
}

.site-menu-row > .icon {
  flex-shrink: 0;
  width: var(--icon-md);
  height: var(--icon-md);
  color: var(--muted);
}

.site-menu-row:active,
.site-menu-row.is-current {
  background: var(--surface-2);
}

.site-menu-row.is-current > .icon {
  color: var(--primary);
}

.site-menu-row:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}

.site-menu-prefs label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: 44px;
  padding: 0 var(--space-2);
  font-size: var(--text-sm);
  font-weight: 600;
}

/* 16px: iOS zooms the page into a smaller field. */
.site-menu-prefs select {
  width: 55%;
  height: 36px;
  padding: 0 var(--space-3);
  font-size: var(--text-base);
  color: var(--foreground);
  background: var(--field);
  border: 1px solid var(--field-border);
  border-radius: var(--radius-sm);
}

.site-menu-foot {
  display: grid;
  flex-shrink: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  padding: var(--space-4);
  padding-bottom: max(var(--space-4), env(safe-area-inset-bottom));
  border-top: 1px solid var(--border);
}

.site-menu-foot .btn {
  justify-content: center;
  min-height: 44px;
}
</style>
