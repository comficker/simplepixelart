<script setup lang="ts">
import type {SharedPage} from '~/types'
import {gridsOf, gridSpec, topicFaq, topicSteps} from '~/helper/topic-guide'

// The written half of a topic or size gallery, under the grid: each featured
// piece under its own H3 with its numbers and one-tap actions, a sizes table
// measured from the pieces, a how-to and an FAQ. The page builds the HowTo
// and FAQPage schema from the same messages (see topicSteps/topicFaq).
const props = defineProps<{
  items: SharedPage[]
  tag: string
  /** "16×16" on a size page; null on a topic page. */
  size: string | null
  related: { id_string: string, title: string }[]
  cbnLink: string
  /** The page's longer write-up, shown as one more widget. */
  about?: { h2: string, body: string } | null
}>()

const {t, locale} = useI18n()
const config = useRuntimeConfig()
const artImage = useArtImage()
const artAlt = useArtAlt()
const localHtml = useLocalHtml()
const openInEditor = useOpenInEditor()
const fmt = (n: number) => new Intl.NumberFormat(locale.value).format(n)

const featured = computed(() => props.items.slice(0, 12))
const grids = computed(() => {
  if (props.size) {
    const [w, h] = props.size.split('×').map(Number)
    return [gridSpec(w!, h!)]
  }
  return gridsOf(props.items).slice(0, 4)
})
const label = computed(() => props.size || props.tag)
const steps = computed(() => topicSteps(t, label.value))
const faq = computed(() => topicFaq(t, label.value, grids.value[0] ? `${grids.value[0].width}×${grids.value[0].height}` : '32×32'))
const pdf = (it: SharedPage) => `${config.public.api}/coloring/files/art-preview/${it.id_string}.pdf`
</script>

<template>
  <div class="topic screen">
    <Widget id="featured" :title="size ? $t('seo.topic.featuredSize', {size}) : $t('seo.topic.featured', {tag})">
      <ol class="rank-list">
        <li v-for="(it, i) in featured" :key="it.id_string" class="rank-row">
          <span class="rank-n">{{ i + 1 }}</span>
          <NuxtLinkLocale :to="`/art/${it.id_string}`" class="rank-avatar is-art" tabindex="-1">
            <img
                :src="artImage(it, 'art-original')"
                :alt="artAlt(it.name, tag, it)"
                width="24"
                height="24"
                loading="lazy"
                decoding="async"
            >
          </NuxtLinkLocale>
          <h3 class="rank-name"><NuxtLinkLocale :to="`/art/${it.id_string}`" class="adm-link">{{ it.name || it.id_string }}</NuxtLinkLocale></h3>
          <span class="rank-count">{{ $t('seo.topic.spec', {size: `${it.width}×${it.height}`, cells: fmt(it.width * it.height)}) }}</span>
          <span class="adm-row-actions">
            <button
                type="button"
                class="widget-ctl-btn"
                :title="$t('seo.topic.edit')"
                :aria-label="`${$t('seo.topic.edit')}: ${it.name || it.id_string}`"
                @click="openInEditor(it.id_string, $event)"
                @mousedown.middle.prevent
                @auxclick.middle="openInEditor(it.id_string, $event)"
            >
              <span class="icon icon-pen"/>
            </button>
            <a :href="pdf(it)" rel="nofollow" target="_blank" class="widget-ctl-btn" :title="$t('seo.topic.pdf')" :aria-label="$t('seo.topic.pdf')">
              <span class="icon icon-download"/>
            </a>
          </span>
        </li>
      </ol>
    </Widget>

    <Widget id="sizes" :title="$t('seo.topic.sizesH2', {tag: label})">
      <div class="adm-table-wrap">
        <table class="adm-table">
          <thead>
          <tr>
            <th>{{ $t('seo.topic.colGrid') }}</th>
            <th class="is-num">{{ $t('seo.topic.colCells') }}</th>
            <th class="is-num">{{ $t('seo.topic.colBeads') }}</th>
            <th class="is-num">{{ $t('seo.topic.colBoards') }}</th>
            <th class="is-num">{{ $t('seo.topic.colMini') }}</th>
            <th class="is-num">{{ $t('seo.topic.colAida14') }}</th>
          </tr>
          </thead>
          <tbody>
          <tr v-for="g in grids" :key="`${g.width}x${g.height}`">
            <td class="adm-link">{{ g.width }}×{{ g.height }}</td>
            <td class="is-num">{{ fmt(g.cells) }}</td>
            <td class="is-num">{{ fmt(g.beadCm[0]) }} × {{ fmt(g.beadCm[1]) }} cm</td>
            <td class="is-num">{{ g.boards }}</td>
            <td class="is-num">{{ fmt(g.miniCm[0]) }} × {{ fmt(g.miniCm[1]) }} cm</td>
            <td class="is-num">{{ fmt(g.aida14[0]) }} × {{ fmt(g.aida14[1]) }} in</td>
          </tr>
          </tbody>
        </table>
      </div>
      <p class="adm-sub">{{ $t('seo.topic.sizesNote') }}</p>
    </Widget>

    <div class="screen-row">
      <Widget id="how-to" :title="$t('seo.topic.howH2', {tag: label})">
        <div class="prose">
          <ol>
            <li v-for="(s, i) in steps" :key="i"><strong>{{ s.name }}.</strong> <span v-html="localHtml(s.text)"/></li>
          </ol>
        </div>
      </Widget>

      <Widget id="faq" :title="$t('seo.topic.faqH2', {tag: label})">
        <div class="prose">
          <template v-for="(f, i) in faq" :key="i">
            <h3>{{ f.q }}</h3>
            <p v-html="localHtml(f.a)"/>
          </template>
        </div>
      </Widget>
    </div>

    <Widget v-if="about" id="about" :title="about.h2 || undefined">
      <div class="prose" v-html="localHtml(about.body)"/>
    </Widget>

    <Widget :title="$t('seo.topic.moreH2', {tag: label})" label>
      <nav class="onb-chips" :aria-label="$t('seo.topic.moreH2', {tag: label})">
        <template v-if="size">
          <NuxtLinkLocale v-for="r in related" :key="r.id_string" :to="`/arts/${r.id_string}`" class="onb-chip">{{ r.title }}</NuxtLinkLocale>
        </template>
        <NuxtLinkLocale :to="cbnLink" class="onb-chip">{{ $t('seo.topic.moreCbn') }}</NuxtLinkLocale>
        <NuxtLinkLocale to="/arts/sizes" class="onb-chip">{{ $t('seo.topic.moreSizes') }}</NuxtLinkLocale>
        <NuxtLinkLocale to="/editor" class="onb-chip">{{ $t('common.makerLink') }}</NuxtLinkLocale>
      </nav>
    </Widget>
  </div>
</template>

<style scoped>
/* The one thing the chrome has no class for: bleed out of .browse-content's
   padding so the widgets sit flush with the column, as on the home page. */
.topic {
  margin: var(--space-6) calc(-1 * var(--space-4)) calc(-1 * var(--space-4));
  border-top: 1px solid var(--border);
}
</style>
