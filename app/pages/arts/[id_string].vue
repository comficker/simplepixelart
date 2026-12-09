<script setup lang="ts">
import {CBN_COLLECTIONS} from '~/helper/cbn-collections'
import {MIN_TAG_ARTS} from '~/helper/thin-tags'
import {TOPIC_TAGS, gridsOf, stripTags, topicFaq, topicSteps} from '~/helper/topic-guide'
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

// The way from browsing to drawing: a size gallery opens an empty canvas of
// that size, for people who searched "16x16 pixel art" and want to make one;
// a tag gallery opens a new canvas. Organic visitors to tag and size pages
// almost never started a canvas (Dec 2026: 30 of 2.3k) while the home page,
// which offers one, got 244 of 2.3k.
const drawCta = computed(() => {
  const m = idString.value.match(/^size-(\d+)x(\d+)$/i)
  if (m) return +m[1] > 128 || +m[2] > 128 ? null
      : {to: `/editor?new=true&w=${+m[1]}&h=${+m[2]}`, label: `${+m[1]}×${+m[2]}`}
  return tag.value && totalCount.value > 0 ? {to: '/editor?new=true', label: tagTitle.value} : null
})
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
  // A small tag or size (under MIN_TAG_ARTS / MIN_SIZE_ARTS) stays
  // indexable: it is only left out of the sitemap (onpage-minimum: no
  // noindex for thin pages).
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
  return 'https://simplepixelart.com/og-image-v2.png'
})

// A few tags carry a whole search cluster ("pixel art animation", "pixel art
// character") that the generic "<Tag> Pixel Art — Free Sprites" misses. They
// get their own title, description and intro, written per locale onto the
// tag in the API (Taxonomy.meta.seo, set with `manage.py set_tag_seo`), so
// a copy edit needs no web build and each page carries only its own. The
// API sends only this locale's copy, never English text under /ko.
const ownMessages = computed(() => getLocaleMessage(locale.value) as any)
const pageCopy = computed(() => {
  if (page.value > 1 || hasFilterQuery.value) return null
  return tag.value?.seo?.title ? tag.value.seo : null
})

const fmtNum = (n: number) => new Intl.NumberFormat(locale.value).format(n)
const seoTitle = computed(() => {
  if (pageCopy.value) return pageCopy.value.title
  if (page.value > 1) return t('seo.tag.titlePage', {tag: tagTitle.value, page: page.value})
  // "16x16 Pixel Art: 1,909 Free Templates": the grid as people type it
  // (x, not ×), keyword first, a count only when it is a big one -- "14
  // Sprites" on size-10x10 had 0.8% CTR at position 6.
  if (isSizeSlug.value && !hasFilterQuery.value && ownMessages.value?.seo?.size?.title && shownCount.value > 1) {
    const size = sizeFromSlug.value!.replace('×', 'x')
    return shownCount.value >= 24
        ? t('seo.size.title', {size, count: fmtNum(shownCount.value)})
        : t('seo.size.titleFew', {size})
  }
  // Only past one: "32x32 Pixel Art - 1 Sprites" reads as a bug, and the
  // plain title already says everything at that point.
  if (isSizeSlug.value && shownCount.value > 1) {
    return t('seo.tag.titleCount', {tag: tagTitle.value, count: shownCount.value})
  }
  // Character tags sit at position 3-5 on Bing with CTR under 0.6%; a
  // concrete count ("Mario Pixel Art — 41 Free Sprites") gives the result a
  // reason to be clicked. Plain title when it would not fit the ~49
  // characters left beside the site suffix. Only a big count: "4 Free
  // Sprites" (luffy, 0.9% CTR at position 7) tells the searcher the page
  // is thin.
  if (!isSizeSlug.value && shownCount.value >= 24) {
    const s = t('seo.tag.titleCountFree', {tag: tagTitle.value, count: shownCount.value})
    if (s.length <= 49) return s
  }
  return t('seo.tag.title', {tag: tagTitle.value})
})

