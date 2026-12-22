<script setup lang="ts">
import type {ResponseSharedPage} from '~/types'
const {t} = useI18n()

// "pixel art grid" searchers want a piece with its squares drawn in, to copy
// cell by cell on paper or in the editor. Square pieces from 8x8 to 20x20,
// most liked first, each drawn with its grid (ArtIdeaGallery `grid`).
const SIZES = ['8x8', '10x10', '12x12', '16x16', '20x20']
const {data: ideas} = await useAuthFetch<ResponseSharedPage>('/coloring/shared-pages/', {
  key: 'pixel-art-grid-ideas',
  query: {status: 'public', width__lt: 21, height__lt: 21, is_ai: 'false', ordering: '-score,-id', page_size: 120},
  transform: (res: ResponseSharedPage) => res?.results ? {
    ...res,
    results: res.results.filter(a => +a.width === +a.height && +a.width >= 8).slice(0, 36),
  } : res,
})
const artAlt = useArtAlt()
const localHtml = useLocalHtml()
const artImage = useArtImage()

const faq = computed(() => [0, 1, 2].map(i => ({
  q: t(`p_pixel-art-grid.faq${i}q`),
  a: t(`p_pixel-art-grid.faq${i}a`),
})))

useCustomSeoMeta({
  title: () => t('p_pixel-art-grid.seoTitle'),
  description: () => t('p_pixel-art-grid.seoDescription'),
  keywords: 'pixel art grid, pixel art grid easy, easy pixel art grid, graph paper pixel art, pixel art on paper, pixel art grid template',
  canonical: 'https://simplepixelart.com/pixel-art-grid',
  ogType: 'article',
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        ...(ideas.value?.results?.length ? [{
          '@type': 'ImageGallery',
          name: t('p_pixel-art-grid.h1'),
          url: 'https://simplepixelart.com/pixel-art-grid',
          image: ideas.value.results.map(a => ({
            '@type': 'ImageObject',
            contentUrl: artImage(a),
            name: artAlt(a.name, t('c_Card.pixelArtArtwork'), a),
            url: `https://simplepixelart.com/art/${a.id_string}`,
            width: a.width,
            height: a.height,
            ...(a.creator?.username ? {creator: {'@type': 'Person', name: a.creator.username}} : {}),
            creditText: a.creator?.username || 'SimplePixelArt',
            copyrightNotice: a.creator?.username || 'SimplePixelArt',
            acquireLicensePage: `https://simplepixelart.com/art/${a.id_string}`,
          })),
        }] : []),
        {
          '@type': 'FAQPage',
          mainEntity: faq.value.map(f => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: {'@type': 'Answer', text: f.a.replace(/<[^>]+>/g, '')},
          })),
        },
      ],
    }),
  }],
})
</script>

<template>
  <ToolLayout>
    <div class="screen">
      <div class="screen-head">
        <div class="screen-head-main">
          <div class="screen-head-text">
            <h1 class="screen-title">{{ $t('p_pixel-art-grid.h1') }}</h1>
            <p class="screen-desc">{{ $t('p_pixel-art-grid.intro') }}</p>
          </div>
          <div class="screen-actions">
            <NuxtLinkLocale to="/editor?new=true" rel="nofollow" class="btn primary">
              <span class="icon icon-pen"/><span>{{ $t('p_pixel-art-grid.openBlank') }}</span>
            </NuxtLinkLocale>
          </div>
        </div>
      </div>

      <Widget v-if="ideas?.results?.length" :title="$t('p_pixel-art-grid.meta')">
        <ArtIdeaGallery :items="ideas.results" grid/>
      </Widget>
    </div>

    <template #doc>
      <h2>{{ $t('p_pixel-art-grid.bySizeH') }}</h2>
      <ul>
        <li v-for="s in SIZES" :key="s">
          <NuxtLinkLocale :to="`/arts/size-${s}`">{{ $t('p_easy-pixel-art.labelPixelArt', {label: s.replace('x', '×')}) }}</NuxtLinkLocale>
        </li>
      </ul>
      <p v-html="localHtml($t('p_pixel-art-grid.paper'))"/>

      <QnA :title="$t('common.questionsAmpAnswers')" :items="faq"/>
    </template>
  </ToolLayout>
</template>
