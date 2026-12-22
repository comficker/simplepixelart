<script setup lang="ts">
const localePath = useLocalePath()
import type {SharedPage} from "~/types";
import {editorDataToJSON, editorDataToSVG} from "~/helper/canvas";
import {sharedPage2EditorData} from "~/helper/utils";
import {licenseOf} from "~/helper/constants";
import {PROFILE_LINKS, linkHost} from "~/helper/profileLinks";
import {PREVIEW_DEFAULTS, PREVIEW_MODES} from "~/helper/previews";
import {toast} from "vue-sonner";

const route = useRoute();
const router = useRouter();
const config = useRuntimeConfig()
const auth = useAuthStore()
const {t, locale} = useI18n()
// The "more like this" row further down (item-list) fetches with this same key
// and joins the request already in flight, instead of starting its own only
// once the piece below has loaded.
useArtListFetch({limit: 6, exact: true})

// `lite`: without the pixel grids. Whatever is fetched here is embedded in the
// HTML, and the grids (every pixel twice, 400KB on a 200x80 scene) are only
// needed by the bead and coordinate views, which load them on demand below.
const {data, pending, error} = await useAuthFetch<SharedPage>(`/coloring/shared-pages/${route.params.id_string}/`, {
  query: {lite: 1},
  key: `detail:/coloring/shared-pages/${route.params.id_string}/`,
})

if (import.meta.server && !data.value) {
  setResponseStatus(useRequestEvent()!, 404)
}

// The palette's own name, for the written summary below (the art payload
// carries only its slug). Rendered on the server, so it is in the HTML.
const {data: paletteName} = await useAsyncData(`art-palette-name:${route.params.id_string}`, async () => {
  const slug = data.value?.palette_slug
  if (!slug) return ''
  const p = await useNativeFetch<{name?: string}>(`/coloring/palettes/${slug}/`).catch(() => null)
  return p?.name?.trim() || ''
})

const license = computed(() => licenseOf((data.value?.meta as any)?.license))
// Where else the artist posts. Followed once they have enough hand-made public
// work (the API decides); nofollow until then.
const creatorLinks = computed(() => {
  const saved = data.value?.creator_links?.links || {}
  return PROFILE_LINKS.filter(p => saved[p.key]).map(p => ({key: p.key, url: saved[p.key]!, label: p.key === 'website' ? linkHost(saved[p.key]!) : p.label}))
})
// Where a piece came from when it was brought in from elsewhere (an open-source
// pack, say): meta.source = {name, url}. Only http(s) links are shown.
const source = computed(() => {
  const s = (data.value?.meta as any)?.source
  return s?.url && /^https?:\/\//.test(s.url) ? {name: String(s.name || s.url), url: String(s.url)} : null
})

// A like is also how a piece is kept: /arts?sort=liked lists them.
const liked = ref(!!data.value?.is_liked)
const likes = ref(data.value?.likes || 0)

// Counted from the browser, not the server render: the HTML is cached for
// everyone and crawlers render it too. The server drops repeats and the
// owner's own visits, and answers with the count.
const views = ref(data.value?.view_count || 0)
onMounted(async () => {
  if (data.value?.status !== 'public') return
  try {
    const res = await useNativeFetch<{views: number}>(`/coloring/shared-pages/${data.value.id}/view/`, {method: 'POST'})
    views.value = res.views
  } catch { /* a missed view is not worth an error */ }
})
const liking = ref(false)
const loginModal = useLoginModal()
async function toggleLike() {
  if (!auth.isLogged) {
    loginModal.show(toggleLike)
    return
  }
  if (liking.value || !data.value) return
  liking.value = true
  liked.value = !liked.value
  likes.value += liked.value ? 1 : -1
  try {
    const res = await useNativeFetch<{liked: boolean; likes: number}>(
        `/coloring/shared-pages/${data.value.id}/like/`, {method: 'POST'})
    liked.value = res.liked
    likes.value = res.likes
  } catch {
    liked.value = !liked.value
    likes.value += liked.value ? 1 : -1
  } finally {
    liking.value = false
  }
}

// The line someone using a CC piece is asked to carry.
const creditLine = computed(() => {
  const d = data.value
  if (!d || !license.value.url) return ''
  const by = d.user?.username ? ` by @${d.user.username}` : ''
  return `“${d.name || 'Untitled'}”${by}, https://simplepixelart.com/art/${d.id_string}, ${t(`p_upload.license_${license.value.key}`).split(' — ')[0]}`
})
async function copyCredit() {
  try {
    await navigator.clipboard.writeText(creditLine.value)
    toast.success(t('p_art_id_string.creditCopied'))
  } catch {
    toast.error(creditLine.value)
  }
}
const isOwner = computed(() =>
    !!auth.logged?.id && !!data.value?.user?.id && auth.logged.id === data.value.user.id
)

const isAdmin = computed(() => !!auth.logged?.is_staff)

function onAdminUpdate(updated: SharedPage) {
  data.value = updated
}

async function onAdminDelete() {
  await router.push(localePath('/arts'))
}

const reportMailto = computed(() => {
  const subject = encodeURIComponent(`Report artwork: ${route.params.id_string}`)
  const body = encodeURIComponent(
      `Artwork URL: ${config.public.siteUrl}/art/${route.params.id_string}\n\nReason for report:\n`
  )
  return `mailto:comficker@gmail.com?subject=${subject}&body=${body}`
})

function artImg(variant: 'social' | 'preview' | 'original' | 'card' | 'square', idString: string) {
  return `${config.public.api}/coloring/files/art-${variant}/${idString}.png`
}

const imgSocial = computed(() =>
    data.value?.id_string ? artImg('social', data.value.id_string) : '/screenshot/default.png'
)
const imgPreview = computed(() =>
    data.value?.id_string ? artImg('preview', data.value.id_string) : ''
)
const imgOriginal = computed(() =>
    data.value?.id_string ? artImg('original', data.value.id_string) : ''
)
// What the page shows: an integer upscale (~512px) rather than the 8x8
// original, which Google Images all but ignores. Versioned so it caches.
const artImage = useArtImage()
const imgLarge = computed(() => data.value ? artImage(data.value, 'art-large') : '')
const artAlt = useArtAlt()
useCrumbTitle(() => data.value?.name?.trim() || '')

const mainAlt = computed(() =>
    artAlt(data.value?.name, t('p_art_id_string.whPixelArt', {w: data.value?.width, h: data.value?.height})))
const imgCard = computed(() =>
    data.value?.id_string ? artImg('card', data.value.id_string) : ''
)
const imgSquare = computed(() =>
    data.value?.id_string ? artImg('square', data.value.id_string) : ''
)

