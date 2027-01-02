<script setup lang="ts">
// `ad`: a banner beside the title, for the public galleries (not /work).
defineProps<{ title?: string; desc?: string; ad?: boolean }>()

const sheetOpen = ref(false)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') sheetOpen.value = false
}

watch(sheetOpen, (open) => {
  if (typeof document === 'undefined') return
  if (open) document.addEventListener('keydown', onKey)
  else document.removeEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="browse" :class="{'sheet-open': sheetOpen, 'browse-bare': !$slots.filters}">
    <div v-if="$slots.filters" class="browse-scrim" aria-hidden="true" @click="sheetOpen = false"/>

    <aside v-if="$slots.filters" class="browse-filters" :aria-label="$t('c_BrowseLayout.filters')">
      <div class="browse-filters-head">
        <span class="browse-filter-cap">{{ $t('c_BrowseLayout.filters') }}</span>
        <button
            type="button"
            class="widget-ctl-btn"
            :aria-label="$t('c_BrowseLayout.closeFilters')"
            :title="$t('c_BrowseLayout.closeFilters')"
            @click="sheetOpen = false"
        >
          <span class="icon icon-close"/>
        </button>
      </div>
      <slot name="filters"/>
    </aside>

    <div class="browse-results">
      <LibraryTabs/>
      <div class="screen-head">
        <div class="screen-head-main">
          <div class="screen-head-text">
            <slot name="head">
              <h1 v-if="title" class="screen-title">{{ title }}</h1>
              <p v-if="desc" class="screen-desc">{{ desc }}</p>
            </slot>
          </div>
          <div class="screen-actions">
            <slot name="actions"/>
            <button v-if="$slots.filters" type="button" class="btn browse-filters-open" @click="sheetOpen = true">
              <span class="icon icon-adjust"/>
              <span>{{ $t('c_BrowseLayout.filters') }}</span>
            </button>
          </div>
        </div>
        <div v-if="ad" class="screen-head-ad">
          <AdSlot slot="7838948172" :width="468" :height="60" bare/>
        </div>
      </div>
      <div class="browse-content">
        <slot/>
      </div>
      <div v-if="$slots.foot" class="browse-foot">
        <slot name="foot"/>
      </div>
    </div>
  </div>
</template>
