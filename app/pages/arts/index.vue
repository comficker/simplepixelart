<script setup lang="ts">
const {t, locale} = useI18n()
import type {APIResponse, TagSchema} from "~/types";

const route = useRoute()
const page = computed(() => route.query.page ? Number.parseInt(route.query.page.toString()) : 1)

const hasFilterQuery = computed(() =>
    !!(route.query.width || route.query.height || route.query.is_iso || route.query.is_anim || route.query.license || route.query.made || route.query.sort || route.query.search),
)

// Same-key kick-off so the artwork list and the tag list travel together
// instead of the grid waiting a whole round trip for the tags.
useArtListFetch({limit: 24})

// The five tags with the most artworks; typing in the widget narrows them in
// the same order (?popular=1 ranks by public art count).
const TAG_LIMIT = 5
const tagQuery = ref('')
const {data: tagsRes} = await useAuthFetch<APIResponse<TagSchema>>('/coloring/tags/', {
  query: computed(() => ({page_size: TAG_LIMIT, popular: 1, search: tagQuery.value || undefined})),
  key: `arts-tags-${locale.value}`,
})

const tags = computed(() => tagsRes.value?.results || [])

const canonicalUrl = computed(() => {
  const base = 'https://simplepixelart.com/arts'
  if (hasFilterQuery.value) return base
  return page.value > 1 ? `${base}?page=${page.value}` : base
})

const seoTitle = computed(() =>
    page.value > 1
        ? `${t('seo.arts.title')} — ${page.value}`
        : t('seo.arts.title'),
)

useCustomSeoMeta({
  title: seoTitle,
  description: () => t('seo.arts.description'),
  keywords: () => t('seo.arts.keywords'),
  canonical: canonicalUrl,
  robots: () => (page.value > 1 || hasFilterQuery.value) ? 'noindex, follow' : 'index, follow',
  ogImage: 'https://simplepixelart.com/og-image-v2.png',
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Pixel Art Gallery',
        description: 'Curated collection of free pixel art creations from artists worldwide',
        url: canonicalUrl.value,
        isPartOf: {
          '@type': 'WebSite',
          name: 'SimplePixelArt.com',
          url: 'https://simplepixelart.com/'
        }
      })
    }
  ]
})
</script>

<template>
  <div class="page">
    <item-list
        :limit="24"
        show-filter
        draw
        :title="$t('p_arts.pixelArtGallery')"
        :desc="$t('p_arts.browseThousandsOfFreePixelArt')"
    >
      <template #actions>
        <NuxtLinkLocale to="/collections" class="btn">
          <span class="icon icon-rhombus"/><span>{{ $t('p_arts.collections') }}</span>
        </NuxtLinkLocale>
        <NuxtLinkLocale to="/tilesets" class="btn">
          <span class="icon icon-grid"/><span>{{ $t('p_arts.tilesets') }}</span>
        </NuxtLinkLocale>
      </template>
      <template #filters-extra>
        <BrowseFilter :label="$t('common.tags')" icon="icon-flag" :value="String(tagsRes?.count || tags.length)">
          <BrowseSearch v-model="tagQuery" :placeholder="$t('p_arts.searchTags')" :delay="300"/>
          <BrowseOpt v-for="t in tags" :key="t.id_string" :to="`/arts/${t.id_string}`">
            {{ t.title || t.name }}
          </BrowseOpt>
          <span v-if="!tags.length && tagQuery" class="text-xs text-muted">{{ $t('p_arts.noTagsMatch', {q: tagQuery}) }}</span>
        </BrowseFilter>
      </template>
    </item-list>
  </div>
</template>
