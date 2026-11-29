<script setup lang="ts">
import {COMPETITORS, SPA_WIN_COUNT} from '~/helper/compare'

const {t} = useI18n()
const spaWins = computed(() => Array.from({length: SPA_WIN_COUNT}, (_, i) => t(`compare_data.spa.wins.${i}`)))
const blurb = (slug: string) => t(`compare_data.items.${slug}.blurb`)

useCustomSeoMeta({
  title: () => t('compare_data.hub.title'),
  description: () => t('compare_data.hub.description'),
  keywords: 'best pixel art editor, pixel art software comparison, aseprite alternative, piskel alternative, pixilart alternative, makepixel alternative, free pixel art editor',
  canonical: 'https://simplepixelart.com/compare',
  script: [{
    type: 'application/ld+json',
    innerHTML: () => JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: t('p_compare.hubTitle'),
      url: 'https://simplepixelart.com/compare',
      hasPart: COMPETITORS.map(c => ({'@type': 'WebPage', name: `SimplePixelArt vs ${c.name}`, url: `https://simplepixelart.com/compare/${c.slug}`})),
    }),
  }],
})
</script>

<template>
  <ToolLayout>
    <div class="screen">
      <div class="screen-head compare-head">
        <div class="screen-head-text">
          <h1 class="screen-title">{{ $t('p_compare.hubTitle') }}</h1>
          <p class="screen-desc">{{ $t('p_compare.hubIntro') }}</p>
        </div>
      </div>

      <Widget :title="$t('p_compare.pickTool')">
        <div class="compare-grid">
          <NuxtLinkLocale v-for="c in COMPETITORS" :key="c.slug" :to="`/compare/${c.slug}`" class="compare-card">
            <span class="compare-card-vs">SimplePixelArt vs</span>
            <strong class="compare-card-name">{{ c.name }}</strong>
            <span class="compare-card-blurb">{{ blurb(c.slug) }}</span>
            <span class="compare-card-go">{{ $t('p_compare.seeComparison') }}<span class="icon icon-angle-right" aria-hidden="true"/></span>
          </NuxtLinkLocale>
        </div>
      </Widget>

      <Widget :title="$t('p_compare.spaWins')">
        <ul class="compare-points">
          <li v-for="w in spaWins" :key="w"><span class="icon icon-check" aria-hidden="true"/><span>{{ w }}</span></li>
        </ul>
        <div class="compare-cta">
          <NuxtLinkLocale to="/editor" class="btn primary"><span class="icon icon-pen"/><span>{{ $t('p_compare.openEditor') }}</span></NuxtLinkLocale>
          <NuxtLinkLocale to="/arts" class="btn"><span class="icon icon-explore"/><span>{{ $t('p_compare.browseGallery') }}</span></NuxtLinkLocale>
        </div>
      </Widget>
    </div>

    <template #status>
      <PartialFooterBar/>
    </template>

    <template #doc>
      <h2>{{ $t('p_compare.hubTitle') }}</h2>
      <p>{{ $t('p_compare.hubIntro') }}</p>
    </template>
  </ToolLayout>
</template>

<style scoped>
.compare-head {
  padding-top: var(--space-5);
  padding-bottom: var(--space-4);
}

.compare-head .screen-desc {
  max-width: 46rem;
  margin-top: var(--space-2);
}

.compare-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
  gap: var(--space-3);
}

.compare-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: inherit;
  transition: border-color var(--transition), transform var(--transition);
}

.compare-card-vs {
  font-size: var(--text-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--muted);
}

.compare-card-name {
  font-family: var(--font-display);
  font-size: var(--text-lg);
}

.compare-card-blurb {
  flex: 1;
  font-size: var(--text-sm);
  line-height: 1.45;
  color: var(--muted);
}

.compare-card-go {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-top: var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--primary);
}

.compare-points {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0 0 var(--space-4);
  padding: 0;
  list-style: none;
}

.compare-points li {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  line-height: 1.5;
}

.compare-points .icon {
  flex-shrink: 0;
  margin-top: 3px;
  color: var(--primary);
}

.compare-cta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

@media (hover: hover) and (pointer: fine) {
  .compare-card:hover {
    border-color: var(--foreground);
    transform: translateY(-1px);
  }
}
</style>
