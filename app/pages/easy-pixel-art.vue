<script setup lang="ts">
import type {ResponseSharedPage} from '~/types'
const {t} = useI18n()
const localHtml = useLocalHtml()
const EASY_SIZES = computed(() => [
  {slug: '8x8', label: '8×8', note: t('p_easy-pixel-art.sizeNote0')},
  {slug: '10x10', label: '10×10', note: t('p_easy-pixel-art.sizeNote1')},
  {slug: '12x12', label: '12×12', note: t('p_easy-pixel-art.sizeNote2')},
  {slug: '13x13', label: '13×13', note: t('p_easy-pixel-art.sizeNote3')},
  {slug: '15x15', label: '15×15', note: t('p_easy-pixel-art.sizeNote4')},
  {slug: '16x16', label: '16×16', note: t('p_easy-pixel-art.sizeNote5')},
])

const steps = computed(() => [
  {
    h: t('p_easy-pixel-art.step0h'),
    p: t('p_easy-pixel-art.step0p'),
  },
  {
    h: t('p_easy-pixel-art.step1h'),
    p: t('p_easy-pixel-art.step1p'),
  },
  {
    h: t('p_easy-pixel-art.step2h'),
    p: t('p_easy-pixel-art.step2p'),
  },
  {
    h: t('p_easy-pixel-art.step3h'),
    p: t('p_easy-pixel-art.step3p'),
  },
])

const faq = computed(() => [0, 1, 2, 3, 4, 5].map(i => ({
  q: t(`p_easy-pixel-art.faq${i}q`),
  a: t(`p_easy-pixel-art.faq${i}a`),
})))

// Searchers for "easy pixel art" want pieces to copy, not a tool: this
// gallery is the page. Hand-pixelled, most liked first, on grids from 8x8 to
// 16x16 -- the API caps the size from above only, so it is over-fetched and
// the tiny 4x4 and 5x7 doodles are dropped here.
const EASY_MIN = 8
const EASY_SHOWN = 48
const {data: ideas} = await useAuthFetch<ResponseSharedPage>('/coloring/shared-pages/', {
  key: 'easy-pixel-art-ideas',
  query: {status: 'public', width__lt: 17, height__lt: 17, is_ai: 'false', ordering: '-score,-id', page_size: 96},
  transform: (res: ResponseSharedPage) => res?.results ? {
    ...res,
    results: res.results.filter(a => +a.width >= EASY_MIN && +a.height >= EASY_MIN).slice(0, EASY_SHOWN),
  } : res,
})
const artAlt = useArtAlt()
const artImage = useArtImage()