const seoDesc = computed(() => {
  if (pageCopy.value?.description) return pageCopy.value.description.replace('{count}', fmtNum(shownCount.value))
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

// A longer write-up under the grid. Sizes keep theirs in the web's own
// messages (seo.about.size-*; there is no tag row for a size); tags carry
// theirs in the API copy. First page only.
const about = computed<{h2: string, body: string} | null>(() => {
  if (page.value > 1 || hasFilterQuery.value) return null
  if (pageCopy.value?.about) return {h2: pageCopy.value.about_h2 || '', body: pageCopy.value.about}
  // te() here also answers true for a key only English has.
  const m = ownMessages.value?.seo?.about?.[idString.value]
  return m?.body ? {h2: t(`seo.about.${idString.value}.h2`), body: t(`seo.about.${idString.value}.body`)} : null
})

const seoKeywords = computed(() =>
    t('seo.tag.keywords', {tag: tagTitle.value.toLowerCase()}),
)

// The whole first page, as shown: the list in the schema is the grid.
const items = computed(() => stats.value?.results || [])

// The topic-page guide (featured pieces, sizes table, how-to, FAQ) on size
// pages and a few seasonal tags, first page only, where this locale has it.
const isTopic = computed(() =>
    (isSizeSlug.value || TOPIC_TAGS.includes(idString.value))
    && page.value === 1 && !hasFilterQuery.value && !isUnknownTag.value
    && items.value.length >= 4 && !!ownMessages.value?.seo?.topic?.featured,
)
const topicLabel = computed(() => sizeFromSlug.value || tagTitle.value)
const topicGrid = computed(() => {
  const g = gridsOf(items.value)[0]
  return g ? `${g.width}×${g.height}` : '32×32'
})
// The newest change among the pieces shown, not the first (most popular,
// often years old) piece's.
const bylineDate = computed(() => {
  const latest = items.value.reduce((m, it) => (it.updated && it.updated > m ? it.updated : m), '')
  if (!latest) return ''
  try { return new Intl.DateTimeFormat(locale.value, {month: 'long', year: 'numeric'}).format(new Date(latest)) } catch { return '' }
})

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
          image: isTopic.value ? {
            '@type': 'ImageObject',
            contentUrl: `${config.public.api}/coloring/files/art-social/${it.id_string}.png`,
            name: artAlt(it.name, tagTitle.value, it),
            width: it.width,
            height: it.height,
            license: 'https://simplepixelart.com/terms',
            acquireLicensePage: `https://simplepixelart.com/art/${it.id_string}`,
            creditText: it.creator?.username ? `${it.creator.username} / SimplePixelArt` : 'SimplePixelArt',
            creator: {'@type': 'Person', name: it.creator?.username || 'SimplePixelArt'},
          } : `${config.public.api}/coloring/files/art-social/${it.id_string}.png`,
        })),
      },
    },
  ]
  if (isTopic.value) {
    graph.push({
      '@type': 'HowTo',
      name: t('seo.topic.howH2', {tag: topicLabel.value}),
      step: topicSteps(t, topicLabel.value).map((s, i) => ({
        '@type': 'HowToStep', position: i + 1, name: s.name, text: stripTags(s.text),
      })),
    }, {
      '@type': 'FAQPage',
      mainEntity: topicFaq(t, topicLabel.value, topicGrid.value).map(f => ({
        '@type': 'Question', name: f.q,
        acceptedAnswer: {'@type': 'Answer', text: stripTags(f.a)},
      })),
    })
  }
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
      <template v-if="pageCopy || intro || isTopic" #head>
        <h1 class="screen-title">{{ pageCopy?.h1 || $t('p_arts_id_string.xPixelArt', {x: tagTitle}) }}</h1>
        <p v-if="isTopic && bylineDate && !intro" class="topic-byline">{{ $t('seo.topic.byline', {date: bylineDate}) }}</p>
        <p v-if="pageCopy?.intro" class="screen-desc" v-html="localHtml(pageCopy.intro)"/>
        <!-- A written description only when the tag has its own; the generic
             "Browse … creations" line is dropped here, since the facts below
             already say what the page holds. -->
        <p v-else-if="localDesc" class="screen-desc">{{ localDesc }}</p>
        <p v-else-if="isTopic && isSizeSlug" class="screen-desc">{{ seoDesc }}</p>
        <!-- The tag's own numbers, each said once: one line of facts, then
             the tags its pieces share. -->
        <div v-if="intro" class="tag-intro">
          <ul class="tag-intro-stats">
            <li><b>{{ fmtNum(intro.count) }}</b> {{ $t('p_arts_id_string.introStatPieces') }}</li>
            <li v-if="intro.top">
              <b>{{ intro.top.size }}</b> {{ $t('p_arts_id_string.introStatGrid') }}<template v-if="intro.others">{{ ' ' + $t('p_arts_id_string.introStatThen', {sizes: intro.others}) }}</template>
            </li>
            <li v-if="intro.colors"><b>{{ intro.colors }}</b> {{ $t('p_arts_id_string.introStatColors') }}</li>
            <li v-if="intro.palette">
              {{ $t('p_arts_id_string.introStatPalette') }}
              <NuxtLinkLocale :to="`/palettes/${intro.palette.id_string}`" class="tag-intro-link">{{ intro.palette.name }}</NuxtLinkLocale>
              <span class="tag-intro-dim">×{{ intro.palette.count }}</span>
            </li>
            <li v-if="intro.newest" class="tag-intro-newest">
              {{ $t('p_arts_id_string.introStatNewest') }}
              <NuxtLinkLocale :to="`/art/${intro.newest.id_string}`">
                <img
                    :src="artImage(intro.newest.id_string)"
                    :alt="artAlt(intro.newest.name, tagTitle)"
                    width="20"
                    height="20"
                    loading="lazy"
                    decoding="async"
                >
                <span>{{ intro.newest.name || intro.newest.id_string }}</span>
              </NuxtLinkLocale>
              <span class="tag-intro-dim">{{ intro.newest.date }}</span>
            </li>
            <li v-if="isTopic && bylineDate" class="tag-intro-dim">{{ $t('seo.topic.byline', {date: bylineDate}) }}</li>
          </ul>
          <div v-if="intro.related.length" class="tag-intro-related">
            <span class="tag-intro-sub">{{ $t('p_arts_id_string.introRelated', {tag: tagTitle}) }}</span>
            <NuxtLinkLocale v-for="r in intro.related" :key="r.id_string" :to="`/arts/${r.id_string}`" class="tag-intro-chip">
              {{ r.title }}<span class="tag-intro-chip-n">{{ fmtNum(r.count) }}</span>
            </NuxtLinkLocale>
          </div>
        </div>
      </template>
      <template v-if="drawCta || locale === defaultLocale" #actions>
        <NuxtLinkLocale v-if="drawCta" :to="drawCta.to" rel="nofollow" class="btn primary">
          <span class="icon icon-pen"/>
          <span>{{ $t('p_arts_id_string.drawYourOwn', {x: drawCta.label}) }}</span>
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
      <template v-if="about || drawCta || isTopic" #after>
        <TagTopicGuide
            v-if="isTopic"
            :items="items"
            :tag="tagTitle"
            :size="sizeFromSlug"
            :related="intro?.related || []"
            :cbn-link="cbnLink"
            :about="about"
        />
        <section v-else-if="about" class="tag-about prose">
          <h2 v-if="about.h2">{{ about.h2 }}</h2>
          <div v-html="localHtml(about.body)"/>
        </section>
        <!-- The draw button points at ?new= (noindex, nofollow); this is the
             crawlable way into the maker from every tag and size page. -->
        <p v-if="drawCta && !isTopic" class="tag-maker-link text-xs">
          <NuxtLinkLocale to="/editor">{{ $t('common.makerLink') }}</NuxtLinkLocale>
        </p>
      </template>
    </item-list>
  </div>
