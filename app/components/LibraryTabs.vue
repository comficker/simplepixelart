<script setup lang="ts">
// Art, tilesets, tilemaps, collections, palettes: one row over each library's
// index page, so any of them leads to the others.
import {LIBRARY_TABS} from '~/helper/nav'

const route = useRoute()
const routeBase = useRouteBaseName()
const current = computed(() => LIBRARY_TABS.find(t => t.key === routeBase(route))?.key)

const strip = ref<HTMLElement | null>(null)
onMounted(() => {
  const el = strip.value
  const on = el?.querySelector<HTMLElement>('.is-current')
  if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
})
</script>

<template>
  <nav v-if="current" ref="strip" class="lib-tabs" :aria-label="$t('nav.discovery')">
    <NuxtLinkLocale
        v-for="t in LIBRARY_TABS"
        :key="t.key"
        :to="t.to"
        class="lib-tab"
        :class="{'is-current': t.key === current}"
        :aria-current="t.key === current ? 'page' : undefined"
    >{{ $t(t.i18n) }}</NuxtLinkLocale>
  </nav>
</template>

<style scoped>
.lib-tabs {
  position: relative;
  display: flex;
  flex-shrink: 0;
  gap: var(--space-5);
  padding: 0 var(--space-4);
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid var(--border);
}

.lib-tabs::-webkit-scrollbar {
  display: none;
}

.lib-tab {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  height: 44px;
  font-size: var(--text-sm);
  font-weight: 600;
  white-space: nowrap;
  color: var(--muted);
  border-bottom: 2px solid transparent;
}

.lib-tab.is-current {
  color: var(--foreground);
  border-bottom-color: var(--primary);
}

.lib-tab:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}

@media (hover: hover) and (pointer: fine) {
  .lib-tab:hover {
    color: var(--foreground);
  }
}
</style>