useCustomSeoMeta({
  title: () => t('p_easy-pixel-art.seoTitle'),
  description: () => t('p_easy-pixel-art.seoDescription'),
  keywords: 'easy pixel art, pixel art easy, simple pixel art, pixel art for beginners, easy pixel art ideas, small pixel art, 8x8 pixel art, easy pixel art grid, beginner pixel art',
  canonical: 'https://simplepixelart.com/easy-pixel-art',
  ogType: 'article',
  script: [
    {
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        // The pieces on the page, for image search: each an ImageObject
        // with its own page and creator.
        ...(ideas.value?.results?.length ? [{
          '@type': 'ImageGallery',
          name: t('p_easy-pixel-art.easyPixelArt'),
          url: 'https://simplepixelart.com/easy-pixel-art',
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
          '@type': 'HowTo',
          name: 'How to make easy pixel art',
          description: 'Draw readable pixel art on a small grid with a limited palette.',
          totalTime: 'PT10M',
          tool: [{'@type': 'HowToTool', name: 'SimplePixelArt editor (free, browser-based)'}],
          step: steps.value.map((s, i) => ({
            '@type': 'HowToStep',
            position: i + 1,
            name: s.h,
            text: s.p,
          })),
        },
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
    },
  ],
})
</script>

<template>
  <ToolLayout>
    <div class="screen">
      <div class="screen-head">
        <div class="screen-head-main">
          <div class="screen-head-text">
            <h1 class="screen-title">{{ $t('p_easy-pixel-art.easyPixelArt') }}</h1>
            <p class="screen-desc">{{ $t('p_easy-pixel-art.ideasP') }}</p>
          </div>
          <div class="screen-actions">
            <NuxtLinkLocale to="/editor?new=true" rel="nofollow" class="btn primary">
              <span class="icon icon-pen"/><span>{{ $t('p_easy-pixel-art.openTheEditor') }}</span>
            </NuxtLinkLocale>
          </div>
        </div>
      </div>

      <Widget v-if="ideas?.results?.length" :title="$t('p_easy-pixel-art.ideasH')">
        <ArtIdeaGallery :items="ideas.results"/>
      </Widget>
    </div>

    <template #doc>
      <p v-html="localHtml($t('p_easy-pixel-art.pixelArtGetsEasyTheMoment'))"/>

      <h2>{{ $t('p_easy-pixel-art.theEasiestCanvasSizes') }}</h2>
      <p v-html="localHtml($t('p_easy-pixel-art.eachOfTheseHasRealPieces'))"/>
      <ul>
        <li v-for="s in EASY_SIZES" :key="s.slug">
          <NuxtLinkLocale :to="`/arts/size-${s.slug}`"><strong>{{ $t('p_easy-pixel-art.labelPixelArt', {label: s.label}) }}</strong></NuxtLinkLocale>
          — {{ s.note }}
        </li>
      </ul>
      <p>
        {{ $t('p_easy-pixel-art.biggerGridsOnceTheseFeelSmall') }}
        <NuxtLinkLocale to="/arts/size-20x20">20×20</NuxtLinkLocale> ·
        <NuxtLinkLocale to="/arts/size-24x24">24×24</NuxtLinkLocale> ·
        <NuxtLinkLocale to="/arts/size-32x32">32×32</NuxtLinkLocale>.
      </p>

      <h2>{{ $t('p_easy-pixel-art.fourStepsThatDoMostOf') }}</h2>
      <ol>
        <li v-for="s in steps" :key="s.h">
          <strong>{{ s.h }}</strong> — {{ s.p }}
        </li>
      </ol>

      <h2>{{ $t('p_easy-pixel-art.whereToGoNext') }}</h2>
      <ul>
        <li><NuxtLinkLocale to="/editor"><strong>{{ $t('p_easy-pixel-art.pixelArtEditor') }}</strong></NuxtLinkLocale> {{ $t('p_easy-pixel-art.brushesFillLayersMirrorModeAnd') }}</li>
        <li><NuxtLinkLocale to="/palettes"><strong>{{ $t('p_easy-pixel-art.colorPalettes') }}</strong></NuxtLinkLocale> {{ $t('p_easy-pixel-art.readyMade38ColorSets') }}</li>
        <li><NuxtLinkLocale to="/converter"><strong>{{ $t('common.photoToPixelArt') }}</strong></NuxtLinkLocale> {{ $t('p_easy-pixel-art.convertAnImageThenCleanIt') }}</li>
        <li><NuxtLinkLocale to="/arts"><strong>{{ $t('p_easy-pixel-art.browseTheGallery') }}</strong></NuxtLinkLocale> {{ $t('p_easy-pixel-art.everyPieceOpensInTheEditor') }}</li>
        <li><NuxtLinkLocale to="/pixel-art-grid"><strong>{{ $t('p_pixel-art-grid.h1') }}</strong></NuxtLinkLocale> — {{ $t('p_pixel-art-grid.meta') }}</li>
        <li v-html="localHtml($t('p_easy-pixel-art.graphPaper'))"/>
      </ul>

      <QnA :title="$t('common.questionsAmpAnswers')" :items="faq"/>
    </template>
  </ToolLayout>
</template>
