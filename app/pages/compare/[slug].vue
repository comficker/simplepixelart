<script setup lang="ts">
import {COMPARE_CHECKED, COMPARE_ROWS, COMPETITORS, SPA_WIN_COUNT, competitor} from '~/helper/compare'

// The copy is in the locale files (compare_data), so every locale has its
// own page, canonical and hreflang.
const {t} = useI18n()
const route = useRoute()
const c = competitor(String(route.params.slug))
if (!c) throw createError({statusCode: 404, statusMessage: 'Not found', fatal: true})
const others = COMPETITORS.filter(x => x.slug !== c.slug)
// The last crumb names the tool ("MakePixel"), not its slug ("Makepixel").
useCrumbTitle(() => c.name)
const url = `https://simplepixelart.com/compare/${c.slug}`
const isNone = (v: string) => v.trim().startsWith('—')

const k = (path: string) => t(`compare_data.items.${c.slug}.${path}`)
const summary = computed(() => k('summary'))
const otherValue = (row: string) => k(`values.${row}`)
const spaValue = (row: string) => t(`compare_data.spa.values.${row}`)
const spaWins = computed(() => Array.from({length: SPA_WIN_COUNT}, (_, i) => t(`compare_data.spa.wins.${i}`)))
const otherWins = computed(() => Array.from({length: c.otherWins}, (_, i) => k(`otherWins.${i}`)))
const faq = computed(() => Array.from({length: c.faq}, (_, i) => ({q: k(`faq.${i}.q`), a: k(`faq.${i}.a`)})))

useCustomSeoMeta({
  title: () => k('title'),
  description: () => k('description'),
  keywords: c.keywords,
  canonical: url,
  script: [{
    type: 'application/ld+json',
    innerHTML: () => JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': url,
          url,
          name: `SimplePixelArt vs ${c.name}`,
          description: k('description'),
          dateModified: COMPARE_CHECKED,
          isPartOf: {'@type': 'WebSite', name: 'SimplePixelArt.com', url: 'https://simplepixelart.com/'},
        },
        {
          '@type': 'FAQPage',
          mainEntity: faq.value.map(f => ({'@type': 'Question', name: f.q, acceptedAnswer: {'@type': 'Answer', text: f.a}})),
        },
      ],
    }),
  }],
})
</script>

