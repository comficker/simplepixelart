<template>
  <Widget class="home-tags" :title="$t('p_index.popularTags')">
    <template #ctl>
      <NuxtLinkLocale to="/tags" class="widget-ctl-btn" :aria-label="`${$t('p_index.viewAll')}: ${$t('p_index.popularTags')}`">
        <span class="widget-ctl-name">{{ $t('p_index.viewAll') }}</span><span class="icon icon-angle-right"/>
      </NuxtLinkLocale>
    </template>
    <!-- Server-rendered: on phones the section sits in the first screen, and
         swapping placeholder chips for the real ones (different widths, a
         different row count) shifted everything under it (CLS). The endpoint
         is cached, so this costs the render next to nothing. -->
    <TagTileGrid :tags="tags" :slots="SLOTS" chips/>
  </Widget>
</template>

<script setup lang="ts">
import type {HomeTag} from '~~/server/api/home-tags.get'

const SLOTS = 20
const {locale} = useI18n()

const {data} = await useFetch<HomeTag[]>('/api/home-tags', {
  query: {lang: locale},
  default: () => [],
})
// A failed or empty response keeps the placeholder row; the rest of the page
// is unaffected.
const tags = computed(() => data.value?.length ? data.value.slice(0, SLOTS) : null)
</script>