const animation = computed(() => (data.value?.meta as any)?.animation || null)
// A big animation comes without its frames (`omitted`, only their count):
// the page shows its GIF instead of playing it.
const animFrames = computed(() => animation.value?.frames?.length || animation.value?.frame_count || 0)
const isAnimatedArt = computed(() => animFrames.value > 1)
const animPlayable = computed(() => isAnimatedArt.value && !animation.value?.omitted)
// Drawn by an image model (generator, editor agent): labelled, never hidden.
const isAi = computed(() => !!(data.value?.meta as any)?.ai)
const gifUrl = computed(() =>
    data.value?.id_string ? `${config.public.api}/coloring/files/art-anim/${data.value.id_string}.gif` : ''
)

const meta = computed(() => {
  if (!data.value) {
    return {
      url: `${config.public.siteUrl}/art/${route.params.id_string}`,
      title: 'Artwork not found',
      desc: 'This pixel art could not be found.',
      descMeta: 'This pixel art could not be found.',
      imgSrc: imgSocial.value,
    }
  }

  const url = `${config.public.siteUrl}/art/${data.value.id_string}`
  const imgSrc = imgSocial.value
  const imgSrcOrigin = imgPreview.value
  const pixelCount = (data.value as any).pixel_count ?? Object.keys(data.value.map_numbers || {}).length
  const name = data.value.name?.trim()
  const author = data.value.user?.username || 'Anonymous'
  const size = `${data.value.width}x${data.value.height}`
  const tagList = data.value.taxonomies?.map(t => t.title).filter(Boolean) || []

  // Names that already say "pixel art" (imported packs: "Sword 1 — 1-bit
  // pixel art") skip the "— 16x16 Pixel Art" tail, which pushed them past 70.
  // The site suffix (" - SimplePixelArt.com") takes 21 of the ~70 characters
  // a result shows, so this part keeps to 49: drop the size, then cut the
  // name at a word (Bing flagged long names like "Netherite Chestplate
  // (Awaken Version) — 16x16 Pixel Art").
  const fit = (options: string[]) => options.find(o => o.length <= 49)
      || options[options.length - 1].slice(0, 48).replace(/\s+\S*$/, '').replace(/[\s,.;:—–(-]+$/, '') + '…'
  const title = name
      ? fit(/pixel art/i.test(name)
          ? [`${name} — ${size}`, name]
          : [`${name} — ${size} Pixel Art`, `${name} Pixel Art`, name])
      : tagList.length
          ? fit([`${tagList.slice(0, 2).join(' ')} Pixel Art — ${size}`, `${tagList[0]} Pixel Art — ${size}`])
          : fit([`${size} Pixel Art by ${author}`, `${size} Pixel Art`])
  const desc = data.value.desc?.trim() || ''
  const descFallback = `${name || 'A'} ${size} pixel art with ${pixelCount} pixels${tagList.length ? `, tagged ${tagList.slice(0, 3).join(', ')}` : ''}, by ${author}. Remix it in the free online editor on SimplePixelArt.`
  // A one-line creator description reads thin in a result (Bing: 240 pages
  // under 120 characters); finish it with what the page offers.
  const descMeta = !desc || desc.length >= 120 ? desc
      : `${desc.replace(/[\s.!…]+$/, '')}. ${size} pixel art by ${author} — edit or remix it free in your browser.`

  return {
    url,
    title,
    desc,
    descFallback,
    descMeta,
    imgSrc,
    imgSrcOrigin,
    author: data.value.user?.username,
    width: data.value.width,
    height: data.value.height,
    pixels: pixelCount,
    tags: tagList.join(', ')
  }
})

// The same answer sitemap-page.xml is built from, so the two cannot disagree
// the way they did for 190 pages. The local check stays as the fallback, for a
// backend that has not shipped the field yet.
const hasOriginalContent = computed(() =>
    data.value?.indexable ?? (
        data.value?.status === 'public' && !!meta.value.desc
    )
)

useCustomSeoMeta({
  untranslated: true,
  title: meta.value.title,
  description: meta.value.descMeta || meta.value.descFallback,
  canonical: meta.value.url,
  ogImage: isAnimatedArt.value ? gifUrl.value : meta.value.imgSrc,
  ogType: 'article',
  author: meta.value.author,
  robots: hasOriginalContent.value ? 'index, follow' : 'noindex, follow',
  publishedTime: data.value?.updated ? new Date(data.value.updated).toISOString() : undefined,
  modifiedTime: data.value?.updated ? new Date(data.value.updated).toISOString() : undefined,
  script: [
    {
      type: 'application/ld+json',
      innerHTML: () => data.value ? JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Article",
        headline: meta.value.title,
        description: meta.value.desc,
        image: {
          "@type": "ImageObject",
          // The art itself (the image the page shows), not the share card.
          contentUrl: imgLarge.value,
          url: imgLarge.value,
          caption: meta.value.title,
          creditText: "SimplePixelArt.com",
          // The artist's licence, or the site terms when they kept all rights;
          // the art page states it and how to credit (Google's "Licensable").
          license: license.value.url || `${config.public.siteUrl}/terms`,
          acquireLicensePage: meta.value.url,
          creator: {
            "@type": "Person",
            name: meta.value.author || "Anonymous",
            ...(meta.value.author
                ? {url: `https://simplepixelart.com/creator/${meta.value.author}`}
                : {}),
          },
          copyrightNotice: meta.value.author
              ? `© ${meta.value.author} — SimplePixelArt.com`
              : "SimplePixelArt.com",
        },
        url: meta.value.url,
        datePublished: data.value.updated,
        dateModified: data.value.updated,
        author: {
          "@type": "Person",
          name: meta.value.author || "Anonymous",
          url: meta.value.author ? `https://simplepixelart.com/creator/${meta.value.author}` : undefined
        },
        publisher: {
          "@type": "Organization",
          name: "SimplePixelArt.com",
          url: "https://simplepixelart.com/"
        },
        mainEntityOfPage: {
          "@type": "CreativeWork",
          name: `${meta.value.width}x${meta.value.height} Pixel Art`,
          description: `Pixel art creation with ${meta.value.pixels} pixels`,
          width: meta.value.width,
          height: meta.value.height,
          keywords: meta.value.tags
        }
      }) : ''
    }
  ]
})


const shareBtnMeta = computed(() => ({
  ...meta.value,
  imgSrcOrigin: imgCard.value || imgPreview.value,
  imgSquare: imgSquare.value || imgPreview.value,
}))

