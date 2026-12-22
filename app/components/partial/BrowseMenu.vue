<script setup lang="ts">
import type {BrowseMenu} from '~~/server/api/browse-menu.get'

// The top bar's way into the library: popular tags, sizes and colours, each
// A-Z. In the page's HTML from the server and hidden by CSS until it opens,
// so crawlers can follow the links. The time limit keeps a cold cache from
// holding up the page; opening the menu then loads the lists.
const {locale} = useI18n()
const {data, status, refresh} = useFetch<BrowseMenu>('/api/browse-menu', {
  key: () => `browse-menu-${locale.value}`,
  query: {lang: locale},
  timeout: import.meta.server ? 2500 : undefined,
})
const loading = computed(() => status.value === 'pending')

function onOpen() {
  if (!data.value && !loading.value) refresh()
}
</script>

<template>
  <ui-dropdown-menu inline class="browse-dd" :label="$t('c_Topbar.browse')" @open="onOpen">
    <button type="button" class="hdr-link browse-btn">
      <span class="icon icon-apps"/>
      <span>{{ $t('c_Topbar.browse') }}</span>
      <span class="icon icon-chevron-down browse-caret"/>
    </button>
    <template #menu>
      <div class="browse-menu">
        <section class="browse-col browse-col-tags">
          <div class="widget-head"><div class="title"><span class="icon icon-tag"/>{{ $t('p_index.popularTags') }}</div></div>
          <ul v-if="data?.tags.length" class="browse-list is-cols">
            <li v-for="t in data.tags" :key="t.slug">
              <NuxtLinkLocale :to="`/arts/${t.slug}`" class="browse-link">{{ t.title }}</NuxtLinkLocale>
            </li>
          </ul>
          <div v-else class="browse-empty">{{ loading ? $t('common.loading') : '' }}</div>
          <div class="browse-foot">
            <span class="icon icon-tag" aria-hidden="true"/>
            <NuxtLinkLocale to="/tags" class="widget-ctl-btn">
              <span class="widget-ctl-name">{{ $t('c_Topbar.allTags') }}</span><span class="icon icon-angle-right"/>
            </NuxtLinkLocale>
          </div>
        </section>

        <section class="browse-col">
          <div class="widget-head"><div class="title"><span class="icon icon-ruler"/>{{ $t('crumb.sizes') }}</div></div>
          <ul v-if="data?.sizes.length" class="browse-list">
            <li v-for="s in data.sizes" :key="`${s.w}x${s.h}`">
              <NuxtLinkLocale :to="`/arts/size-${s.w}x${s.h}`" class="browse-link browse-size">{{ s.w }}×{{ s.h }}</NuxtLinkLocale>
            </li>
          </ul>
          <div v-else class="browse-empty">{{ loading ? $t('common.loading') : '' }}</div>
          <div class="browse-foot">
            <span class="icon icon-ruler" aria-hidden="true"/>
            <NuxtLinkLocale to="/arts/sizes" class="widget-ctl-btn">
              <span class="widget-ctl-name">{{ $t('c_Topbar.allSizes') }}</span><span class="icon icon-angle-right"/>
            </NuxtLinkLocale>
          </div>
        </section>

        <section class="browse-col">
          <div class="widget-head"><div class="title"><span class="icon icon-palette"/>{{ $t('common.colors') }}</div></div>
          <ul v-if="data?.colors.length" class="browse-list">
            <li v-for="c in data.colors" :key="c.slug">
              <NuxtLinkLocale :to="`/arts/${c.slug}`" class="browse-link">
                <span class="browse-swatch" :style="{background: c.swatch}" aria-hidden="true"/>{{ c.title }}
              </NuxtLinkLocale>
            </li>
          </ul>
          <div v-else class="browse-empty">{{ loading ? $t('common.loading') : '' }}</div>
          <div class="browse-foot">
            <span class="icon icon-palette" aria-hidden="true"/>
            <NuxtLinkLocale to="/arts" class="widget-ctl-btn">
              <span class="widget-ctl-name">{{ $t('c_Topbar.allArt') }}</span><span class="icon icon-angle-right"/>
            </NuxtLinkLocale>
          </div>
        </section>
      </div>
    </template>
  </ui-dropdown-menu>
</template>

<style scoped>
.browse-btn {
  background: transparent;
  border: 0;
  cursor: pointer;
  color: var(--foreground);
}

.browse-caret {
  width: var(--icon-sm);
  height: var(--icon-sm);
  color: var(--muted);
}

.browse-menu {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
  width: min(40rem, calc(100vw - 2 * var(--space-4)));
  max-height: min(32rem, calc(100vh - 5rem));
  overflow-y: auto;
}

.browse-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.browse-col > .browse-list,
.browse-col > .browse-empty {
  padding-inline: var(--space-3);
}

.browse-col > .browse-list,
.browse-col > .browse-empty {
  padding-bottom: var(--space-3);
}

.browse-col + .browse-col {
  border-left: 1px solid var(--border);
}

.browse-col .widget-head {
  padding: var(--space-3) var(--space-3) var(--space-2);
}

.browse-col .widget-head .title {
  justify-content: flex-start;
  gap: var(--space-2);
}

.browse-col .widget-head .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
  color: var(--muted);
}

.browse-list {
  display: flex;
  flex-direction: column;
  flex: 1;
  margin: 0;
  padding: 0;
  list-style: none;
}

.browse-list.is-cols {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: var(--space-3);
  align-content: start;
}

.browse-link {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2);
  margin: 0 calc(-1 * var(--space-2));
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  color: var(--foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.browse-link:hover,
.browse-link:focus-visible {
  background: var(--surface-2);
  color: var(--primary);
}

.browse-size {
  font-variant-numeric: tabular-nums;
}

.browse-swatch {
  flex-shrink: 0;
  width: var(--icon-sm);
  height: var(--icon-sm);
  border-radius: var(--radius-sm);
  box-shadow: inset 0 0 0 1px var(--border);
}

.browse-empty {
  flex: 1;
  font-size: var(--text-xs);
  color: var(--muted);
}

.browse-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-1);
  font-size: var(--text-xs);
  color: var(--muted);
  background: var(--surface-2);
  border-top: 1px solid var(--border);
}

.browse-foot > .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}
</style>
