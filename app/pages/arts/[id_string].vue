<script setup lang="ts">
import {CBN_COLLECTIONS} from '~/helper/cbn-collections'
import {KEEP_THIN_SIZES, MIN_SIZE_ARTS, MIN_TAG_ARTS} from '~/helper/thin-tags'
const {t, locale, defaultLocale, getLocaleMessage} = useI18n()
const localHtml = useLocalHtml()
const artAlt = useArtAlt()
const artImage = useArtImage()
import type {APIResponse, SharedPage, TagSchema} from "~/types";

const route = useRoute()
const config = useRuntimeConfig()
const idString = computed(() => route.params.id_string?.toString() || '')
// A tag with its own color by number collection links straight to it.
const cbnLink = computed(() => {
  const c = CBN_COLLECTIONS.find(x => x.tags.includes(idString.value))
  return c ? `/color-by-number/${c.slug}` : '/color-by-number'
})

const isSizeSlug = computed(() => /^size-\d+x\d+$/i.test(idString.value))
// 3 or 6 hex digits only: that is all the art page links. Anything else
// (4/5/7/8 digits) was a crawler guessing and still cost a render.
const isColorSlug = computed(() => /^color-(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(idString.value))
const isNewSlug = computed(() => idString.value === 'new')
// Underscores too: older tags such as moonstone_pickaxe have them, and the
// sitemap lists them.
const isValidSlug = computed(() => /^[a-z0-9_]+(?:-[a-z0-9_]+)*$/.test(idString.value))
const sizeFromSlug = computed(() => {
  const m = idString.value.match(/^size-(\d+)x(\d+)$/i)
  return m ? `${m[1]}×${m[2]}` : null
})

// A size gallery opens an empty canvas of that size in the editor, for
// people who searched "16x16 pixel art generator" and want to start drawing.
const sizeCanvas = computed(() => {
  const m = idString.value.match(/^size-(\d+)x(\d+)$/i)
  if (!m || +m[1] > 128 || +m[2] > 128) return null
  return {to: `/editor?new=true&w=${+m[1]}&h=${+m[2]}`, label: `${+m[1]}×${+m[2]}`}
})

const page = computed(() => route.query.page ? Number.parseInt(route.query.page.toString()) : 1)

const hasFilterQuery = computed(() =>
    !!(route.query.width || route.query.height || route.query.is_iso || route.query.is_anim || route.query.license || route.query.made || route.query.sort || route.query.search),
)

const tagFetch = (isSizeSlug.value || isColorSlug.value || isNewSlug.value || !isValidSlug.value)
    ? null
    : useAuthFetch<TagSchema>(`/coloring/tags/${idString.value}/`, { key: `tag-${locale.value}-${idString.value}` })

// Colour pages are a crawl trap (see robots.txt) that crawlers hit anyway:
// they skip the related-tags request and render on the grid alone.
const relatedFetch = isColorSlug.value ? null : useAuthFetch<APIResponse<TagSchema>>('/coloring/tags/', {
  params: {page_size: 30, has_pages: 1},
  key: `tag-related-${locale.value}`,
})

// The grid's own request also gives the count and first sample this page
// needs, so it is the only shared-pages request: a separate stats call made
// every render hit the backend twice for the same slug.
const gridFetch = useArtListFetch({limit: 24}).fetch

// Facts for the tag's intro (count, common grids, palettes, co-tags, newest
// piece), read by the API from the tag's own public pieces. A failed or
// missing answer only drops the intro.
type TagStats = {
  count: number
  sizes: { width: number, height: number, count: number }[]
  related: { id_string: string, title: string, count: number }[]
  palettes: { id_string: string, name: string, count: number }[]
  median_colors: number | null
  newest: { id_string: string, name: string, created: string | null } | null
}
const tagStatsFetch = tagFetch
    ? useAuthFetch<TagStats>(`/coloring/tags/${idString.value}/stats/`, {key: `tag-stats-${locale.value}-${idString.value}`})
    : null

await Promise.all([tagFetch, relatedFetch, gridFetch, tagStatsFetch].filter(Boolean))
const tagStats = tagStatsFetch ? tagStatsFetch.data : ref<TagStats | null>(null)
const tag = tagFetch ? tagFetch.data : ref<TagSchema | null>(null)
const tagError = tagFetch ? tagFetch.error : ref<any>(null)
const {data: stats, error: statsError} = gridFetch
const relatedTags = relatedFetch ? relatedFetch.data : ref<APIResponse<TagSchema> | null>(null)

const tagTitle = computed(() => {
  if (tag.value?.title) return tag.value.title
  if (tag.value?.name) return tag.value.name
  if (sizeFromSlug.value) return sizeFromSlug.value
  return idString.value.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
})
// The last crumb is the tag's own (localised) title, not its slug: /ja/arts/marine
// read "Marine" beside an H1 of "海洋のドット絵".
useCrumbTitle(() => tag.value ? tagTitle.value : '')
// The tag row's `desc` is written in English only -- there is no
// desc_translations to go with title_translations -- so outside /arts/x it is
// dropped rather than stranding an English sentence in Japanese.
const localDesc = computed(() =>
    locale.value === defaultLocale ? (tag.value?.desc || '') : '',
)

const totalCount = computed(() => stats.value?.count || 0)
const firstSample = computed<SharedPage | undefined>(() => stats.value?.results?.[0])

const recentUpdated = computed(() => firstSample.value?.updated || tag.value?.updated || null)

const filteredRelated = computed(() =>
    (relatedTags.value?.results || [])
        .filter(t => t.id_string !== idString.value)
        .slice(0, 20),
)

const fallbackDesc = computed(() =>
    t('p_arts_id_string.browseXPixelArtCreations', {tag: tagTitle.value.toLowerCase()}),
)

const canonicalUrl = computed(() => {
  if (isNewSlug.value) return 'https://simplepixelart.com/arts'
  const base = `https://simplepixelart.com/arts/${idString.value}`
  if (hasFilterQuery.value) return base
  return page.value > 1 ? `${base}?page=${page.value}` : base
})

const tagLookupFailed = computed(() => {
  const s = tagError.value?.statusCode
  return !!tagError.value && s !== 404
})

const isUnknownTag = computed(() => {
  if (isSizeSlug.value || isColorSlug.value || isNewSlug.value) return false
  if (!isValidSlug.value) return true
  if (tagLookupFailed.value) return false
  return !tag.value
})

const robotsValue = computed(() => {
  if (isUnknownTag.value) return 'noindex, follow'
  // Colour slugs are a crawl trap (one per hex swatch, disallowed in robots.txt)
  // with ~no search traffic; keep them out of the index, still crawlable to arts.
  if (isColorSlug.value) return 'noindex, follow'
  if (isNewSlug.value) return 'noindex, follow'
  if (hasFilterQuery.value) return 'noindex, follow'
  if (page.value > 1) return 'noindex, follow'
  // Any empty listing, not just a colour or size slug. 96 of 630 tags have a
  // row but no public art left, and they were serving 200 with an empty grid --
  // which is what Search Console counts as a soft 404.
  // Only when the count is actually known: a failed request reads as zero, and
  // noindexing a good page over an API blip is the worse mistake.
  if (!statsError.value && stats.value && totalCount.value === 0) return 'noindex, follow'
  // A small tag (under MIN_TAG_ARTS) stays indexable: it is only left out of
  // the tag sitemap (onpage-minimum: no noindex for thin pages).
  if (isSizeSlug.value && !statsError.value && stats.value
      && totalCount.value < MIN_SIZE_ARTS && !KEEP_THIN_SIZES.has(idString.value)) return 'noindex, follow'
  return 'index, follow'
})

// An unknown slug's list request ignores the slug and counts every public
// art, which put "Browse 1087 ..." in the title of a 404.
const shownCount = computed(() => isUnknownTag.value ? 0 : totalCount.value)

if (isUnknownTag.value && import.meta.server) {
  setResponseStatus(useRequestEvent()!, 404)
}

const ogImage = computed(() => {
  if (firstSample.value?.id_string) {
    return `${config.public.api}/coloring/files/art-social/${firstSample.value.id_string}.png`
  }
  return 'https://simplepixelart.com/og-image.png'
})

// A few tags carry a whole search cluster ("pixel art animation", "pixel art
// character") that the generic "<Tag> Pixel Art — Free Sprites" misses. They
// get their own title, description and intro.
// Shown in a locale only when that locale has its own copy (ko/es/ru/pt
// for the top tags), never English text under /ko.
const ownMessages = computed(() => getLocaleMessage(locale.value) as any)
const pageCopy = computed(() => {
  if (page.value > 1 || hasFilterQuery.value) return null
  return ownMessages.value?.seo?.tagPage?.[idString.value]?.title ? `seo.tagPage.${idString.value}` : null
})

const seoTitle = computed(() => {
  if (pageCopy.value) return t(`${pageCopy.value}.title`)
  if (page.value > 1) return t('seo.tag.titlePage', {tag: tagTitle.value, page: page.value})
  // Only past one: "32x32 Pixel Art - 1 Sprites" reads as a bug, and the
  // plain title already says everything at that point.
  if (isSizeSlug.value && shownCount.value > 1) {
    return t('seo.tag.titleCount', {tag: tagTitle.value, count: shownCount.value})
  }
  // Character tags sit at position 3-5 on Bing with CTR under 0.6%; a
  // concrete count ("Mario Pixel Art — 41 Free Sprites") gives the result a
  // reason to be clicked. Plain title when it would not fit the ~49
  // characters left beside the site suffix.
  if (!isSizeSlug.value && shownCount.value >= MIN_TAG_ARTS) {
    const s = t('seo.tag.titleCountFree', {tag: tagTitle.value, count: shownCount.value})
    if (s.length <= 49) return s
  }
  return t('seo.tag.title', {tag: tagTitle.value})
})

const seoDesc = computed(() => {
  if (pageCopy.value) return t(`${pageCopy.value}.description`, {count: shownCount.value})
  // `desc` is already a meta description, written to 140-160 characters by
  // rewrite_tag_desc. Appending the template to it made 300+, which Google
  // cuts in half, so it stands alone where it exists.
  if (localDesc.value) return localDesc.value
  const n = shownCount.value
  const args = {tag: tagTitle.value.toLowerCase(), count: n}
  // A size page gets its own wording: the generic "8-bit and 16-bit sprites"
  // read oddly on a 10x10 grid, and searchers also type "10 by 10".
  if (isSizeSlug.value && n > 1) {
    const [w, h] = sizeFromSlug.value!.split('×')
    return t('seo.size.description', {size: sizeFromSlug.value, by: `${w} by ${h}`, count: n})
  }
  // Three forms rather than one template with a number in it: every locale
  // here agrees the noun with the count, so "1 creations" and its Spanish and
  // Russian equivalents are all wrong, and vue-i18n's default plural rule only
  // knows two forms (which Russian needs three of).
  return n > 1 ? t('seo.tag.description', args)
      : n === 1 ? t('seo.tag.descriptionOne', args)
          : t('seo.tag.descriptionEmpty', args)
})

// A written intro for every tag big enough for the sitemap, built only from
// the tag's own numbers, so no two tags read alike and nothing is made up.
// First page only, like the rest of the page copy.
const fmtNum = (n: number) => new Intl.NumberFormat(locale.value).format(n)
const intro = computed(() => {
  const st = tagStats.value
  if (!st || page.value > 1 || hasFilterQuery.value || st.count < MIN_TAG_ARTS) return null
  const list = (xs: string[]) => {
    try { return new Intl.ListFormat(locale.value, {style: 'long', type: 'conjunction'}).format(xs) } catch { return xs.join(', ') }
  }
  // A runner-up grid or a co-tag with a single piece is noise ("next come
  // 13×13 and 130×91" under 366 pieces at 24×24): only ones shared by two+.
  const [top, ...more] = st.sizes
  const rest = more.filter(r => r.count >= 2)
  const dateFmt = (iso: string | null) => {
    if (!iso) return ''
    try { return new Intl.DateTimeFormat(locale.value, {dateStyle: 'long'}).format(new Date(iso)) } catch { return '' }
  }
  return {
    count: st.count,
    top: top ? {size: `${top.width}×${top.height}`, n: top.count} : null,
    others: rest.length ? list(rest.map(r => `${r.width}×${r.height}`)) : '',
    colors: st.median_colors,
    palette: st.palettes[0] || null,
    related: st.related.filter(r => r.count >= 2).slice(0, 8),
    newest: st.newest ? {...st.newest, date: dateFmt(st.newest.created)} : null,
  }
})

// A longer write-up under the grid, for the slugs that have one in this
// locale (sizes and character tags people search for). First page only.
const aboutKey = computed(() => {
  if (page.value > 1 || hasFilterQuery.value) return null
  // te() here also answers true for a key only English has.
  return ownMessages.value?.seo?.about?.[idString.value]?.body ? `seo.about.${idString.value}` : null
})

const seoKeywords = computed(() =>
    t('seo.tag.keywords', {tag: tagTitle.value.toLowerCase()}),
)

// The whole first page, as shown: the list in the schema is the grid.
const items = computed(() => stats.value?.results || [])

const structuredData = computed(() => {
  const url = canonicalUrl.value
  const graph: any[] = [
    {
      '@type': 'CollectionPage',
      '@id': url,
      url,
      name: seoTitle.value,
      description: seoDesc.value,
      about: {
        '@type': 'Thing',
        name: tagTitle.value,
        ...(localDesc.value ? {description: localDesc.value} : {}),
      },
      isPartOf: {
        '@type': 'WebSite',
        name: 'SimplePixelArt.com',
        url: 'https://simplepixelart.com/',
      },
      ...(recentUpdated.value ? {dateModified: recentUpdated.value} : {}),
      ...(totalCount.value ? {numberOfItems: totalCount.value} : {}),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: items.value.length,
        itemListElement: items.value.map((it, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `https://simplepixelart.com/art/${it.id_string}`,
          name: artAlt(it.name, tagTitle.value, it),
          image: `${config.public.api}/coloring/files/art-social/${it.id_string}.png`,
        })),
      },
    },
  ]
  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  }
})