const artSlug = computed(() =>
    (data.value?.name || data.value?.id_string || 'pixel-art')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pixel-art')

function onRemixClick() {
  if (!isOwner.value) track('art_remix', {source: 'art'})
}

const download = (type: string) => {
  track('export', {format: type, source: 'art'})
  let url: string | undefined = ''
  let ext: string = 'png'
  if (type === 'pdf') {
    url = `${config.public.api}/coloring/files/art-preview/${data.value!.id_string}.pdf`
    ext = 'pdf'
  } else if (type === 'preview') {
    url = imgPreview.value
  } else if (type === 'square') {
    url = imgSquare.value
  } else if (type === 'original') {
    url = imgOriginal.value
  } else if (type === 'gif') {
    url = gifUrl.value
    ext = 'gif'
  } else {
    const editorData = sharedPage2EditorData(data.value!)
    if (type === 'json') {
      url = editorDataToJSON(editorData)
      ext = 'json'
    } else if (type === 'svg') {
      url = editorDataToSVG(editorData)
      ext = 'svg'
    }
  }
  if (url) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.download = `[simplepixelart.com]${data.value!.id_string}.${ext}`;
    a.click();
    // Revoking right after click() can cancel the download in Firefox/Safari.
    if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

const formattedDate = computed(() =>
    data.value?.updated ? new Date(data.value.updated).toLocaleDateString(locale.value, {year: 'numeric', month: 'short', day: 'numeric'}) : ''
)

const maxDim = computed(() => Math.max(data.value?.width || 1, data.value?.height || 1))

interface PngSize { scale: number; w: number; h: number; label: string }

const pngSizes = computed<PngSize[]>(() => {
  const w = data.value?.width || 0, h = data.value?.height || 0
  if (!w || !h) return []
  const seen = new Set<number>()
  const out: PngSize[] = []
  const push = (scale: number) => {
    scale = Math.max(1, Math.round(scale))
    if (seen.has(scale)) return
    seen.add(scale)
    const ow = w * scale, oh = h * scale
    out.push({scale, w: ow, h: oh, label: ow === oh ? `${ow}²` : `${ow}×${oh}`})
  }
  for (const target of [1024, 512, 256]) push(target / maxDim.value)
  push(1)
  return out.sort((a, b) => b.scale - a.scale)
})

const dlScale = ref<number | null>(null)

// The export studio frames the piece for sharing; it gets the original PNG at
// 1x (fetched as a blob, so the canvas stays exportable).
const showStudio = ref(false)
async function artCanvas(): Promise<HTMLCanvasElement> {
  const w = data.value?.width || 1, h = data.value?.height || 1
  const bitmap = await createImageBitmap(await (await fetch(imgOriginal.value!)).blob())
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(bitmap, 0, 0, w, h)
  return c
}

async function downloadPngSize(size: PngSize) {
  if (dlScale.value !== null || !imgOriginal.value) return
  track('export', {format: 'png', size: size.w, source: 'art'})
  dlScale.value = size.scale
  try {
    const srcUrl = URL.createObjectURL(await (await fetch(imgOriginal.value)).blob())
    const img = new Image()
    img.src = srcUrl
    await img.decode()
    const c = document.createElement('canvas')
    c.width = size.w
    c.height = size.h
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, 0, 0, size.w, size.h)
    URL.revokeObjectURL(srcUrl)
    const blob: Blob | null = await new Promise(res => c.toBlob(res, 'image/png'))
    if (!blob) throw new Error('toBlob failed')
    const outUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = outUrl
    a.download = `${artSlug.value}-${size.w}x${size.h}.png`
    a.click()
    URL.revokeObjectURL(outUrl)
  } catch (e) {
    // Falls back to opening the original, but the sized file never came.
    track('export_failed', {format: 'png', source: 'art', reason: failReason(e), message: failMessage(e)})
    window.open(imgOriginal.value, '_blank')
  } finally {
    dlScale.value = null
  }
}

const PREVIEW_SIZES = ['original', 32, 64, 128, 256, 'full'] as const
type PreviewSize = 'full' | 'original' | number
// Fit to view by default: the piece fills the stage whatever its size.
const previewSize = ref<PreviewSize>('full')

const previewSizeLabel = (s: PreviewSize) =>
    s === 'full' ? t('p_art_id_string.fitToView')
        : s === 'original' ? t('p_art_id_string.originalSize', {w: data.value?.width, h: data.value?.height})
            : `${s}px`

const previewSizeShort = computed(() =>
    previewSize.value === 'full' ? t('p_art_id_string.fit')
        : previewSize.value === 'original' ? '1:1'
            : `${previewSize.value}px`)

/** Bead and coordinate views both need real pixels rather than the server PNG,
 *  and both are sized by how big one cell is rather than by the whole image. */
const beadView = ref(false)
const coordView = ref(false)
// Animations are drawn frame by frame; the bead/coordinate views only know
// the flattened grid, so they stay off for them.
const pixelView = computed(() => !isAnimatedArt.value && !view3d.value && (beadView.value || coordView.value))

/* 3D views for art made for them: a 64×64 skin as a figure, a 16/32 px
   texture as a block. A piece that saved one as its preview (meta.preview,
   e.g. a skin base and its copies) opens in it. */
const VIEW_3D = ['mc-skin', 'mc-block'] as const
const view3dModes = computed(() => {
  const d = data.value
  if (!d || isAnimatedArt.value) return []
  return VIEW_3D.filter(id => PREVIEW_MODES.find(m => m.id === id)!.fits(d))
})
const view3d = ref<'mc-skin' | 'mc-block' | null>(null)
watch(view3dModes, (modes) => {
  const want = (data.value?.meta as any)?.preview?.mode
  view3d.value = modes.includes(want) ? want : null
}, {immediate: true})
const view3dOpts = computed(() => ({...PREVIEW_DEFAULTS, ...((data.value?.meta as any)?.preview || {})}))

const pixelCount = computed(() => (data.value as any)?.pixel_count
    ?? Object.keys(data.value?.map_numbers || {}).length)

// The grid the pixel views draw, fetched the first time one is turned on.
const mapNumbers = ref<Record<string, number> | null>(null)
watch(() => pixelView.value || !!view3d.value, async (on) => {
  if (!on || mapNumbers.value || !data.value) return
  try {
    const full = await useNativeFetch<SharedPage>(`/coloring/shared-pages/${data.value.id_string}/`)
    mapNumbers.value = full.map_numbers || {}
  } catch {
    beadView.value = false
    coordView.value = false
    view3d.value = null
  }
}, {immediate: true})

// The figure is drawn from the art's own pixels, at their own size.
const art3d = ref<HTMLCanvasElement | null>(null)
watch([view3d, () => mapNumbers.value], () => {
  if (!view3d.value || !mapNumbers.value || !data.value || typeof document === 'undefined') return
  const d = data.value
  const c = document.createElement('canvas')
  c.width = d.width
  c.height = d.height
  const x = c.getContext('2d')!
  for (const [k, ci] of Object.entries(mapNumbers.value)) {
    const col = d.colors?.[ci as number]
    if (!col) continue
    const [px, py] = k.split('_').map(Number)
    x.fillStyle = col
    x.fillRect(px!, py!, 1, 1)
  }
  art3d.value = c
})

const CELL_SIZES = [8, 12, 16, 24, 32, 48] as const
/** Below this "63,63" stops being readable at any font size that fits. */
const COORD_MIN_CELL = 24
const cellSize = ref(16)

const viewLabel = computed(() =>
    view3d.value ? t('p_art_id_string.view_' + view3d.value)
    : !pixelView.value ? t('common.pixels')
        : beadView.value && coordView.value ? t('p_art_id_string.beadsXy')
        : beadView.value ? t('p_art_id_string.beads')
            : coordView.value ? t('p_art_id_string.coords')
                : t('common.pixels'))

watch(coordView, (on) => {
  // Turning labels on at 8px a cell would draw nothing legible, which reads as
  // a broken toggle. Zoom to where they can be read instead.
  if (on && cellSize.value < COORD_MIN_CELL) cellSize.value = COORD_MIN_CELL
})

const previewStyle = computed(() => {
  const w = data.value?.width || 1, h = data.value?.height || 1
  const s = previewSize.value
  if (s === 'full') return {}
  if (s === 'original') return {width: `${w}px`, height: `${h}px`}
  const scale = (s as number) / Math.max(w, h)
  return {width: `${Math.round(w * scale)}px`, height: `${Math.round(h * scale)}px`}
})

/** Playback controls under an animation: the player exposes its state. */
const player = ref<any>(null)
const ANIM_SPEEDS = [0.25, 0.5, 1, 2] as const
const showAnimCtl = computed(() => animPlayable.value && !pixelView.value)

/** What sits behind the art. Effects on transparency read very differently on
 *  light and dark game scenes, so let the viewer check both. */
const STAGE_BGS = ['dots', 'light', 'dark'] as const
const stageBg = ref<typeof STAGE_BGS[number]>('dots')

function onAnimKey(e: KeyboardEvent) {
  if (!showAnimCtl.value || !player.value) return
  const el = e.target instanceof HTMLElement ? e.target : null
  if (el?.closest('input, textarea, select, [contenteditable="true"]')) return
  if (e.key === ' ' && !el?.closest('button, a')) player.value.toggle()
  else if (e.key === 'ArrowLeft') player.value.step(-1)
  else if (e.key === 'ArrowRight') player.value.step(1)
  else return
  e.preventDefault()
}

onMounted(() => window.addEventListener('keydown', onAnimKey))
onUnmounted(() => window.removeEventListener('keydown', onAnimKey))

// The common grid sizes, so every artwork links on to the size galleries.
const OTHER_SIZES = ['8x8', '16x16', '24x24', '32x32', '64x64']
const otherSizes = computed(() => OTHER_SIZES.filter(sz => sz !== `${data.value?.width}x${data.value?.height}`))
</script>

<template>
  <div v-if="pending" class="page art-state">
    <div class="skeleton skeleton-square art-state-skeleton"/>
    <p class="art-state-caption">{{ $t('p_art_id_string.loadingPixelArt') }}</p>
  </div>

  <div v-else-if="error || !data" class="page empty-state">
    <span class="empty-state-icon icon icon-search" aria-hidden="true"/>
    <h1 class="empty-state-title art-not-found-title">{{ $t('p_art_id_string.artworkNotFound') }}</h1>
    <p class="empty-state-body" v-html="$t('p_art_id_string.thisPixelArtCouldnTBe')"/>
    <NuxtLinkLocale to="/arts" class="btn primary empty-state-action">{{ $t('common.browseGallery') }}</NuxtLinkLocale>
  </div>

  <ToolLayout
      v-else
        :title="data.name || $t('p_art_id_string.whPixelArt', {w: data.width, h: data.height})"
        title-tag="h1"
    >
      <template #head>
        <!-- Moderation sits with Share because it is the same kind of thing: an
             action on this artwork. In the #extra slot it became a direct child
             of the page grid and stretched into a full-width bar under the
             footer, which read as a piece of broken layout. -->
        <div class="art-head-actions">
        <ClientOnly>
          <AdminArtPanel
              v-if="isAdmin"
              :data="data"
              @updated="onAdminUpdate"
              @deleted="onAdminDelete"
          />
        </ClientOnly>
        <button
            type="button"
            class="btn secondary art-like"
            :class="{'is-liked': liked}"
            :aria-pressed="liked"
            :title="liked ? $t('p_art_id_string.unlike') : $t('p_art_id_string.like')"
            @click="toggleLike"
        >
          <span class="icon icon-heart"/>
          <span>{{ likes }}</span>
        </button>
        <TipButton
            v-if="data.user?.username && !isOwner && !data.user?.meta?.is_bot"
            :username="data.user.username"
            :page="data.id_string"
        />
        <SocialSharing :meta="shareBtnMeta" position="right" class="art-tb-share"/>
        </div>
      </template>

    <div class="flat-editor art-editor">
      <div
          class="tm-stage art-stage"
          :class="[`bg-${stageBg}`, {'is-fit': previewSize === 'full' && !pixelView, 'has-anim': showAnimCtl}]"
      >
        <ClientOnly v-if="view3d">
          <div class="art-3d">
            <EditorTurnPreview v-if="art3d" :mode="view3d" :art="() => art3d" :rev="0" :opts="view3dOpts"/>
          </div>
        </ClientOnly>
        <ClientOnly v-else-if="pixelView && mapNumbers">
          <ArtPixelCanvas
              :width="data.width"
              :height="data.height"
              :map-numbers="mapNumbers"
              :colors="data.colors"
              :cell="cellSize"
              :bead="beadView"
              :coords="coordView"
          />
        </ClientOnly>
        <ClientOnly v-else-if="animPlayable">
          <!-- Preview loops even a one-shot: most effects end on an empty
               frame, which left the stage looking broken. The bar's loop
               toggle plays it once. -->
          <AnimatedArt
              ref="player"
              :overlay="false"
              :frames="animation.frames"
              :shared="animation.shared"
              :width="data.width"
              :height="data.height"
              :colors="data.colors"
              :fps="animation.fps"
              :loop="true"
              class="art-img"
              :style="previewStyle"
          />
          <template #fallback>
            <img :src="imgLarge" :alt="mainAlt" class="art-img" :style="previewStyle" :width="data.width" :height="data.height">
          </template>
        </ClientOnly>
        <img
            v-else
            id="mainImg"
            :src="isAnimatedArt ? gifUrl : imgLarge"
            :alt="mainAlt"
            class="art-img"
            :style="previewStyle"
            loading="eager"
            fetchpriority="high"
            :width="data.width"
            :height="data.height"
        >
        <div v-if="isAnimatedArt || isAi" class="art-badges">
          <span v-if="isAi" class="art-anim-badge" :title="$t('common.aiGenerated')">{{ $t('common.aiGenerated') }}</span>
          <span v-if="isAnimatedArt" class="art-anim-badge" :title="$t('common.animatedArtwork')">
            <span class="art-anim-dot" aria-hidden="true"/>
            <span>{{ $t('p_art_id_string.animatedBadge', {n: animFrames}) }}</span>
          </span>
        </div>
        <NuxtLinkLocale
            v-if="data.template_info"
            :to="`/art/${data.template_info.id_string}`"
            class="art-remix-badge"
            :title="$t('p_art_id_string.remixedFromX', {x: data.template_info.name || ''})"
        >
          <span class="icon icon-pen"/>
          <span>{{ $t('p_art_id_string.remix') }}</span>
        </NuxtLinkLocale>
        <div v-else-if="data.template" class="art-remix-badge" :title="$t('p_art_id_string.remixedFromAnotherArtwork')">
          <span class="icon icon-pen"/>
          <span>{{ $t('p_art_id_string.remix') }}</span>
        </div>

        <div class="art-preview-ctl" :class="{'has-anim': showAnimCtl}">
          <div v-if="showAnimCtl && player" class="art-size-pill art-anim-ctl">
            <button type="button" class="art-anim-btn" :title="$t('p_art_id_string.replay')" @click="player.restart()">
              <span class="icon icon-replay"/>
            </button>
            <button type="button" class="art-anim-btn" :title="$t('p_art_id_string.prevFrame')" @click="player.step(-1)">
              <span class="icon icon-skip-previous"/>
            </button>
            <button
                type="button"
                class="art-anim-btn"
                :title="player.playing ? $t('c_AnimatedArt.pause') : $t('c_AnimatedArt.play')"
                @click="player.toggle()"
            >
              <span class="icon" :class="player.playing ? 'icon-pause' : 'icon-play'"/>
            </button>
            <button type="button" class="art-anim-btn" :title="$t('p_art_id_string.nextFrame')" @click="player.step(1)">
              <span class="icon icon-skip-next"/>
            </button>
            <input
                type="range"
                class="art-anim-scrub"
                min="0"
                :max="animation.frames.length - 1"
                :value="player.idx"
                :aria-label="$t('p_art_id_string.frame')"
                @input="player.pause(); player.seek(Number(($event.target as HTMLInputElement).value))"
            >
            <span class="art-anim-count">{{ player.idx + 1 }}/{{ animation.frames.length }}</span>
            <ui-dropdown-menu position="right">
              <button type="button" class="art-anim-btn art-anim-speed" :title="$t('p_art_id_string.speed')">
                {{ player.speed }}×
              </button>
              <template #menu>
                <div class="file-menu">
                  <button v-for="v in ANIM_SPEEDS" :key="v" class="file-menu-item" @click="player.setSpeed(v)">
                    <span class="file-menu-label">
                      <span>{{ v }}×</span>
                      <span v-if="player.speed === v" class="icon icon-check"/>
                    </span>
                  </button>
                </div>
              </template>
            </ui-dropdown-menu>
            <button
                type="button"
                class="art-anim-btn"
                :class="{'is-on': player.looping}"
                :aria-pressed="player.looping"
                :title="$t('p_art_id_string.loop')"
                @click="player.setLooping(!player.looping)"
            >
              <span class="icon icon-repeat"/>
            </button>
          </div>

          <div class="art-preview-pills">
          <ui-dropdown-menu position="right">
            <button class="art-size-pill" :title="$t('p_art_id_string.view')">
              <span class="icon icon-grid"/>
              <span>{{ viewLabel }}</span>
              <span class="icon icon-expand-down" aria-hidden="true"/>
            </button>
            <template #menu>
              <div class="file-menu">
                <template v-if="view3dModes.length">
                <button class="file-menu-item" @click="view3d = null">
                  <span class="file-menu-label">
                    <span>{{ $t('common.pixels') }}</span>
                    <span v-if="!view3d" class="icon icon-check"/>
                  </span>
                </button>
                <button v-for="m in view3dModes" :key="m" class="file-menu-item" @click="view3d = m">
                  <span class="file-menu-label">
                    <span>{{ $t('p_art_id_string.view_' + m) }}</span>
                    <span v-if="view3d === m" class="icon icon-check"/>
                  </span>
                </button>
                <div class="file-menu-sep"/>
                </template>
                <template v-if="!isAnimatedArt && !view3d">
                <button class="file-menu-item" @click="beadView = !beadView">
                  <span class="file-menu-label">
                    <span>{{ $t('p_art_id_string.beads') }}</span>
                    <span v-if="beadView" class="icon icon-check"/>
                  </span>
                </button>
                <button class="file-menu-item" @click="coordView = !coordView">
                  <span class="file-menu-label">
                    <span>{{ $t('p_art_id_string.coordinates') }}</span>
                    <span v-if="coordView" class="icon icon-check"/>
                  </span>
                </button>
                <div class="file-menu-sep"/>
                </template>
                <button v-for="bg in STAGE_BGS" :key="bg" class="file-menu-item" @click="stageBg = bg">
                  <span class="file-menu-label">
                    <span>{{ $t(`p_art_id_string.bg_${bg}`) }}</span>
                    <span v-if="stageBg === bg" class="icon icon-check"/>
                  </span>
                </button>
              </div>
            </template>
          </ui-dropdown-menu>

          <!-- In the bead and coordinate views the useful number is how big one
               cell is, not how wide the whole picture ends up. -->
          <ui-dropdown-menu v-if="pixelView" position="right">
            <button class="art-size-pill" :title="$t('common.cellSize')">
              <span class="icon icon-search"/>
              <span>{{ cellSize }}px</span>
              <span class="icon icon-expand-down" aria-hidden="true"/>
            </button>
            <template #menu>
              <div class="file-menu">
                <button
                    v-for="opt in CELL_SIZES"
                    :key="opt"
                    class="file-menu-item"
                    @click="cellSize = opt"
                >
                  <span class="file-menu-label">
                    <span>{{ $t('p_art_id_string.pxACell', {n: opt}) }}</span>
                    <span v-if="cellSize === opt" class="icon icon-check"/>
                  </span>
                </button>
              </div>
            </template>
          </ui-dropdown-menu>

          <ui-dropdown-menu v-else-if="!view3d" position="right">
            <button class="art-size-pill" :title="$t('p_art_id_string.previewSize')">
              <span class="icon icon-search"/>
              <span>{{ previewSizeShort }}</span>
              <span class="icon icon-expand-down" aria-hidden="true"/>
            </button>
            <template #menu>
              <div class="file-menu">
                <button
                    v-for="opt in PREVIEW_SIZES"
                    :key="String(opt)"
                    class="file-menu-item"
                    @click="previewSize = opt"
                >
                  <span class="file-menu-label">
                    <span>{{ previewSizeLabel(opt) }}</span>
                    <span v-if="previewSize === opt" class="icon icon-check"/>
                  </span>
                </button>
              </div>
            </template>
          </ui-dropdown-menu>
          </div>
        </div>
      </div>
    </div>

    <template #status>
      <p class="editor-foot-hint text-xs text-muted">
        {{ data.width }}×{{ data.height }}px · {{ $t('p_art_id_string.pixelCount', pixelCount, {count: pixelCount}) }}
        <template v-if="data.colors?.length"> · {{ $t('common.nColors', {count: data.colors.length}) }}</template>
        <template v-if="isAnimatedArt"> · {{ $t('p_art_id_string.frameCount', animFrames, {count: animFrames}) }}</template>
      </p>
      <p v-if="formattedDate" class="text-xs text-muted">{{ formattedDate }}</p>
    </template>

    <template #aside>
    <Widget class="art-actions-w">
      <div class="art-actions">
        <NuxtLinkLocale
            :to="`/editor?id=${route.params.id_string}`"
            class="btn"
            :class="{primary: !isOwner}"
            :title="isOwner ? $t('p_art_id_string.editThisPixelArt') : $t('p_art_id_string.remixHint')"
            @click="onRemixClick"
        >
          <span class="icon icon-pen"/>
          <span>{{ isOwner ? $t('common.edit') : $t('p_art_id_string.makeYourOwnVersion') }}</span>
        </NuxtLinkLocale>

        <!-- Staff can change the piece itself, not a copy of it. Beside Remix
             rather than instead of it: a moderator fixing a stray pixel and a
             moderator making their own version are different jobs. -->
        <NuxtLinkLocale
            v-if="isAdmin && !isOwner"
            :to="`/editor?id=${route.params.id_string}&edit=1`"
            class="btn art-act-mod"
            title="Edit this artwork itself — it stays the author's"
            aria-label="Edit this artwork itself"
        >
          <span class="icon icon-pencil"/>
        </NuxtLinkLocale>
      </div>
    </Widget>
    <Widget :title="$t('common.download')">
      <div class="art-dl-list">
        <button
            v-for="s in pngSizes"
            :key="s.scale"
            class="drop-item btn-split"
            :disabled="dlScale !== null"
            @click="downloadPngSize(s)"
        >
          <span>PNG · {{ s.label }}</span>
          <span class="text-muted">{{ dlScale === s.scale ? '…' : `${s.w}×${s.h}` }}</span>
        </button>
        <button class="drop-item btn-split" :disabled="!imgOriginal" @click="showStudio = true">
          <span>PNG · {{ $t('c_ExportStudio.custom') }}</span><span class="text-muted">{{ $t('c_ExportStudio.designHint') }}</span>
        </button>
        <div class="file-menu-sep"/>
        <button class="drop-item btn-split" @click="download('square')">
          <span>{{ $t('p_art_id_string.pngSquare') }}</span><span class="text-muted">1080×1080 · {{ $t('p_art_id_string.dlSocial') }}</span>
        </button>
        <button v-if="isAnimatedArt" class="drop-item btn-split" @click="download('gif')">
          <span>{{ $t('p_art_id_string.animatedGif') }}</span><span class="text-muted">{{ $t('p_art_id_string.frameCount', animFrames, {count: animFrames}) }}</span>
        </button>
        <button class="drop-item btn-split" @click="download('svg')">
          <span>{{ $t('p_art_id_string.svg') }}</span><span class="text-muted">{{ $t('p_art_id_string.dlVector') }}</span>
        </button>
        <button class="drop-item btn-split" @click="download('pdf')">
          <span>{{ $t('p_art_id_string.pdf') }}</span><span class="text-muted">{{ $t('p_art_id_string.dlPrint') }}</span>
        </button>
        <button class="drop-item btn-split" @click="download('json')">
          <span>{{ $t('p_art_id_string.json') }}</span><span class="text-muted">{{ $t('p_art_id_string.dlSource') }}</span>
        </button>
      </div>
    </Widget>
    <ExportStudio
        v-if="showStudio && data"
        source="art"
        :get-art="artCanvas"
        :width="data.width"
        :height="data.height"
        :colors="data.colors || []"
        :title="data.name"
        :author="data.user?.username"
        :slug="artSlug"
        @close="showStudio = false"
    />
    <Widget :title="$t('p_art_id_string.meta')">
      <dl class="art-meta-side">
        <div v-if="data.user" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.creator') }}</dt>
          <dd class="art-meta-creator">
            <NuxtLinkLocale :to="`/creator/${data.user.username}`" class="art-meta-link">@{{ data.user.username }}</NuxtLinkLocale>
            <CreatorBadges :badges="data.creator_badges"/>
          </dd>
        </div>
        <div v-if="creatorLinks.length" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.creatorLinks') }}</dt>
          <dd class="art-meta-links">
            <a
                v-for="l in creatorLinks"
                :key="l.key"
                :href="l.url"
                target="_blank"
                :rel="data.creator_links?.follow ? 'noopener' : 'nofollow ugc noopener'"
                class="art-meta-link"
            >{{ l.label }}</a>
          </dd>
        </div>
        <div v-if="isAi" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.madeWith') }}</dt>
          <dd>{{ $t('common.ai') }}</dd>
        </div>
        <div v-if="data.template_info" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.remixedFrom') }}</dt>
          <dd>
            <NuxtLinkLocale :to="`/art/${data.template_info.id_string}`" class="art-meta-link">{{ data.template_info.name || $t('common.untitled') }}</NuxtLinkLocale>
            <template v-if="data.template_info.username">
              · <NuxtLinkLocale :to="`/creator/${data.template_info.username}`" class="art-meta-link">@{{ data.template_info.username }}</NuxtLinkLocale>
            </template>
          </dd>
        </div>
        <div class="art-meta-row">
          <dt>{{ $t('common.size') }}</dt>
          <dd><NuxtLinkLocale :to="`/arts/size-${data.width}x${data.height}`" class="art-meta-link">{{ data.width }}×{{ data.height }}</NuxtLinkLocale></dd>
        </div>
        <div class="art-meta-row art-meta-row-tags">
          <dt>{{ $t('p_art_id_string.otherSizes') }}</dt>
          <dd class="art-meta-tags">
            <NuxtLinkLocale
                v-for="sz in otherSizes"
                :key="sz"
                :to="`/arts/size-${sz}`"
                class="art-meta-link"
            >{{ sz.replace('x', '×') }}</NuxtLinkLocale>
          </dd>
        </div>
        <div class="art-meta-row">
          <dt>{{ $t('common.pixels') }}</dt>
          <dd>{{ pixelCount }}</dd>
        </div>
        <div v-if="data.colors?.length" class="art-meta-row">
          <dt>{{ $t('common.colors') }}</dt>
          <dd>{{ data.colors.length }}</dd>
        </div>
        <div class="art-meta-row">
          <dt>{{ $t('p_upload.license') }}</dt>
          <dd>
            <a v-if="license.url" :href="license.url" target="_blank" rel="license noopener" class="art-meta-link">{{ $t(`p_upload.license_${license.key}`) }}</a>
            <template v-else>{{ $t(`p_upload.license_${license.key}`) }}</template>
          </dd>
        </div>
        <div v-if="source" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.source') }}</dt>
          <dd><a :href="source.url" target="_blank" rel="noopener" class="art-meta-link">{{ source.name }} ↗</a></dd>
        </div>
        <div v-if="creditLine" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.credit') }}</dt>
          <dd><button type="button" class="art-meta-link art-credit-btn" @click="copyCredit">{{ $t('p_art_id_string.copyCredit') }}</button></dd>
        </div>
        <div v-if="data.remixes" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.remixes') }}</dt>
          <dd>{{ data.remixes }}</dd>
        </div>
        <div v-if="views" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.views') }}</dt>
          <dd>{{ views }}</dd>
        </div>
        <div v-if="formattedDate" class="art-meta-row">
          <dt>{{ $t('p_art_id_string.updated') }}</dt>
          <dd>{{ formattedDate }}</dd>
        </div>
        <div v-if="data?.taxonomies && data.taxonomies.length" class="art-meta-row art-meta-row-tags">
          <dt>{{ $t('common.tags') }}</dt>
          <dd class="art-meta-tags">
            <NuxtLinkLocale
                v-for="t in data.taxonomies"
                :key="t.id_string"
                :to="`/arts/${t.id_string}`"
                class="art-meta-link"
            >{{ t.title }}</NuxtLinkLocale>
          </dd>
        </div>
        <div v-if="data.collections?.length" class="art-meta-row art-meta-row-tags">
          <dt>{{ $t('p_art_id_string.collections') }}</dt>
          <dd class="art-meta-tags">
            <NuxtLinkLocale
                v-for="c in data.collections"
                :key="c.id_string"
                :to="`/collections/${c.id_string}`"
                class="art-meta-link"
            >{{ c.name || $t('common.untitled') }}</NuxtLinkLocale>
          </dd>
        </div>
        <div v-if="data.tilesets?.length" class="art-meta-row art-meta-row-tags">
          <dt>{{ $t('p_art_id_string.tilesets') }}</dt>
          <dd class="art-meta-tags">
            <NuxtLinkLocale
                v-for="ts in data.tilesets"
                :key="ts.id_string"
                :to="`/tilesets/${ts.id_string}`"
                class="art-meta-link"
            >{{ ts.name || $t('common.untitled') }}</NuxtLinkLocale>
          </dd>
        </div>
      </dl>
    </Widget>
    <Widget :title="$t('common.palette')">
      <div class="art-palette">
        <NuxtLinkLocale
            v-for="item in data.colors" :key="item"
            class="art-swatch"
            :to="`/arts/color-${item.toUpperCase().replace('#', '')}`"
            rel="nofollow"
            :style="{'--swatch': item}"
            :title="$t('p_art_id_string.colorXFindSimilar', {x: item.toUpperCase()})"
        >
          <span class="art-swatch-color"/>
          <span class="art-swatch-hex">{{ item.toUpperCase() }}</span>
        </NuxtLinkLocale>
      </div>
      <p class="art-palette-links">
        <NuxtLinkLocale v-if="data?.palette_slug" :to="`/palettes/${data.palette_slug}`">
          {{ $t('p_art_id_string.viewThisPalette') }}
        </NuxtLinkLocale>
        <span v-if="data?.palette_slug" aria-hidden="true"> · </span>
        <NuxtLinkLocale to="/palettes">{{ $t('p_art_id_string.browseColorPalettes') }}</NuxtLinkLocale>
      </p>
    </Widget>
      <!-- A short write-up from the piece's own data (size, colours, palette,
           tags, remixes), so every art page says something of its own
           beyond the creator's one-line description. -->
      <Widget :title="$t('common.description')">
        <p v-if="data.desc" class="art-desc">{{ data.desc }}</p>
        <div class="art-about">
          <p>
            {{ $t('p_art_id_string.aboutLead', {name: data.name || $t('p_art_id_string.aboutUntitled'), size: `${data.width}×${data.height}`, pixels: $t('p_art_id_string.pixelCount', pixelCount, {count: pixelCount})}) }}
            <i18n-t v-if="data.palette_slug && paletteName" keypath="p_art_id_string.aboutColorsPalette" tag="span">
              <template #colors>{{ $t('p_art_id_string.colorCount', data.colors?.length || 0, {count: data.colors?.length || 0}) }}</template>
              <template #palette><NuxtLinkLocale :to="`/palettes/${data.palette_slug}`">{{ paletteName }}</NuxtLinkLocale></template>
            </i18n-t>
            <template v-else-if="data.colors?.length">{{ $t('p_art_id_string.aboutColors', {colors: $t('p_art_id_string.colorCount', data.colors.length, {count: data.colors.length})}) }}</template>
          </p>
          <p v-if="data.user?.username || data.taxonomies?.length">
            <template v-if="data.user?.username">
              {{ data.remixes
                ? $t('p_art_id_string.aboutByRemixed', {creator: data.user.username, count: data.remixes}, data.remixes)
                : $t('p_art_id_string.aboutBy', {creator: data.user.username}) }}{{ ' ' }}
            </template>
            <i18n-t v-if="data.taxonomies?.length" keypath="p_art_id_string.aboutTags" tag="span">
              <template #tags><template v-for="(tg, i) in data.taxonomies.slice(0, 5)" :key="tg.id_string"><template v-if="i">{{ locale === 'ja' || locale === 'zh' ? '、' : ', ' }}</template><NuxtLinkLocale :to="`/arts/${tg.id_string}`">{{ tg.title }}</NuxtLinkLocale></template></template>
            </i18n-t>{{ ' ' }}
            <i18n-t v-if="data.taxonomies?.length" keypath="p_art_id_string.aboutMore" tag="span">
              <template #link><NuxtLinkLocale :to="`/arts/${data.taxonomies[0].id_string}`">{{ $t('p_arts_id_string.xPixelArt', {x: data.taxonomies[0].title}) }}</NuxtLinkLocale></template>
            </i18n-t>
          </p>
          <i18n-t keypath="p_art_id_string.aboutRemix" tag="p">
            <template #link><NuxtLinkLocale :to="`/editor?id=${route.params.id_string}`" rel="nofollow" @click="onRemixClick">{{ $t('p_art_id_string.makeYourOwnVersion') }}</NuxtLinkLocale></template>
          </i18n-t>
        </div>
      </Widget>

      <Widget :title="$t('p_art_id_string.relatedArtworks')">
        <template #ctl>
          <NuxtLinkLocale to="/arts" class="widget-ctl-btn">
            <span class="widget-ctl-name">{{ $t('p_art_id_string.browseAll') }}</span><span class="icon icon-angle-right"/>
          </NuxtLinkLocale>
        </template>
        <item-list :limit="6" exact-limit/>
        <!-- Remix points at ?id= (noindex); this is the crawlable way into
             the maker from every art page. -->
        <p class="art-maker-link text-xs">
          <NuxtLinkLocale to="/editor">{{ $t('common.makerLink') }}</NuxtLinkLocale>
        </p>
      </Widget>

      <Widget>
        <p class="art-report">
          <a :href="reportMailto" class="art-report-link">{{ $t('p_art_id_string.report') }}</a>
          <span aria-hidden="true">·</span>
          <NuxtLinkLocale to="/dmca">{{ $t('common.dmca') }}</NuxtLinkLocale>
          <span aria-hidden="true">·</span>
          <NuxtLinkLocale to="/guidelines">{{ $t('common.guidelines') }}</NuxtLinkLocale>
        </p>
      </Widget>

    </template>

  </ToolLayout>
