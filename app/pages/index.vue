<script setup lang="ts">
const localHtml = useLocalHtml()
const {t, locale} = useI18n()
import type {APIResponse, EditorData, SharedPage} from "~/types";
import {daysLeftUntil, getStorageItem} from "~/helper/utils";
import {tileImageUrl} from "~/helper/tilemap";

type WorkItem = (SharedPage | EditorData) & {
  id: string | number
  id_string?: string
  name?: string
  width?: number
  height?: number
  has_image?: boolean
}

const auth = useAuthStore()

const userWorks = ref<WorkItem[]>([])

const {hasWork, workCount, setWorkCount} = useHasWork()
const {rowSize} = useResultsCols()

const studioLimit = computed(() => rowSize(5, 1))

const hasWorks = computed(() => userWorks.value.length > 0)
const studioWorks = computed(() => userWorks.value.slice(0, studioLimit.value))
const studioSkeletons = computed(() => Math.min(workCount.value, studioLimit.value) + 1)
const showStudio = computed(() => hasWork.value || hasWorks.value)

function isCloudWork(item: WorkItem): boolean {
  return typeof item.id === 'number' && !!item.id_string
}

const failedThumb = reactive<Record<string | number, boolean>>({})

const artImage = useArtImage()

function workThumbUrl(item: WorkItem): string {
  return artImage(item as any)
}

async function loadUserWorks() {
  try {
    if (auth.logged?.id) {
      const res = await useNativeFetch<APIResponse<SharedPage>>('/coloring/shared-pages/', {
        params: {
          user: auth.logged.username,
          page_size: studioLimit.value,
          is_template: true,
          ordering: '-updated',
        },
      })
      userWorks.value = res.results as WorkItem[]
    } else {
      const ws = Object.values(getStorageItem('workspaces')) as EditorData[]
      userWorks.value = (ws
          .filter(w => w && w.id)
          .sort((a: any, b: any) => (b.updated || 0) - (a.updated || 0))
          .slice(0, studioLimit.value)) as WorkItem[]
    }
  } finally {
    setWorkCount(userWorks.value.length)
  }
}

const sizes = ["8x8", "10x10", "12x12", "13x13", "15x15", "16x16", "18x18", "20x20", "24x24", "32x32"];

const faq = computed(() => [
  {q: t('p_index.faq0q'), a: t('p_index.faq0a')},
  {q: t('p_index.faq1q'), a: t('p_index.faq1a')},
  {q: t('p_index.faq2q'), a: t('p_index.faq2a')},
  {q: t('p_index.faq3q'), a: t('p_index.faq3a')},
  {q: t('p_index.faq4q'), a: t('p_index.faq4a')},
  {q: t('p_index.faq5q'), a: t('p_index.faq5a')},
  {q: t('p_index.faq6q'), a: t('p_index.faq6a')},
  {q: t('p_index.faq7q'), a: t('p_index.faq7a')},
])

// Start the artwork list now rather than after the lookups below resolve.
// item-list further down calls useArtListFetch with the same key, so it joins
// this in-flight request instead of opening a second round trip — on a
// client-side navigation each round trip costs about a second of latency.
useArtListFetch({limit: 24, ordering: '-id', originalsOnly: true, perCreator: 2})

/* Up to this many rows. Placeholders pad the list only while it loads; once
   loaded, a short list shows just its real rows -- a permanent skeleton reads
   as something still loading. */
// Eight rows so each stat card stands as tall as the 300x250 ad beside it;
// phones show the first three (CSS), where the cards stack.
const CREATOR_ROWS = 8
// The site's own accounts (publishing bot, owner): not community creators.
const INTERNAL_ACCOUNTS = ['spa_publisher', 'hoanglam.bk57']