useCustomSeoMeta({
  title: seoTitle,
  description: seoDesc,
  keywords: seoKeywords,
  canonical: canonicalUrl,
  robots: robotsValue,
  ogImage: ogImage,
  ogType: 'website',
  modifiedTime: () => recentUpdated.value || undefined,
  script: [
    {type: 'application/ld+json', innerHTML: JSON.stringify(structuredData.value)},
  ],
})

</script>

<template>
  <div class="page">
    <item-list :limit="24" show-filter :title="$t('p_arts_id_string.xPixelArt', {x: tagTitle})" :desc="localDesc || fallbackDesc">
      <template v-if="pageCopy" #head>
        <h1 class="screen-title">{{ $t(`${pageCopy}.h1`) }}</h1>
        <p class="screen-desc" v-html="localHtml($t(`${pageCopy}.intro`))"/>
      </template>
      <template v-if="sizeCanvas || locale === defaultLocale" #actions>
        <NuxtLinkLocale v-if="sizeCanvas" :to="sizeCanvas.to" rel="nofollow" class="btn primary">
          <span class="icon icon-pen"/>
          <span>{{ $t('p_arts_id_string.drawOnXCanvas', {x: sizeCanvas.label}) }}</span>
        </NuxtLinkLocale>
        <NuxtLink v-if="locale === defaultLocale" :to="cbnLink" class="btn">Color pictures like this</NuxtLink>
      </template>
      <template v-if="filteredRelated.length" #filters-extra>
        <BrowseFilter :label="$t('common.tags')" icon="icon-flag" :value="String(filteredRelated.length)">
          <BrowseOpt v-for="t in filteredRelated" :key="t.id_string" :to="`/arts/${t.id_string}`">
            {{ t.title || t.name }}
          </BrowseOpt>
        </BrowseFilter>
      </template>
      <template v-if="aboutKey || intro" #after>
        <section v-if="intro" class="tag-about tag-intro">
          <h2 class="tag-intro-h">{{ $t('p_arts_id_string.introH', {tag: tagTitle}) }}</h2>
          <div class="tag-intro-body">
            <div class="tag-intro-main">
              <ul class="tag-intro-stats">
                <li>
                  <span class="tag-intro-num">{{ fmtNum(intro.count) }}</span>
                  <span class="tag-intro-label">{{ $t('p_arts_id_string.introStatPieces') }}</span>
                </li>
                <li v-if="intro.top">
                  <span class="tag-intro-num">{{ intro.top.size }}</span>
                  <span class="tag-intro-label">{{ $t('p_arts_id_string.introStatGrid') }}</span>
                </li>
                <li v-if="intro.colors">
                  <span class="tag-intro-num">{{ intro.colors }}</span>
                  <span class="tag-intro-label">{{ $t('p_arts_id_string.introStatColors') }}</span>
                </li>
              </ul>
              <!-- One sentence per span, each led by a real space: across the
                   v-if seams the template dropped it ("24×24.A typical"). -->
              <p class="tag-intro-text">
                <span>{{ $t('p_arts_id_string.introCount', {tag: tagTitle, count: intro.count}, intro.count) }}</span>
                <span v-if="intro.top">{{ ' ' + $t('p_arts_id_string.introTopSize', {size: intro.top.size, n: intro.top.n}, intro.top.n) }}</span>
                <span v-if="intro.top && intro.others">{{ ' ' + $t('p_arts_id_string.introOtherSizes', {sizes: intro.others}) }}</span>
                <span v-if="intro.colors">{{ ' ' + $t('p_arts_id_string.introColors', {n: intro.colors}, intro.colors) }}</span>
                <template v-if="intro.palette">{{ ' ' }}</template><i18n-t v-if="intro.palette" keypath="p_arts_id_string.introPalette" tag="span" :plural="intro.palette.count">
                  <template #palette><NuxtLinkLocale :to="`/palettes/${intro.palette.id_string}`">{{ intro.palette.name }}</NuxtLinkLocale></template>
                  <template #n>{{ intro.palette.count }}</template>
                </i18n-t>
              </p>
              <template v-if="intro.related.length">
                <p class="tag-intro-sub">{{ $t('p_arts_id_string.introRelated', {tag: tagTitle}) }}</p>
                <ul class="tag-intro-chips">
                  <li v-for="r in intro.related" :key="r.id_string">
                    <NuxtLinkLocale :to="`/arts/${r.id_string}`" class="tag-intro-chip">
                      {{ r.title }}<span class="tag-intro-chip-n">{{ fmtNum(r.count) }}</span>
                    </NuxtLinkLocale>
                  </li>
                </ul>
              </template>
            </div>
            <NuxtLinkLocale v-if="intro.newest" :to="`/art/${intro.newest.id_string}`" class="tag-intro-newest">
              <span class="tag-intro-thumb">
                <img
                    :src="artImage(intro.newest.id_string)"
                    :alt="artAlt(intro.newest.name, tagTitle)"
                    width="120"
                    height="120"
                    loading="lazy"
                    decoding="async"
                >
              </span>
              <i18n-t keypath="p_arts_id_string.introNewest" tag="span" class="tag-intro-newest-text">
                <template #art><strong>{{ intro.newest.name || intro.newest.id_string }}</strong></template>
                <template #date>{{ intro.newest.date }}</template>
              </i18n-t>
            </NuxtLinkLocale>
          </div>
        </section>
        <section v-if="aboutKey" class="tag-about prose">
          <h2>{{ $t(`${aboutKey}.h2`) }}</h2>
          <div v-html="localHtml($t(`${aboutKey}.body`))"/>
        </section>
      </template>
    </item-list>
  </div>