</template>

<style scoped>
.art-about {
  display: grid;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--muted);
}

.art-desc + .art-about {
  margin-top: var(--space-3);
}

.art-about p {
  margin: 0;
}

.art-about a {
  color: var(--foreground);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.art-maker-link {
  margin-top: var(--space-3);
}

/* An h1 for the outline, still drawn like every other empty-state title. */
.art-not-found-title {
  font-family: inherit;
  font-variation-settings: normal;
}

.art-head-actions {
  /* The rail's "Make your own version" height, so both bands read as one. */
  --art-ctl-h: calc(var(--space-4) * 3.2);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: auto;
}

/* Admin, Like, Tip and Share are one row of controls: one height, whatever
   padding each brings from its own component. */
.art-head-actions :deep(.admin-trigger),
.art-head-actions :deep(.btn) {
  height: var(--art-ctl-h);
  padding-top: 0;
  padding-bottom: 0;
  justify-content: center;
  white-space: nowrap;
}

/* Share sits inside a dropdown wrapper whose inline box added a few pixels
   and pushed the button off the row's line. */
.art-head-actions :deep(.art-tb-share),
.art-head-actions :deep(.art-tb-share .dropdown-trigger-wrap) {
  display: flex;
}

.art-head-actions :deep(.btn .icon),
.art-head-actions :deep(.admin-trigger .icon) {
  width: var(--icon-md);
  height: var(--icon-md);
}

:deep(.tool-main > .widget-head > .title) {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* A phone has no room for both on one line: the title takes the first, and
   the controls fill the second edge to edge, lined up with the title's
   left edge, rather than huddling on the right. */
@media (max-width: 767px) {
  :deep(.tool-main > .widget-head) {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
  }

  .art-head-actions {
    margin-left: 0;
  }

  .art-head-actions > :deep(*) {
    flex: 1 1 auto;
  }

  .art-head-actions :deep(.art-tb-share .dropdown-trigger-wrap),
  .art-head-actions :deep(.share-trigger) {
    width: 100%;
  }

  /* Four labelled controls are wider than a phone: the two whose icon says
     enough drop their words (the button keeps its aria-label). */
  .art-head-actions :deep(.admin-trigger > span:last-child),
  .art-head-actions :deep(.share-trigger > span:not(.icon)) {
    display: none;
  }
}

/* With the rail beside it, the title bar and the rail's first box (Edit)
   are one band: both exactly the top bar's height, so their bottom edges
   meet in one line. */
@media (min-width: 1280px) {
  :deep(.tool-main > .widget-head) {
    flex-wrap: nowrap;
    height: var(--bar-h);
    padding-top: 0;
    padding-bottom: 0;
  }

  .art-actions-w :deep(.widget-body) {
    display: flex;
    align-items: center;
    height: calc(var(--bar-h) - 1px);
    padding-top: 0;
    padding-bottom: 0;
  }

  .art-actions-w .art-actions {
    flex: 1;
  }
}

.art-like {
  font-variant-numeric: tabular-nums;
}

.art-like.is-liked {
  color: var(--danger);
  border-color: color-mix(in oklab, var(--danger) 45%, var(--border));
}

.art-credit-btn {
  padding: 0;
  background: none;
  border: 0;
  font: inherit;
  cursor: pointer;
}


.art-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-5);
  padding: 3rem var(--space-4);
}

