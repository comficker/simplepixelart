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
  <div class="page prose">
    <p class="page-meta">{{ $t('p_pixel-art-grid.meta') }}</p>
    <h1>{{ $t('p_pixel-art-grid.h1') }}</h1>
    <p>{{ $t('p_pixel-art-grid.intro') }}</p>

    <ArtIdeaGallery v-if="ideas?.results?.length" :items="ideas.results" grid/>

    <p>
      <NuxtLinkLocale to="/editor?new=true" class="btn primary">{{ $t('p_pixel-art-grid.openBlank') }}</NuxtLinkLocale>
    </p>

    <h2>{{ $t('p_pixel-art-grid.bySizeH') }}</h2>
    <p>
      <template v-for="(s, i) in SIZES" :key="s"><NuxtLinkLocale :to="`/arts/size-${s}`">{{ $t('p_easy-pixel-art.labelPixelArt', {label: s.replace('x', '×')}) }}</NuxtLinkLocale><span v-if="i < SIZES.length - 1" aria-hidden="true"> · </span></template>
    </p>
    <p v-html="$t('p_pixel-art-grid.paper')"/>

    <ToolReadme :toc="false">
      <QnA :title="$t('common.questionsAmpAnswers')" :items="faq"/>
    </ToolReadme>
  </div>
</template>