</template>

<style scoped>
.tag-about {
  margin-top: var(--space-6);
  padding-top: var(--space-5);
  border-top: 1px solid var(--border);
}

.tag-about :deep(p + p) {
  margin-top: var(--space-3);
}

/* The tag's own numbers: a row of stat tiles, the same facts as sentences
   (what search engines and screen readers read), co-tags as chips and the
   newest piece as a small card beside them. */
.tag-intro-h {
  margin: 0 0 var(--space-3);
  font-size: var(--text-base);
}

.tag-intro-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 11rem;
  gap: var(--space-5);
  align-items: start;
}

.tag-intro-stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0 0 var(--space-3);
  padding: 0;
  list-style: none;
}

.tag-intro-stats li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 6.5rem;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
}

.tag-intro-num {
  font-family: var(--font-display);
  font-size: var(--text-lg);
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.tag-intro-label {
  font-size: var(--text-2xs);
  color: var(--muted);
}

.tag-intro-text {
  max-width: 40rem;
  margin: 0;
  line-height: 1.6;
  color: var(--muted-foreground, var(--foreground));
}

.tag-intro-sub {
  margin: var(--space-4) 0 var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
}

.tag-intro-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.tag-intro-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px var(--space-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--foreground);
  font-size: var(--text-xs);
  transition: border-color var(--transition), color var(--transition);
}

.tag-intro-chip-n {
  font-size: var(--text-2xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.tag-intro-newest {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  color: inherit;
}

.tag-intro-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  padding: 16%;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2, var(--background));
  transition: border-color var(--transition);
}

.tag-intro-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.tag-intro-newest-text {
  font-size: var(--text-xs);
  color: var(--muted);
  line-height: 1.4;
}

.tag-intro-newest-text strong {
  color: var(--foreground);
  font-weight: 600;
}

@media (hover: hover) and (pointer: fine) {
  .tag-intro-chip:hover {
    border-color: var(--foreground);
  }
  .tag-intro-newest:hover .tag-intro-thumb {
    border-color: var(--foreground);
  }
  .tag-intro-newest:hover strong {
    color: var(--primary);
  }
}

@media (max-width: 640px) {
  .tag-intro-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .tag-intro-newest {
    flex-direction: row;
    align-items: center;
  }
  .tag-intro-thumb {
    width: 4.5rem;
    flex-shrink: 0;
    padding: var(--space-2); /* % padding reads the row's width here */
  }
}
</style>