.art-state-skeleton {
  width: 100%;
  max-width: 360px;
}

.art-state-caption {
  color: var(--muted);
  font-size: var(--text-sm);
}

.art-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

/* Reads as the moderator action it is, next to the button everyone gets. */
.art-act-mod {
  border-color: var(--primary);
  color: var(--primary);
}

/* Icon only, so it takes its own width and leaves the row to the main
   action beside it. */
.art-actions .art-act-mod {
  flex: 0 0 auto;
  padding-left: var(--space-3);
  padding-right: var(--space-3);
}

.art-remix-badge {
  position: absolute;
  top: var(--space-3);
  left: var(--space-3);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: var(--space-1) 9px var(--space-1) var(--space-2);
  font-size: var(--text-2xs);
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--primary-foreground);
  background: var(--primary-fill);
  border-radius: var(--radius-pill);
}

.art-remix-badge .icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
}

/* Labels over the preview's corner: AI-drawn, animated. */
.art-badges {
  position: absolute;
  top: var(--space-3);
  right: var(--space-3);
  display: flex;
  gap: var(--space-2);
}

.art-anim-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) 9px;
  font-size: var(--text-2xs);
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: #fff;
  background: rgba(0, 0, 0, 0.6);
  border-radius: var(--radius-pill);
}

