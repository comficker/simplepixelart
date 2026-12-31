<script setup lang="ts">
const easyArtLink = useEasyArtLink()
import {KEEP_THIN_SIZES, MIN_SIZE_ARTS} from '~/helper/thin-tags'

const {t, locale} = useI18n()
const localHtml = useLocalHtml()

// Every size gallery worth a visit, so they are one click from the footer
// rather than reachable only through the art pages.
const {data} = await useAuthFetch<{width: number, height: number, count: number}[]>('/coloring/shared-pages/sizes/', {
  key: 'art-sizes',
})
const sizes = computed(() => (data.value || [])
    .filter(s => s.width > 0 && s.height > 0
        && (s.count >= MIN_SIZE_ARTS || KEEP_THIN_SIZES.has(`size-${s.width}x${s.height}`))))
const square = computed(() => sizes.value.filter(s => s.width === s.height).sort((a, b) => a.width - b.width))
const other = computed(() => sizes.value.filter(s => s.width !== s.height).sort((a, b) => b.count - a.count))
const fmt = (n: number) => new Intl.NumberFormat(locale.value).format(n)

useCustomSeoMeta({
  title: () => t('p_arts_sizes.seoTitle'),
  description: () => t('p_arts_sizes.seoDescription'),
  canonical: 'https://simplepixelart.com/arts/sizes',
})
</script>

<template>
  <ToolLayout>
    <div class="screen">
      <div class="screen-head">
        <div class="screen-head-main">
          <div class="screen-head-text">
            <h1 class="screen-title">{{ $t('p_arts_sizes.h1') }}</h1>
          </div>
        </div>
      </div>

      <Widget :title="$t('p_arts_sizes.squareH')">
        <ul class="size-grid">
          <li v-for="s in square" :key="`${s.width}x${s.height}`">
            <NuxtLinkLocale :to="`/arts/size-${s.width}x${s.height}`" class="size-tile" :aria-label="$t('p_easy-pixel-art.labelPixelArt', {label: `${s.width}×${s.height}`})">
              <span class="size-tile-label">{{ s.width }}×{{ s.height }}</span>
              <span class="size-tile-count">{{ fmt(s.count) }}</span>
            </NuxtLinkLocale>
          </li>
        </ul>
      </Widget>

      <Widget v-if="other.length" :title="$t('p_arts_sizes.otherH')">
        <ul class="size-grid">
          <li v-for="s in other" :key="`${s.width}x${s.height}`">
            <NuxtLinkLocale :to="`/arts/size-${s.width}x${s.height}`" class="size-tile" :aria-label="$t('p_easy-pixel-art.labelPixelArt', {label: `${s.width}×${s.height}`})">
              <span class="size-tile-label">{{ s.width }}×{{ s.height }}</span>
              <span class="size-tile-count">{{ fmt(s.count) }}</span>
            </NuxtLinkLocale>
          </li>
        </ul>
      </Widget>
    </div>

    <template #doc>
      <h2>{{ $t('p_arts_sizes.h1') }}</h2>
      <p v-html="localHtml($t('p_arts_sizes.intro'))"/>
      <ul>
        <li><NuxtLinkLocale to="/pixel-art-grid">{{ $t('p_pixel-art-grid.h1') }}</NuxtLinkLocale></li>
        <li><NuxtLinkLocale to="/8-bit-pixel-art">{{ $t('p_8-bit-pixel-art.h1') }}</NuxtLinkLocale></li>
        <li><NuxtLinkLocale :to="easyArtLink">{{ $t('p_easy-pixel-art.easyPixelArt') }}</NuxtLinkLocale></li>
      </ul>
    </template>
  </ToolLayout>
</template>

<style scoped>
.size-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

/* One size: the grid in the pixel face, its piece count under it. */
.size-tile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--space-3);
  color: var(--foreground);
  text-decoration: none;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow);
  transition: border-color var(--transition);
}

.size-tile:hover {
  border-color: var(--primary);
}

.size-tile:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.size-tile-label {
  font-family: "Micro 5", var(--font-display);
  font-size: var(--text-2xl);
  line-height: 1;
}

.size-tile-count {
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  color: var(--muted);
}
</style>