// Lazy: these three fill the side widgets, so a client-side visit to Home
// shows the page at once instead of waiting on the slowest of them (one
// stalled behind a backend restart held navigation for 25s). The server
// render still waits for them, so a direct load arrives complete.
const [{data: topCreators, pending: topCreatorsPending}, {data: homeChallenges}, {data: newCreators}] = [
  useAuthFetch<any>('/coloring/creators/top/', {
    key: 'home-top-creators',
    lazy: true,
    // Asks for a few extra: our own accounts are dropped from the ranking.
    query: {limit: CREATOR_ROWS + INTERNAL_ACCOUNTS.length},
    transform: (s: any) => (s?.results || []).filter((c: any) => !INTERNAL_ACCOUNTS.includes(c.username)).slice(0, CREATOR_ROWS),
    default: () => [],
  }),
  // This week's theme, then the ones before it. Each row leads with its best
  // piece so far (top entry while live, winner once ended).
  useAuthFetch<any>('/coloring/challenges/', {
    key: 'home-challenges',
    lazy: true,
    transform: (s: any) => [s?.current, ...(s?.past || [])].filter(Boolean).slice(0, CREATOR_ROWS).map((c: any) => ({
      id_string: c.id_string,
      name: c.name,
      starts: c.starts,
      ends: c.ends,
      active: c.state === 'active',
      days: daysLeftUntil(c.ends),
      art: (c.state === 'active' ? c.top : c.winners)?.[0] || null,
    })),
    default: () => [],
  }),
  useAuthFetch<any>('/coloring/creators/new/', {
    key: 'home-new-creators',
    lazy: true,
    query: {limit: CREATOR_ROWS},
    transform: (s: any) => s?.results || [],
    default: () => [],
  }),
]
const apiBase = useRuntimeConfig().public.api as string

const creatorRows = computed(() => {
  const rows = topCreators.value || []
  if (!topCreatorsPending.value) return rows
  return Array.from({length: CREATOR_ROWS}, (_, i) => rows[i] || null)
})

function challengeRange(c: { starts: string, ends: string }): string {
  const f = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(locale.value, {month: 'short', day: 'numeric'})
  return `${f(c.starts)} – ${f(c.ends)}`
}

onMounted(() => {
  if (hasWork.value) loadUserWorks()
})

// FAQPage data is the FAQ on the page, in the page's language: structured
// data has to match what visitors can read, and the old hard-coded English
// set did not.
const faqLd = {
  "@type": "FAQPage",
  mainEntity: faq.value.map(item => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: {"@type": "Answer", text: item.a.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()},
  })),
}

// The hero's scene is the page's LCP, and as a CSS background the browser
// only found it after every stylesheet had loaded. Fetch it with the HTML.
useHead({
  link: [{rel: 'preload', as: 'image', href: '/images/creator-program-hero.png', fetchpriority: 'high'}],
})

useCustomSeoMeta({
  // Easy / simple pixel art lead (the home page's own terms; "easy pixel art"
  // sat at #4 with 0.4% CTR, GSC 90d to 19/12/2026), then "online". The
  // maker wording stays in the description only: /editor owns that title.
  title: () => t('seo.home.title'),
  description: () => t('seo.home.description'),
  keywords: () => t('seo.home.keywords'),
  canonical: "https://simplepixelart.com",
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "WebSite",
            name: "Simple Pixel Art",
            alternateName: "SimplePixelArt.com",
            description: "Free pixel art ideas and community — find simple pixel art, then draw, convert, remix and share your own.",
            url: "https://simplepixelart.com/",
            potentialAction: {
              "@type": "SearchAction",
              target: {
                "@type": "EntryPoint",
                urlTemplate: "https://simplepixelart.com/arts?search={search_term_string}"
              },
              "query-input": "required name=search_term_string"
            },
            publisher: {
              "@type": "Organization",
              name: "Simple Pixel Art",
              url: "https://simplepixelart.com/",
              logo: "https://simplepixelart.com/favicon.png",
              sameAs: [
                "https://github.com/comficker/simplepixelart",
                "https://x.com/comficker",
                "https://www.pinterest.com/pxartmaker/",
                "https://www.npmjs.com/package/simplepixelart-mcp"
              ]
            }
          },
          {
            "@type": "WebApplication",
            name: "Simple Pixel Art Editor",
            applicationCategory: "GraphicsApplication",
            operatingSystem: "Any (browser-based)",
            url: "https://simplepixelart.com/editor",
            offers: {
              "@type": "Offer",
              price: "0",
              priceCurrency: "USD"
            }
          },
          faqLd,
        ]
      })
    }
  ]
});
</script>