.art-anim-dot {
  width: 7px;
  height: 7px;
  border-radius: var(--radius-pill);
  background: #4ade80;
  animation: artAnimPulse 1.2s ease-in-out infinite;
}

@keyframes artAnimPulse {
  0%, 100% { opacity: 0.4; }
  50% { opacity: 1; }
}

.art-desc {
  font-size: var(--text-sm);
}

.art-dl-list {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.art-dl-list .drop-item {
  padding: 6px 0;
  font-size: var(--text-xs);
  background: transparent;
  border: 0;
  text-align: left;
  cursor: pointer;
}

.art-dl-list .btn-split {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.art-dl-list .text-muted {
  color: var(--muted);
  font-size: var(--text-2xs);
  font-variant-numeric: tabular-nums;
}

@media (hover: hover) and (pointer: fine) {
  .art-dl-list .drop-item:not(:disabled):hover { color: var(--primary); }
}

.art-palette {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(52px, 1fr));
  gap: var(--space-1);
}

.art-palette-links {
  margin-top: var(--space-2);
  font-size: var(--text-2xs);
  color: var(--muted);
}

.art-swatch {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
}

.art-swatch-color {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  background: var(--swatch);
  border-radius: calc(var(--radius-sm) - 2px);
  border: 1px solid var(--border);
}

.art-swatch-hex {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: var(--text-2xs);
  font-weight: 600;
  text-align: center;
  color: var(--muted);
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
}

@media (hover: hover) and (pointer: fine) {
  .art-swatch:hover .art-swatch-hex {
    color: var(--foreground);
  }
}

/* One row as tall as the editor's foot bar, filling the widget body. The
   foot's 35px counts its own top rule; here the rule above belongs to the
   widget before, so one pixel less lines the two rules up. */
.art-report {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-height: calc(var(--foot-h) - 1px);
  margin: calc(var(--space-2) * -1);
  padding: var(--space-1) var(--space-2);
  font-size: var(--text-xs);
  color: var(--muted);
}

.art-report a {
  color: var(--foreground);
  border-bottom: 1px dotted color-mix(in oklab, var(--muted) 60%, transparent);
}

.art-report .art-report-link {
  color: var(--secondary);
}

@media (hover: hover) and (pointer: fine) {
  .art-report a:hover {
    color: var(--primary);
  }
}

.art-meta-row-tags { align-items: flex-start; }

.art-meta-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 3px var(--space-2);
}

.art-meta-tags .art-meta-link { color: var(--primary); font-weight: 600; }


/* Labels wrap under a long handle rather than squeezing it. */
.art-meta-links { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-1) var(--space-3); }
.art-meta-links .art-meta-link { color: var(--primary); font-weight: 600; }
.art-meta-creator {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-1);
}
</style>
