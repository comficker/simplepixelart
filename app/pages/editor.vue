<script setup lang="ts">
const easyArtLink = useEasyArtLink()
// The K3 skin, imported rather than <style src>: three pages sharing one
// <style src> file made the build scope it to one of them, so its rules
// matched nothing on the other two.
import '~/assets/css/k3-editor.css'
const {t, locale} = useI18n()
const localHtml = useLocalHtml()
const store = useEditor()
const route = useRoute()

// The editor's dialogs and the board menu are teleported to <body>, outside
// the .k3-skin tool frame; this class lets k3-editor.css reach them while
// the editor is open (and nowhere else).
onMounted(() => document.documentElement.classList.add('k3-editor'))
onBeforeUnmount(() => document.documentElement.classList.remove('k3-editor'))

// The Windows app starts here with its own manifest (helper/windows-app.ts).
if (route.query.app === 'windows') useHead({link: [{key: 'manifest', rel: 'manifest', href: '/windows.webmanifest'}]})

const editId = computed(() => route.query.id?.toString() || '')
const canonical = computed(() =>
    editId.value
        ? `https://simplepixelart.com/art/${editId.value}`
        : 'https://simplepixelart.com/editor'
)

// One source for the visible how-to/FAQ and their JSON-LD, so /ko gets
// Korean structured data rather than the English copy it used to carry.
const steps = [
  'p_editor.strongPickACanvasSizeStrong',
  'p_editor.stepPalette',
  'p_editor.strongDrawWithTheToolsStrong',
  'p_editor.stepAnimate',
  'p_editor.stepExport',
]
const faq = computed(() => [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => ({
  q: t(i > 6 ? `p_editor_guide.faq${i}q` : `p_editor.faq${i}q`),
  a: t(i > 6 ? `p_editor_guide.faq${i}a` : `p_editor.faq${i}a`),
})))
// The sizes and export formats shown as tables in the guide below.
const sizeRows = ['s8', 's16', 's32', 's64', 's128']
const formatRows = ['fPng', 'fGif', 'fSheet', 'fGame', 'fSvg', 'fJson']
const makes = ['Game', 'Emote', 'Iso', 'Craft', 'Print']
// The status bar: the colour under the pointer, the selection's size.
const hoverHex = computed(() => {
  const c = store.hoverCell
  return c ? store.editorData.colors[store.colorIndexAt(c.x, c.y)] : undefined
})
const selectionSize = computed(() => {
  const b = store.selectionState.bounds
  return b.active ? `${b.maxX - b.minX + 1}×${b.maxY - b.minY + 1}` : ''
})
const shortcuts = ['kBrush', 'kEraser', 'kFill', 'kLine', 'kSelect', 'kPicker', 'kStamp', 'kUndo']
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()

useCustomSeoMeta({
  title: () => t('seo.editor.title'),
  description: () => t('seo.editor.description'),
  keywords: () => t('seo.editor.keywords'),
  canonical: canonical,
  robots: () => editId.value ? 'noindex, follow' : 'index, follow',
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            name: 'SimplePixelArt Pixel Art Maker',
            description: plain(t('seo.editor.description')),
            url: 'https://simplepixelart.com/editor',
            applicationCategory: 'DesignApplication',
            operatingSystem: 'Any (browser-based)',
            offers: {'@type': 'Offer', price: '0', priceCurrency: 'USD'},
            featureList: [
              'Brush and eraser with adjustable size',
              'Flood fill tool',
              'Horizontal and vertical mirror drawing',
              'Multiple layers',
              'Animation frames with onion skin',
              'Undo / redo history',
              'Custom canvas sizes up to 128×128',
              'Custom color palette with global color swap',
              'Export as PNG, animated GIF or sprite sheet',
            ],
            publisher: {'@type': 'Organization', name: 'SimplePixelArt.com', url: 'https://simplepixelart.com/'},
          },
          {
            '@type': 'HowTo',
            name: t('p_editor.howToMakeH'),
            totalTime: 'PT10M',
            tool: [{'@type': 'HowToTool', name: 'SimplePixelArt pixel art maker (web browser)'}],
            step: steps.map((k, i) => {
              const html = t(k)
              const m = html.match(/<strong>(.*?)<\/strong>\s*[—–-]*\s*(.*)/)
              return {'@type': 'HowToStep', position: i + 1, name: plain(m ? m[1] : html), text: plain(m ? m[2] : html)}
            }),
          },
          {
            '@type': 'FAQPage',
            mainEntity: faq.value.map(f => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: {'@type': 'Answer', text: plain(f.a)},
            })),
          },
        ],
      })
    }
  ]
});
</script>

