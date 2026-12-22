<script setup lang="ts">
import type {ResponseSharedPage} from '~/types'
const {t} = useI18n()

// "8 bit pixel art" means the look of 8-bit era game sprites: small grids,
// few colors, hard edges. The pieces here are hand-made sprites on 16x16 to
// 32x32 grids, most liked first.
const SIZES = ['16x16', '24x24', '32x32']
const {data: ideas} = await useAuthFetch<ResponseSharedPage>('/coloring/shared-pages/', {
  key: '8-bit-pixel-art-ideas',
  query: {status: 'public', width__lt: 33, height__lt: 33, is_ai: 'false', ordering: '-score,-id', page_size: 120},
  transform: (res: ResponseSharedPage) => res?.results ? {
    ...res,
    results: res.results.filter(a => +a.width >= 16 && +a.height >= 16).slice(0, 36),
  } : res,
})
const artAlt = useArtAlt()
const localHtml = useLocalHtml()
const artImage = useArtImage()

const faq = computed(() => [0, 1, 2].map(i => ({
  q: t(`p_8-bit-pixel-art.faq${i}q`),
  a: t(`p_8-bit-pixel-art.faq${i}a`),
})))

useCustomSeoMeta({
  title: () => t('p_8-bit-pixel-art.seoTitle'),
  description: () => t('p_8-bit-pixel-art.seoDescription'),
  keywords: '8 bit pixel art, 8 bit art, 8-bit pixel art, 8 bit sprites, retro pixel art, 8 bit art maker',
  canonical: 'https://simplepixelart.com/8-bit-pixel-art',
  ogType: 'article',
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        ...(ideas.value?.results?.length ? [{
          '@type': 'ImageGallery',
          name: t('p_8-bit-pixel-art.h1'),
          url: 'https://simplepixelart.com/8-bit-pixel-art',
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
            <h1 class="screen-title">{{ $t('p_8-bit-pixel-art.h1') }}</h1>
            <p class="screen-desc">{{ $t('p_8-bit-pixel-art.intro') }}</p>
          </div>
          <div class="screen-actions">
            <NuxtLinkLocale to="/editor?new=true" rel="nofollow" class="btn primary">
              <span class="icon icon-pen"/><span>{{ $t('p_8-bit-pixel-art.openBlank') }}</span>
            </NuxtLinkLocale>
          </div>
        </div>
      </div>

      <Widget v-if="ideas?.results?.length" :title="$t('p_8-bit-pixel-art.meta')">
        <ArtIdeaGallery :items="ideas.results"/>
      </Widget>
    </div>

    <template #doc>
      <h2>{{ $t('p_8-bit-pixel-art.bySizeH') }}</h2>
      <ul>
        <li v-for="s in SIZES" :key="s">
          <NuxtLinkLocale :to="`/arts/size-${s}`">{{ $t('p_easy-pixel-art.labelPixelArt', {label: s.replace('x', '×')}) }}</NuxtLinkLocale>
        </li>
      </ul>
      <p v-html="localHtml($t('p_8-bit-pixel-art.palette'))"/>

      <QnA :title="$t('common.questionsAmpAnswers')" :items="faq"/>
    </template>
  </ToolLayout>
</template>