<template>
  <ToolLayout>
    <div class="screen">
      <div class="screen-head compare-head">
        <div class="screen-head-text">
          <h1 class="screen-title">SimplePixelArt <span class="compare-vs">vs</span> {{ c.name }}</h1>
          <p class="screen-desc compare-summary">{{ summary }}</p>
        </div>
        <div class="compare-cta">
          <NuxtLinkLocale to="/editor" class="btn primary"><span class="icon icon-pen"/><span>{{ $t('p_compare.openEditor') }}</span></NuxtLinkLocale>
          <NuxtLinkLocale to="/arts" class="btn"><span class="icon icon-explore"/><span>{{ $t('p_compare.browseGallery') }}</span></NuxtLinkLocale>
        </div>
      </div>

      <Widget :title="$t('p_compare.featureTable')">
        <div class="compare-table-wrap">
          <table class="compare-table">
            <thead>
              <tr>
                <th scope="col"/>
                <th scope="col" class="is-spa">SimplePixelArt</th>
                <th scope="col">{{ c.name }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in COMPARE_ROWS" :key="row">
                <th scope="row">{{ $t(`p_compare.row_${row}`) }}</th>
                <td class="is-spa" data-label="SimplePixelArt">{{ spaValue(row) }}</td>
                <td :class="{'is-none': isNone(otherValue(row))}" :data-label="c.name">{{ otherValue(row) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="compare-sources">
          {{ $t('p_compare.sourcesNote', {name: c.name, date: COMPARE_CHECKED}) }}
          <template v-for="(s, i) in c.sources" :key="s"><a :href="s" rel="nofollow noopener" target="_blank">{{ s.replace(/^https?:\/\//, '') }}</a><span v-if="i < c.sources.length - 1">, </span></template>
        </p>
      </Widget>

      <div class="screen-row">
        <Widget :title="$t('p_compare.spaWins')">
          <ul class="compare-points">
            <li v-for="w in spaWins" :key="w"><span class="icon icon-check is-spa" aria-hidden="true"/><span>{{ w }}</span></li>
          </ul>
        </Widget>
        <Widget :title="$t('p_compare.otherWins', {name: c.name})">
          <ul class="compare-points">
            <li v-for="w in otherWins" :key="w"><span class="icon icon-plus" aria-hidden="true"/><span>{{ w }}</span></li>
          </ul>
        </Widget>
      </div>

      <Widget :title="$t('p_compare.otherComparisons')">
        <div class="compare-others">
          <NuxtLinkLocale v-for="o in others" :key="o.slug" :to="`/compare/${o.slug}`" class="compare-chip">
            vs {{ o.name }}<span class="icon icon-angle-right" aria-hidden="true"/>
          </NuxtLinkLocale>
        </div>
      </Widget>
    </div>

    <template #status>
      <PartialFooterBar/>
    </template>

    <template #doc>
      <h2>SimplePixelArt vs {{ c.name }}</h2>
      <p>{{ summary }}</p>
      <QnA :items="faq"/>
    </template>
  </ToolLayout>
</template>

<style scoped>
.compare-head {
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
  padding-top: var(--space-5);
  padding-bottom: var(--space-4);
}

.compare-vs {
  color: var(--muted);
  font-weight: 600;
}

.compare-summary {
  max-width: 46rem;
  margin-top: var(--space-2);
}

.compare-cta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.compare-table-wrap {
  overflow-x: auto;
}

.compare-table {
  width: 100%;
  min-width: 34rem;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.compare-table th,
.compare-table td {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border);
  text-align: left;
  vertical-align: top;
}

.compare-table thead th {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--muted);
}

.compare-table tbody th {
  width: 11rem;
  font-weight: 600;
  white-space: nowrap;
}

.compare-table tbody tr:last-child > * {
  border-bottom: 0;
}

/* Our column carries a light tint so the eye can run down it. */
.compare-table .is-spa {
  background: color-mix(in oklab, var(--primary) 6%, transparent);
}

.compare-table thead .is-spa {
  color: var(--primary);
}

.compare-table .is-none {
  color: var(--muted);
}

/* Phones: each row becomes a small card, the two answers under the
   feature, each labelled with its tool, instead of a table to scroll. */
@media (max-width: 640px) {
  .compare-table {
    min-width: 0;
  }
  .compare-table thead {
    display: none;
  }
  .compare-table tbody tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    border-bottom: 1px solid var(--border);
  }
  .compare-table tbody tr:last-child {
    border-bottom: 0;
  }
  .compare-table tbody th {
    grid-column: 1 / -1;
    width: auto;
    padding-bottom: 0;
    border: 0;
  }
  .compare-table tbody td {
    border: 0;
    font-size: var(--text-xs);
  }
  .compare-table tbody td::before {
    content: attr(data-label);
    display: block;
    margin-bottom: 2px;
    font-size: var(--text-2xs);
    font-weight: 700;
    color: var(--muted);
  }
  .compare-table tbody td.is-spa::before {
    color: var(--primary);
  }
}

.compare-sources {
  margin: var(--space-3) 0 0;
  font-size: var(--text-xs);
  color: var(--muted);
}

.compare-points {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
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
  color: var(--muted);
}

.compare-points .icon.is-spa {
  color: var(--primary);
}

.compare-others {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.compare-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--foreground);
  font-size: var(--text-xs);
  transition: border-color var(--transition), color var(--transition);
}

@media (hover: hover) and (pointer: fine) {
  .compare-chip:hover {
    border-color: var(--foreground);
    color: var(--primary);
  }
}
</style>