<template>
  <ToolLayout :title="$t('common.getStarted')">
    <template #head>
      <p class="home-facts text-xs text-muted">
        {{ $t('p_index.homeFacts') }}
      </p>
    </template>

    <div class="screen home-stack">
      <section class="page-hero">
        <div class="page-hero-main">
          <!-- The page's one h1 stays for search engines and screen readers;
               the hero itself is just the way in. -->
          <h1 class="sr-only">{{ $te('p_index.h1', locale) ? $t('p_index.h1') : `${$t('p_index.findPixelArtYouLove')} ${$t('p_index.thenMakeYourOwn')}` }}</h1>
          <div class="page-hero-cta">
            <NuxtLinkLocale to="/arts" class="btn primary">
              <span class="icon icon-explore"/><span>{{ $t('p_index.browsePixelArt') }}</span>
            </NuxtLinkLocale>
            <!-- Back to the open workspace, as a reload of /editor would be:
                 ?new=true added a blank board and dropped the saved view,
                 which read as the editor forgetting its state. The "New"
                 tile below still starts a fresh canvas. -->
            <NuxtLinkLocale to="/editor" class="btn">
              <span class="icon icon-pen"/><span>{{ $t('p_index.pixelArtMaker') }}</span>
            </NuxtLinkLocale>
          </div>
        </div>
      </section>

      <Widget :title="$t('p_index.whatSNew')" class="home-library home-well">
        <template #ctl>
          <!-- "easy pixel art" is searched ~10k times a month and lands here;
               this sends it on to the page of easy pieces. -->
          <NuxtLinkLocale to="/easy-pixel-art" class="widget-ctl-btn">
            <span class="widget-ctl-name">{{ $t('crumb.easyPixelArt') }}</span><span class="icon icon-angle-right"/>
          </NuxtLinkLocale>
          <NuxtLinkLocale to="/arts/new" class="widget-ctl-btn" :aria-label="`${$t('p_index.viewAll')}: ${$t('p_index.whatSNew')}`">
            <span class="widget-ctl-name">{{ $t('p_index.viewAll') }}</span><span class="icon icon-angle-right"/>
          </NuxtLinkLocale>
        </template>
        <!-- Art first: people searching "pixel art" come to look, so the
             newest pieces sit right under the two actions, ahead of the
             tools and every ad. Phones show two rows (CSS); the rest are
             one tap away. Newest by first publish (-id), not last save: a re-save no longer
             bumps an old piece back to the top. -->
        <item-list :limit="24" hide-paginator ordering="-id" originals-only :per-creator="2"/>
      </Widget>

      <!-- Phones/tablets only (the desktop sidebar lists the tools): its own
           section, a plain grid, so the hero is just the two actions. -->
      <Widget class="home-tools" :title="$t('c_ToolPaths.pixelArtTools')">
        <ToolPaths grid/>
      </Widget>

      <Widget v-if="showStudio" class="home-well" :title="auth.logged ? $t('p_index.yourStudio') : $t('p_index.startAProject')">
        <template #ctl>
          <NuxtLinkLocale to="/work" class="widget-ctl-btn" :aria-label="`${$t('p_index.viewAll')}: ${auth.logged ? $t('p_index.yourStudio') : $t('p_index.startAProject')}`">
            <span class="widget-ctl-name">{{ $t('p_index.viewAll') }}</span><span class="icon icon-angle-right"/>
          </NuxtLinkLocale>
        </template>

          <div v-if="hasWorks" class="studio-grid">
            <NuxtLinkLocale to="/editor?new=true" class="studio-new" :title="$t('p_index.newBlankCanvas')">
              <span class="icon icon-plus studio-new-icon"/>
              <span class="studio-new-label">{{ $t('common.new') }}</span>
            </NuxtLinkLocale>
            <NuxtLinkLocale
                v-for="item in studioWorks"
                :key="item.id as any"
                :to="`/editor?id=${item.id_string || item.id}`"
                class="studio-card"
                :title="item.name || $t('common.untitled')"
            >
              <div class="studio-canvas">
                <div class="square">
                  <div class="inside" :class="{'art-cover': isCloudWork(item) && item.width !== item.height}">
                    <img
                        v-if="isCloudWork(item) && item.has_image !== false && !failedThumb[item.id]"
                        :src="workThumbUrl(item)"
                        :alt="item.name || $t('p_index.pixelArtAlt')"
                        class="size-full"
                        loading="lazy"
                        decoding="async"
                        @error="failedThumb[item.id] = true"
                    />
                    <div v-else-if="isCloudWork(item)" class="studio-empty-thumb">
                      <span class="icon icon-image"/>
                    </div>
                    <Thumb v-else :data="item as EditorData"/>
                  </div>
                </div>
              </div>
            </NuxtLinkLocale>
          </div>

          <div v-else class="studio-grid" aria-busy="true">
            <div v-for="i in studioSkeletons" :key="i" class="studio-card">
              <div class="studio-canvas">
                <div class="square">
                  <div class="inside"><span class="skeleton size-full"/></div>
                </div>
              </div>
            </div>
          </div>
      </Widget>

      <!-- Who is new, who leads, what to draw this week, plus an ad: one row
           of stat cards above the gallery -- a raised card on a tray whose
           foot carries the way on. -->
      <div class="home-row">
        <section v-if="newCreators?.length" class="home-stat">
          <div class="home-stat-card">
            <h2 class="home-stat-title">{{ $t('p_index.newCreators') }}</h2>
            <ol class="rank-list">
              <li v-for="c in newCreators" :key="c.username">
                <NuxtLinkLocale :to="`/creator/${c.username}`" class="rank-row" :title="`@${c.username}`">
                  <span class="rank-avatar">
                    <img v-if="c.avatar" :src="c.avatar" :alt="c.username" loading="lazy">
                    <span v-else>{{ c.username.slice(0, 1).toUpperCase() }}</span>
                  </span>
                  <span class="rank-name">{{ c.username }}</span>
                  <img class="rank-art" :src="tileImageUrl(apiBase, c.art.id_string)" :alt="c.art.name" loading="lazy">
                </NuxtLinkLocale>
              </li>
            </ol>
          </div>
          <div class="home-stat-foot">
            <span class="icon icon-user" aria-hidden="true"/>
            <NuxtLinkLocale to="/creator" class="widget-ctl-btn" :aria-label="`${$t('p_index.viewAll')}: ${$t('p_index.newCreators')}`">
              <span class="widget-ctl-name">{{ $t('p_index.viewAll') }}</span><span class="icon icon-angle-right"/>
            </NuxtLinkLocale>
          </div>
        </section>
        <section v-if="topCreatorsPending || topCreators?.length" class="home-stat">
          <div class="home-stat-card">
            <h2 class="home-stat-title">{{ $t('p_index.topCreators') }}</h2>
            <ol class="rank-list">
              <li v-for="(c, i) in creatorRows" :key="c ? c.username : `slot-${i}`">
                <NuxtLinkLocale v-if="c" :to="`/creator/${c.username}`" class="rank-row">
                  <span class="rank-avatar">
                    <img v-if="c.avatar" :src="c.avatar" :alt="c.username" loading="lazy">
                    <span v-else>{{ c.username.slice(0, 1).toUpperCase() }}</span>
                  </span>
                  <span class="rank-name">{{ c.username }}</span>
                  <span v-if="c.is_bot" class="rank-bot">{{ $t('common.bot') }}</span>
                  <span class="rank-count">{{ c.arts }}</span>
                </NuxtLinkLocale>
                <span v-else class="rank-row" aria-hidden="true">
                  <span class="skeleton rank-skeleton-avatar"/>
                  <span class="skeleton skeleton-line-sm rank-skeleton-name"/>
                </span>
              </li>
            </ol>
          </div>
          <div class="home-stat-foot">
            <span class="icon icon-crown" aria-hidden="true"/>
            <NuxtLinkLocale to="/creator" class="widget-ctl-btn" :aria-label="`${$t('p_index.viewAll')}: ${$t('p_index.topCreators')}`">
              <span class="widget-ctl-name">{{ $t('p_index.viewAll') }}</span><span class="icon icon-angle-right"/>
            </NuxtLinkLocale>
          </div>
        </section>
        <!-- Only while a challenge is open: a list of past ones alone read as
             a site nobody runs any more. -->
        <section v-if="homeChallenges?.some((c: any) => c.active)" class="home-stat home-chal">
          <div class="home-stat-card">
            <h2 class="home-stat-title">{{ $t('p_index.weeklyChallenge') }}</h2>
            <ol class="rank-list">
              <li v-for="c in homeChallenges" :key="c.id_string">
                <NuxtLinkLocale :to="`/challenges/${c.id_string}`" class="rank-row" :title="c.active ? c.name : `${c.name} · ${challengeRange(c)}`">
                  <img v-if="c.art" class="rank-art" :src="tileImageUrl(apiBase, c.art.id_string)" :alt="c.art.name" loading="lazy">
                  <span v-else class="rank-art home-chal-empty"><span class="icon icon-trophy"/></span>
                  <span class="rank-name">{{ c.name }}</span>
                  <span v-if="c.active" class="rank-count home-chal-live">{{ $t('p_index.daysLeft', c.days, {count: c.days}) }}</span>
                  <span v-else class="rank-count home-chal-range">{{ challengeRange(c) }}</span>
                </NuxtLinkLocale>
              </li>
            </ol>
          </div>
          <div class="home-stat-foot">
            <span class="icon icon-trophy" aria-hidden="true"/>
            <NuxtLinkLocale to="/challenges" class="widget-ctl-btn" :aria-label="`${$t('p_index.viewAll')}: ${$t('p_index.weeklyChallenge')}`">
              <span class="widget-ctl-name">{{ $t('p_index.viewAll') }}</span><span class="icon icon-angle-right"/>
            </NuxtLinkLocale>
          </div>
        </section>
        <!-- The row's last card, after the art and the community cards: the responsive ad unit sized by hand, as the
             leaderboard below is. 300x250 where the cards sit side by side
             (the stat cards list eight rows to match its height), 320x100 on
             phones, where they stack and list three. -->
        <section class="home-stat home-stat-ad">
          <div class="home-stat-card">
            <!-- Two sizes of the one unit; only the visible one goes live
                 (AdSlot skips a hidden box). -->
            <div class="home-ad-sm"><AdSlot slot="7838948172" :width="320" :height="100" bare/></div>
            <div class="home-ad-lg"><AdSlot slot="7838948172" :width="300" :height="250" bare/></div>
          </div>
          <div class="home-stat-foot">
            <span class="icon icon-flag" aria-hidden="true"/>
            <span>{{ $t('c_AdSlot.advertisement') }}</span>
          </div>
        </section>
      </div>


      <!-- Below the fold and loaded only as it nears the viewport (see the
           component), so it adds nothing to the home page's first render. -->
      <HomePopularTags/>

      <!-- The sidebar carries the directory badges, but it is hidden below
           1024px, and the directories' verifiers look at the page there too
           (one checked at 800x600). -->
      <div class="home-badges"><PartialDirBadges/></div>
    </div>

    <template #status>
      <PartialFooterBar/>
    </template>

    <template #doc>
      <h2>{{ $t('common.simplePixelArt') }}</h2>
      <div class="readme-badges">
        <span class="badge"><span>{{ $t('p_index.price') }}</span><span class="v ok">{{ $t('p_index.free') }}</span></span>
        <span class="badge"><span>{{ $t('p_index.signup') }}</span><span class="v">{{ $t('p_index.none') }}</span></span>
        <span class="badge"><span>{{ $t('p_index.runsIn') }}</span><span class="v">{{ $t('p_index.browser') }}</span></span>
        <span class="badge"><span>{{ $t('p_index.export') }}</span><span class="v">{{ $t('common.png') }}</span></span>
      </div>

      <p v-html="$t('p_index.strongSimplePixelArtStrongIs')"/>

      <h2>{{ $t('p_index.whatYouCanDo') }}</h2>
      <ul>
        <li v-for="n in 6" :key="n" v-html="localHtml($t(`p_index.can${n}`))"/>
      </ul>

      <h2>{{ $t('p_index.popularCanvasSizes') }}</h2>
      <p>
        {{ $t('p_index.startFromAPreset') }}
        <template v-for="(s, i) in sizes" :key="s"><NuxtLinkLocale :to="`/arts/size-${s}`">{{ s }}</NuxtLinkLocale><span v-if="i < sizes.length - 1" aria-hidden="true"> · </span></template>.
      </p>

      <h2>{{ $t('p_index.newToPixelArt') }}</h2>
      <p v-html="localHtml($t('p_index.newToPixelArtLine'))"/>

      <QnA :title="$t('common.questionsAmpAnswers')" :items="faq"/>
    </template>
  </ToolLayout>