<template>
  <ToolLayout class="k3-skin" agent>
    <template #head><div id="k3-head" class="k3-head"/></template>
    <PXEditor k3/>
    <template #status>
      <p class="editor-foot-hint text-xs text-muted">
        {{ store.editorData.width }}×{{ store.editorData.height }}px ·
        {{ $t('p_editor.nLayers', store.layerCount, {count: store.layerCount}) }} ·
        {{ $t('common.nColors', {count: store.editorData.colors.length}) }}<template v-if="store.isAnimated"> ·
          {{ $t('p_editor.nFrames', {count: store.frameCount}) }}</template><template v-if="store.hoverCell"> ·
          {{ store.hoverCell.x }}, {{ store.hoverCell.y }}<template v-if="hoverHex"> · {{ hoverHex }}</template></template><template v-if="selectionSize"> ·
          {{ $t('common.select') }} {{ selectionSize }}</template>
      </p>
      <span class="text-xs text-muted">{{ $t('common.tool_' + store.currentTool) }}</span>
    </template>

    <template #doc>
      <h1>{{ $te('p_editor.h1', locale) ? $t('p_editor.h1') : $t('p_editor.pixelArtMaker') }}</h1>
      <div class="readme-badges">
        <span class="badge"><span>{{ $t('p_editor.price') }}</span><span class="v ok">{{ $t('p_editor.free') }}</span></span>
        <span class="badge"><span>{{ $t('p_editor.signup') }}</span><span class="v">{{ $t('p_editor.none') }}</span></span>
        <span class="badge"><span>{{ $t('p_editor.runsIn') }}</span><span class="v">{{ $t('p_editor.browser') }}</span></span>
        <span class="badge"><span>{{ $t('p_editor.export') }}</span><span class="v">{{ $t('common.png') }}</span></span>
        <span class="badge"><span>{{ $t('p_editor.canvas') }}</span><span class="v">8×8–128×128</span></span>
      </div>
      <p>
        {{ $t('p_editor.simplepixelartIsAFreeBrowserBased') }} <strong>{{ $t('p_editor.pixelArtMaker2') }}</strong> {{ $t('p_editor.noInstallationAndNoAccountRequired') }} <NuxtLinkLocale :to="easyArtLink">{{ $t('p_editor.easyPixelArt') }}</NuxtLinkLocale> {{ $t('p_editor.onASmallGrid') }} </p>

      <blockquote class="gh-alert gh-tip">
        <p class="gh-alert-title"><span class="icon icon-rocket"/>{{ $t('common.tip') }}</p>
        <p v-html="$t('p_editor.drawOnAnEmptyPartOf')"/>
      </blockquote>

      <h2>{{ $t('p_editor.howToMakeH') }}</h2>
      <ol>
        <li v-for="k in steps" :key="k" v-html="localHtml($t(k))"/>
      </ol>

      <h2>{{ $t('common.features') }}</h2>
      <ul>
        <li v-html="$t('p_editor.strongBrushEraserStrongPaintOr')"/>
        <li v-html="$t('p_editor.strongFillToolStrongFloodFill')"/>
        <li v-html="$t('p_editor.strongMirrorDrawingStrongHorizonta')"/>
        <li v-html="$t('p_editor.strongMultipleLayersStrongSketchOn')"/>
        <li v-html="$t('p_editor.strongUndoRedoStrongFullHistory')"/>
        <li v-html="$t('p_editor.strongCustomCanvasSizesStrongFrom')"/>
        <li v-html="$t('p_editor.strongColorPaletteStrongBuildAnd')"/>
        <li v-html="$t('p_editor.strongExportShareStrongPublishTo')"/>
      </ul>

      <h2>{{ $t('p_editor_guide.sizesH') }}</h2>
      <p>{{ $t('p_editor_guide.sizesIntro') }}</p>
      <div class="prose-table">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ $t('p_editor_guide.thSize') }}</th>
              <th scope="col">{{ $t('p_editor_guide.thUse') }}</th>
              <th scope="col">{{ $t('p_editor_guide.thColors') }}</th>
              <th scope="col">{{ $t('p_editor_guide.thTime') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in sizeRows" :key="r">
              <th scope="row">{{ $t(`p_editor_guide.${r}`) }}</th>
              <td>{{ $t(`p_editor_guide.${r}Use`) }}</td>
              <td>{{ $t(`p_editor_guide.${r}Colors`) }}</td>
              <td>{{ $t(`p_editor_guide.${r}Time`) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-html="localHtml($t('p_editor_guide.sizesNote'))"/>
      <h3>{{ $t('p_editor_guide.s16H') }}</h3>
      <p>{{ $t('p_editor_guide.s16P') }}</p>
      <h3>{{ $t('p_editor_guide.s32H') }}</h3>
      <p>{{ $t('p_editor_guide.s32P') }}</p>
      <h3>{{ $t('p_editor_guide.s64H') }}</h3>
      <p>{{ $t('p_editor_guide.s64P') }}</p>

      <h2>{{ $t('p_editor_guide.toolsH') }}</h2>
      <p>{{ $t('p_editor_guide.toolsIntro') }}</p>
      <h3>{{ $t('p_editor_guide.drawH') }}</h3>
      <p>{{ $t('p_editor_guide.drawP') }}</p>
      <ul>
        <li v-for="k in shortcuts" :key="k" v-html="$t(`p_editor_guide.${k}`)"/>
      </ul>
      <h3>{{ $t('p_editor_guide.layersH') }}</h3>
      <p>{{ $t('p_editor_guide.layersP') }}</p>
      <h3>{{ $t('p_editor_guide.paletteH') }}</h3>
      <p v-html="localHtml($t('p_editor_guide.paletteP'))"/>
      <h3>{{ $t('p_editor_guide.animH') }}</h3>
      <p>{{ $t('p_editor_guide.animP') }}</p>
      <h3>{{ $t('p_editor_guide.exportH') }}</h3>
      <p>{{ $t('p_editor_guide.exportP') }}</p>
      <div class="prose-table">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ $t('p_editor_guide.thFormat') }}</th>
              <th scope="col">{{ $t('p_editor_guide.thFor') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in formatRows" :key="r">
              <th scope="row">{{ $t(`p_editor_guide.${r}`) }}</th>
              <td>{{ $t(`p_editor_guide.${r}For`) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h3>{{ $t('p_editor_guide.boardsH') }}</h3>
      <p>{{ $t('p_editor_guide.boardsP') }}</p>
      <h3>{{ $t('p_editor_guide.importH') }}</h3>
      <p v-html="localHtml($t('p_editor_guide.importP'))"/>
      <h3>{{ $t('p_editor_guide.mobileH') }}</h3>
      <p>{{ $t('p_editor_guide.mobileP') }}</p>

      <h2>{{ $t('p_editor_guide.makeH') }}</h2>
      <p>{{ $t('p_editor_guide.makeIntro') }}</p>
      <template v-for="m in makes" :key="m">
        <h3>{{ $t(`p_editor_guide.m${m}H`) }}</h3>
        <p>{{ $t(`p_editor_guide.m${m}P`) }}</p>
      </template>

      <h2>{{ $t('p_editor_guide.tipsH') }}</h2>
      <ul>
        <li v-for="i in 5" :key="i" v-html="$t(`p_editor_guide.tip${i - 1}`)"/>
      </ul>
      <p v-html="localHtml($t('p_editor_guide.tipsMore'))"/>

      <QnA :items="faq"/>

      <h2>{{ $t('p_editor_guide.relatedH') }}</h2>
      <ul>
        <li><NuxtLinkLocale to="/converter">{{ $t('p_editor_guide.rConverter') }}</NuxtLinkLocale></li>
        <li><NuxtLink to="/sprite-maker">{{ $t('p_editor_guide.rSprite') }}</NuxtLink></li>
        <li><NuxtLink to="/pixel-art-animation-maker">{{ $t('p_editor_guide.rAnim') }}</NuxtLink></li>
        <li><NuxtLink to="/gif-to-sprite-sheet">{{ $t('p_editor_guide.rGif') }}</NuxtLink></li>
        <li><NuxtLinkLocale to="/tilesets/editor">{{ $t('p_editor_guide.rTileset') }}</NuxtLinkLocale></li>
        <li><NuxtLinkLocale to="/palettes">{{ $t('p_editor_guide.rPalettes') }}</NuxtLinkLocale></li>
        <li><NuxtLinkLocale to="/pixel-art-grid">{{ $t('p_editor_guide.rGrid') }}</NuxtLinkLocale></li>
        <li><NuxtLinkLocale to="/8-bit-pixel-art">{{ $t('p_editor_guide.r8bit') }}</NuxtLinkLocale></li>
        <li><NuxtLink to="/learn/how-to-make-pixel-art">{{ $t('p_editor_guide.rLearn') }}</NuxtLink></li>
      </ul>
    </template>
  </ToolLayout>
</template>