</template>

<style scoped>
.topic-byline {
  margin-top: var(--space-1);
  font-size: var(--text-xs);
  color: var(--muted);
}


.tag-maker-link {
  margin-top: var(--space-4);
  text-align: center;
}

.tag-about {
  margin-top: var(--space-6);
  padding-top: var(--space-5);
  border-top: 1px solid var(--border);
}

.tag-about :deep(p + p) {
  margin-top: var(--space-3);
}

/* The tag's own numbers under the title, kept to a few compact lines. */
.tag-intro {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-width: 48rem;
  margin-top: var(--space-2);
}

.tag-intro-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-xs);
  color: var(--muted);
}

.tag-intro-stats b {
  color: var(--foreground);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}


.tag-intro-newest {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tag-intro-newest a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 14rem;
  color: var(--foreground);
}

.tag-intro-newest a span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tag-intro-newest img {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  object-fit: contain;
  image-rendering: pixelated;
  border: 1px solid var(--border);
  border-radius: 3px;
  background: var(--surface);
}

.tag-intro-dim {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.tag-intro-link {
  color: var(--foreground);
}

.tag-intro-link + .tag-intro-dim {
  margin-left: 3px;
}

.tag-intro-related {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
}

.tag-intro-sub {
  margin-right: var(--space-1);
  font-size: var(--text-xs);
  color: var(--muted);
}

.tag-intro-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px var(--space-2);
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

@media (max-width: 640px) {
  .tag-intro {
    gap: 6px;
  }
  .tag-intro-sub {
    flex-basis: 100%;
  }
}

@media (hover: hover) and (pointer: fine) {
  .tag-intro-link:hover {
    color: var(--primary);
  }
  .tag-intro-chip:hover,
  .tag-intro-newest a:hover img {
    border-color: var(--foreground);
  }
  .tag-intro-newest a:hover span {
    color: var(--primary);
  }
}
</style>