</template>

<style scoped>
.home-badges {
  padding: 0 var(--space-4) var(--space-4);
}

@media (min-width: 1024px) {
  .home-badges {
    display: none;
  }
}

/* Stat cards: a tray one step down from the page, the content on a raised
   card inside it, a foot line under the card with the way on. The column
   breaks are set by the ad card: each card's inner width is (row - 2x10
   padding - gaps) / columns - 2x3 tray inset, so two columns need a 690px
   row to hold the phone's 320px unit before the 300x250 takes over. */
.home-stack {
  container-type: inline-size;
}

.home-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  padding: var(--space-4);
}

/* Stacked (phones): three rows a card and the 320x100 unit. */
.home-row .rank-list > li:nth-child(n+4),
.home-ad-lg {
  display: none;
}

@container (min-width: 690px) {
  .home-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .home-row .rank-list > li:nth-child(n+4),
  .home-ad-lg {
    display: block;
  }

  .home-ad-sm {
    display: none;
  }
}

/* One row once the three stat cards can keep ~160px each: the ad column,
   last, is held at exactly the unit's width (300 + the tray's 2x3 inset),
   the stat cards share what is left -- two of them while no challenge is
   open. */
@container (min-width: 860px) {
  .home-row {
    grid-template-columns: repeat(3, minmax(0, 1fr)) calc(300px + 2 * var(--space-1));
  }

  .home-row:not(:has(> .home-chal)) {
    grid-template-columns: repeat(2, minmax(0, 1fr)) calc(300px + 2 * var(--space-1));
  }

  /* ~170px a card here: a past theme's dates left its name a few letters
     ("Rain…"). The name gets the room; the dates move to the tooltip. */
  .home-chal-range {
    display: none;
  }
}

/* Phones: the creator and challenge cards go after the tags. */
@container (max-width: 689px) {
  .home-row,
  .home-badges {
    order: 1;
  }
}

.home-stat {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: var(--space-1);
  background: var(--surface-2);
  border-radius: var(--radius);
}

.home-stat-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-4);
  background: var(--surface);
  border-radius: var(--radius-sm);
  box-shadow: 0 0 0 1px var(--border), 0 1px 2px rgba(0, 0, 0, 0.06);
}

/* Set like the widget heads elsewhere: small, muted, uppercase. */
.home-stat-title {
  font-family: var(--font-display);
  font-size: var(--text-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}

.home-stat-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-1);
  font-size: var(--text-xs);
  color: var(--muted);
}

.home-stat-foot > .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}

/* Your studio and What's new: a small inner shadow on the body, so the art
   cards sit in it rather than on the page. */
.home-well > :deep(.widget-body) {
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.08);
}

/* The ad is the card: the unit sits centred on the tray with the
   raised-card edge itself, rather than inside a second white card (which
   framed the creative twice). Its fill shows as a placeholder card until
   the creative loads. */
.home-stat-ad .home-stat-card {
  align-items: center;
  justify-content: center;
  padding: 0;
  background: transparent;
  box-shadow: none;
}

.home-ad-sm,
.home-ad-lg,
.home-stat-ad :deep(.ad-frame) {
  width: 100%;
}

.home-stat-ad :deep(.adsbygoogle) {
  overflow: hidden;
  background: var(--surface);
  border-radius: var(--radius-sm);
  box-shadow: 0 0 0 1px var(--border), 0 1px 2px rgba(0, 0, 0, 0.06);
}

.home-stat-ad .home-stat-foot {
  justify-content: flex-start;
}

/* The creator's latest piece, beside their name: a first piece is the
   thing this list exists to show. */
.home-row .rank-art {
  width: var(--space-6);
  height: var(--space-6);
  flex-shrink: 0;
  object-fit: contain;
  image-rendering: pixelated;
  background: var(--surface-2);
  border-radius: var(--radius-sm);
}

/* A theme nobody has entered yet: the trophy stands in for the piece. */
.home-chal-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--muted);
}

.home-chal-empty .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}

.home-chal-live {
  font-weight: 600;
  color: var(--primary);
}

/* Only the actions here: they open the hero. */
.page-hero .page-hero-cta {
  margin-top: 0;
}

.home-library {
  display: flex;
  flex-direction: column;
  flex: 1 0 auto;
}

.home-library :deep(.widget-body) {
  flex: 1 0 auto;
}

/* Phones: two rows of three, then View all -- the tools and the rest of
   the page stay within reach. */
@media (max-width: 767px) {
  .home-library :deep(.results > :nth-child(n+7)) {
    display: none;
  }
}

.studio-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
}

@media (max-width: 767px) {
  .studio-grid > :nth-child(n+4) {
    display: none;
  }
}

@media (min-width: 768px) {
  .studio-grid {
    grid-template-columns: repeat(var(--results-cols, 6), minmax(0, 1fr));
  }
}

.studio-new {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  text-align: center;
  background: transparent;
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
  color: var(--muted);
  aspect-ratio: 1;
  transition: border-color var(--transition), color var(--transition), background var(--transition);
}

@media (hover: hover) and (pointer: fine) {
  .studio-new:hover {
    color: var(--primary);
    border-style: solid;
    background: var(--surface-2);
  }
}

.studio-new-icon {
  width: var(--icon-lg); height: var(--icon-lg);
}

.studio-new-label {
  font-size: var(--text-sm);
  font-weight: 600;
}

.studio-card {
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  transition: border-color var(--transition);

  --fold-size: 14px;
  transition: --fold-size 220ms cubic-bezier(.22,.61,.36,1);
  -webkit-mask: linear-gradient(225deg, transparent calc(var(--fold-size) * 0.7071 - 0.25px), #000 calc(var(--fold-size) * 0.7071 + 0.25px));
  mask: linear-gradient(225deg, transparent calc(var(--fold-size) * 0.7071 - 0.25px), #000 calc(var(--fold-size) * 0.7071 + 0.25px));
}

@media (hover: hover) and (pointer: fine) {
  .studio-card:hover {
    --fold-size: 28px;
  }
}

.studio-card .square {
  border-radius: calc(var(--radius-sm) - 1px);
  overflow: hidden;
}

.studio-card::after {
  content: "";
  position: absolute;
  top: -1px;
  right: -1px;
  width: var(--fold-size);
  height: var(--fold-size);
  background: linear-gradient(
    225deg,
    var(--border) calc(50% + 1.25px),
    var(--surface-2) calc(50% + 1.75px)
  );
  border-left: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  border-bottom-left-radius: var(--radius-sm);
  pointer-events: none;
  z-index: 1;
}

.studio-canvas {
  display: block;
  background: var(--card);
  image-rendering: pixelated;
}

.studio-canvas img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.studio-empty-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: color-mix(in oklab, var(--muted) 45%, transparent);
}

.studio-empty-thumb .icon {
  width: var(--icon-lg);
  height: var(--icon-lg);
}

</style>
