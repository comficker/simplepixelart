<script setup lang="ts">
import {imageToCells} from '~/helper/pixel/reconstruct'

// English only for now (like /sprite-maker): locale copies point their
// canonical here and links into it are plain NuxtLink.
type Cell = [number, number, number] | null

const SCALES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16]
// Past this the "pixels" are just a photo; the converter is the right tool.
const MAX_NATIVE = 256

const fileInput = ref<HTMLInputElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const dragging = ref(false)
const cells = ref<Cell[][]>([])
const detected = ref(1)
const srcSize = ref({w: 0, h: 0})
const fileName = ref('pixel-art')
const scale = ref(8)
const error = ref('')

const w = computed(() => cells.value[0]?.length || 0)
const h = computed(() => cells.value.length)
const out = computed(() => ({w: w.value * scale.value, h: h.value * scale.value}))

function openFileDialog() {
  fileInput.value?.click()
}

function onFileSelect(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) loadFile(f)
}

function onDrop(e: DragEvent) {
  dragging.value = false
  const f = e.dataTransfer?.files?.[0]
  if (f && f.type.startsWith('image/')) loadFile(f)
}

/** Every pixel of a small image as a cell -- for art that is already 1x. */
function rawCells(img: HTMLImageElement): Cell[][] {
  const cv = document.createElement('canvas')
  cv.width = img.naturalWidth
  cv.height = img.naturalHeight
  const ctx = cv.getContext('2d', {willReadFrequently: true})!
  ctx.drawImage(img, 0, 0)
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data
  return Array.from({length: cv.height}, (_, y) => Array.from({length: cv.width}, (_, x) => {
    const i = (y * cv.width + x) * 4
    return d[i + 3]! < 128 ? null : [d[i]!, d[i + 1]!, d[i + 2]!] as Cell
  }))
}

function loadFile(file: File) {
  error.value = ''
  fileName.value = file.name.replace(/\.[^.]+$/, '') || 'pixel-art'
  const reader = new FileReader()
  reader.onload = async (e) => {
    const url = e.target?.result as string
    const img = new Image()
    img.onload = async () => {
      srcSize.value = {w: img.naturalWidth, h: img.naturalHeight}
      const nat = await imageToCells(url).catch(() => null)
      if (nat && nat.scale > 1 && nat.cells.length) {
        cells.value = nat.cells
        detected.value = nat.scale
      } else if (Math.max(img.naturalWidth, img.naturalHeight) <= MAX_NATIVE) {
        cells.value = rawCells(img)
        detected.value = 1
      } else {
        cells.value = []
        error.value = 'This image does not look like pixel art — no pixel grid was found. Use the image to pixel art converter to pixelate it first.'
        return
      }
      // Land on a scale that gives a usable size, about 512px across.
      const fit = Math.max(1, Math.floor(512 / Math.max(w.value, h.value)))
      scale.value = SCALES.filter(s => s <= fit).pop() || 1
      draw()
    }
    img.src = url
  }
  reader.readAsDataURL(file)
}

function draw() {
  const cv = canvas.value
  if (!cv || !w.value) return
  cv.width = out.value.w
  cv.height = out.value.h
  const ctx = cv.getContext('2d')!
  ctx.clearRect(0, 0, cv.width, cv.height)
  const s = scale.value
  for (let y = 0; y < h.value; y++) {
    for (let x = 0; x < w.value; x++) {
      const c = cells.value[y]![x]
      if (!c) continue
      ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`
      ctx.fillRect(x * s, y * s, s, s)
    }
  }
}

function download() {
  const cv = canvas.value
  if (!cv) return
  cv.toBlob(blob => {
    if (!blob) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${fileName.value}-${out.value.w}x${out.value.h}.png`
    a.click()
    track('tool_export', {placement: 'resizer', format: 'png'})
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }, 'image/png')
}

watch(scale, () => nextTick(draw))

const steps = [
  {name: 'Upload the image', text: 'Drag a PNG, GIF, JPG or WebP onto the box above, or click it to browse. Nothing is uploaded; the file is read in your browser.'},
  {name: 'Check the source size', text: 'The Source panel shows the file size in pixels and, if the art was already enlarged, the factor it found and the real pixel size it read back.'},
  {name: 'Pick a scale', text: 'Choose 1× for the true pixel size or 2× to 16× to enlarge it. The line under the scale buttons shows the exact output size before you download.'},
  {name: 'Download the PNG', text: 'Save the result as a PNG named after your file and its new size, for example knight-256x256.png. Transparent pixels stay transparent.'},
]

const faq = [
  {q: 'How do I upscale pixel art without blur?', a: 'Scale by a whole number with nearest-neighbor sampling, so every pixel becomes a clean square block. Upload the image here, pick 2× to 16× and download the PNG. Smooth resizing in photo editors averages neighboring pixels, which is what makes pixel art blurry.'},
  {q: 'Can I shrink an upscaled image back to its real size?', a: 'Yes. When you upload pixel art that was already enlarged — a screenshot, an 8× export, even a JPEG with grid lines — the resizer finds the original pixel grid and reads it back cell for cell. Choose 1× to download it at its true resolution.'},
  {q: 'Why only whole-number scales?', a: 'At 1.5× some pixels would have to become one screen pixel and others two, so the art looks uneven. Whole numbers keep every pixel the same size, which is how pixel art is meant to be shown.'},
  {q: 'What is the largest size I can make?', a: 'Up to 16× the pixel art’s own size. A 32×32 sprite becomes 512×512 at 16×; a 128×128 piece becomes 2048×2048.'},
  {q: 'Does it keep transparency?', a: 'Yes. Transparent pixels stay transparent in the PNG you download, so sprites keep working on any background.'},
  {q: 'Is my image uploaded anywhere?', a: 'No. Detection and resizing run in your browser; the image never leaves your device.'},
  {q: 'Why was my image rejected as not pixel art?', a: 'No pixel grid was found and the image is larger than 256 pixels on its longest side, so it is treated as a photo or a painting. Pixelate it with the image to pixel art converter first, then resize the result here.'},
  {q: 'Can I resize an animated GIF?', a: 'Only one frame of a GIF is read here. To keep every frame, open the GIF in the GIF to sprite sheet converter, which reads enlarged GIFs back to real pixels too, and export a sheet or a new GIF from there.'},
  {q: 'How do I make pixel art bigger in Photoshop?', a: 'Open Image › Image Size, set the width to a whole multiple of the current width (200%, 300%, 400%) and set Resample to Nearest Neighbor (hard edges). Any other resample method blends the pixels.'},
]

useCustomSeoMeta({
  untranslated: true,
  title: 'Pixel Art Resizer — Upscale Without Blur',
  description: 'Free pixel art resizer: upscale pixel art 2× to 16× with nearest-neighbor scaling, or shrink an enlarged image back to its real pixels. PNG out, nothing uploaded.',
  keywords: 'pixel art resizer, upscale pixel art, resize pixel art without blur, pixel art scaler, nearest neighbor resize, pixel art upscaler',
  canonical: 'https://simplepixelart.com/pixel-art-resizer',
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebApplication',
          name: 'Pixel Art Resizer',
          url: 'https://simplepixelart.com/pixel-art-resizer',
          applicationCategory: 'GraphicsApplication',
          operatingSystem: 'Any (browser-based)',
          offers: {'@type': 'Offer', price: '0', priceCurrency: 'USD'},
        },
        {
          '@type': 'HowTo',
          name: 'How to resize pixel art without blur',
          step: steps.map(s => ({'@type': 'HowToStep', name: s.name, text: s.text})),
        },
        {
          '@type': 'FAQPage',
          mainEntity: faq.map(f => ({'@type': 'Question', name: f.q, acceptedAnswer: {'@type': 'Answer', text: f.a}})),
        },
      ],
    }),
  }],
})
</script>

<template>
  <ToolLayout>
    <div class="editor-body flat-editor">
      <div class="canvas-col">
        <Widget label title="Pixel art resizer">
          <template #ctl>
            <button v-if="w" class="widget-ctl-btn" @click="openFileDialog">
              <span class="icon icon-image"/>
              <span>Change image</span>
            </button>
          </template>
          <div
              class="rs-stage"
              :class="{'is-dragging': dragging}"
              @dragover.prevent="dragging = true"
              @dragleave.self="dragging = false"
              @drop.prevent="onDrop"
          >
            <canvas v-show="w" ref="canvas" class="rs-canvas"/>
            <div v-if="!w" class="dropzone" @click="openFileDialog">
              <span class="icon icon-upload dropzone-icon"/>
              <p class="dropzone-title">Click or drop pixel art here</p>
              <p class="dropzone-hint">{{ error || 'PNG, GIF, JPG or WebP' }}</p>
              <button class="btn primary" @click.stop="openFileDialog">Choose file</button>
            </div>
          </div>
        </Widget>
        <div v-if="w" class="tool-actions">
          <button class="btn primary block" @click="download">
            <span class="icon icon-download"/>
            <span>Download {{ out.w }}×{{ out.h }} PNG</span>
          </button>
        </div>
      </div>

      <div class="editor-sidebar">
        <Widget label title="Scale">
          <div class="settings-row">
            <label v-for="s in SCALES" :key="s" class="pill" :class="{active: scale === s}">
              <input v-model="scale" type="radio" :value="s">
              <span>{{ s }}×</span>
            </label>
          </div>
          <p v-if="w" class="tool-note">
            {{ w }}×{{ h }} pixel art → {{ out.w }}×{{ out.h }}px
          </p>
        </Widget>
        <Widget v-if="w" label title="Source">
          <p class="tool-note">
            {{ srcSize.w }}×{{ srcSize.h }}px image<template v-if="detected > 1">, already enlarged {{ detected }}× — read back to its {{ w }}×{{ h }} pixels</template>.
          </p>
        </Widget>
      </div>
    </div>

    <input ref="fileInput" type="file" accept="image/*" class="hidden" @change="onFileSelect">

    <template #status>
      <p class="editor-foot-hint text-xs text-muted">
        {{ w ? `${w}×${h} → ${out.w}×${out.h}px at ${scale}×` : 'No image yet — drop one to resize' }}
      </p>
    </template>

    <template #doc>
      <h1>Pixel Art Resizer — Upscale Pixel Art Without Blur</h1>
      <p>Resize pixel art the way it is meant to be scaled: every pixel turns into a clean square, with no blur and no smudged edges. Upload a sprite, pick 2× to 16× and download a crisp PNG. Already-enlarged pixel art is read back to its real pixels first, so you can also shrink a screenshot to 1×.</p>

      <h2>How to resize pixel art</h2>
      <ol>
        <li v-for="s in steps" :key="s.name"><strong>{{ s.name }}.</strong> {{ s.text }}</li>
      </ol>
      <p>The tool picks a starting scale for you: the largest whole number that keeps the result at or under about 512 pixels across. A 16×16 icon opens at 16× (256×256), a 32×32 sprite at 16× (512×512) and a 100×60 scene at 5× (500×300). Change it with one click; the preview redraws straight away.</p>

      <h2>Why pixel art goes blurry</h2>
      <p>Photo editors and most websites resize with bilinear or bicubic filtering, which blends each pixel with its neighbors. That is right for photos and wrong for pixel art, where the hard edge between two colors is the whole point. Nearest-neighbor scaling copies each pixel into an N×N block instead, so a 16×16 sprite at 8× is a perfect 128×128 image.</p>

      <h3>Nearest neighbor vs bilinear vs bicubic</h3>
      <p>Every resize has to invent pixels that were not there. The method decides how:</p>
      <div class="prose-table">
        <table>
          <thead>
            <tr><th scope="col">Method</th><th scope="col">How it fills new pixels</th><th scope="col">Result on pixel art</th><th scope="col">Where you see it</th></tr>
          </thead>
          <tbody>
            <tr><th scope="row">Nearest neighbor</th><td>Copies the closest source pixel, no mixing</td><td>Sharp square pixels at whole-number scales</td><td>This resizer, “Nearest Neighbor” in Photoshop, “None” in GIMP</td></tr>
            <tr><th scope="row">Bilinear</th><td>Averages the 4 nearest pixels</td><td>Soft, blurry edges and new in-between colors</td><td>Default in many browsers, phones and game engines</td></tr>
            <tr><th scope="row">Bicubic</th><td>Weighs the 16 nearest pixels with a curve</td><td>Blur plus light halos along outlines</td><td>Default in Photoshop and most photo apps</td></tr>
            <tr><th scope="row">Pixel-art filters (hqx, xBR)</th><td>Detect edges and round them off</td><td>Smooth curves, but new colors and a changed style</td><td>Emulators and some upscaling sites</td></tr>
            <tr><th scope="row">AI upscalers</th><td>Guess detail from training data</td><td>Invented texture, wobbly lines, lost palette</td><td>Photo enhancement apps</td></tr>
          </tbody>
        </table>
      </div>
      <p>Only nearest neighbor keeps the palette exactly as drawn. After an 8× upscale here, the PNG has the same colors as the original and not one more, which matters if you later load it back into an editor or a game that expects a fixed palette.</p>

      <h3>How to make pixel art not blurry</h3>
      <p>Blur almost always comes from one of three places. The resize step used smoothing: redo it with nearest neighbor. The scale was not a whole number: 2.5× forces some pixels to be 2 screen pixels wide and others 3, so lines look uneven even without blur. Or the image was saved as JPEG: JPEG compression smears color across the hard edges and leaves faint noise around them. Save pixel art as PNG (or GIF for animation) every time, and upscale from the 1× original rather than from an already-enlarged copy.</p>

      <h2>Which scale to pick</h2>
      <p>Pick the scale from the size you need, not the other way round. These are the exact outputs for common canvas sizes:</p>
      <div class="prose-table">
        <table>
          <thead>
            <tr><th scope="col">Pixel art size</th><th scope="col">2×</th><th scope="col">4×</th><th scope="col">8×</th><th scope="col">16×</th></tr>
          </thead>
          <tbody>
            <tr><th scope="row">8×8</th><td>16×16</td><td>32×32</td><td>64×64</td><td>128×128</td></tr>
            <tr><th scope="row">16×16</th><td>32×32</td><td>64×64</td><td>128×128</td><td>256×256</td></tr>
            <tr><th scope="row">32×32</th><td>64×64</td><td>128×128</td><td>256×256</td><td>512×512</td></tr>
            <tr><th scope="row">64×64</th><td>128×128</td><td>256×256</td><td>512×512</td><td>1024×1024</td></tr>
            <tr><th scope="row">128×128</th><td>256×256</td><td>512×512</td><td>1024×1024</td><td>2048×2048</td></tr>
          </tbody>
        </table>
      </div>
      <p>The full list of scales is 1×, 2×, 3×, 4×, 5×, 6×, 8×, 10×, 12× and 16×. If the size you need sits between two of them, take the larger one and let the site or app shrink it to fit, or add transparent padding in an editor; do not resize the PNG again with a smooth filter.</p>

      <h3>Upscaling pixel art for social media and the web</h3>
      <p>Most sites shrink or crop uploads with a smooth filter, so a 32×32 sprite posted at 1× turns into a blurry thumbnail. Upload it large instead: at 16× the same sprite is 512×512, and each art pixel is 16 screen pixels wide, so the site’s own resizing can only soften the edges a little. For a profile picture, 8× to 16× of a 32×32 or 64×64 avatar gives a clean 256 to 1024 pixel square.</p>
      <p>On your own web page you do not need a big file at all. Keep the PNG at 1× and set <code>image-rendering: pixelated</code> in CSS, then give the image a width that is a whole multiple of its real width. The browser then scales it with nearest neighbor itself.</p>

      <h3>Upscaling pixel art for printing</h3>
      <p>Printers want about 300 pixels per inch. A 32×32 piece at 16× is 512 pixels, about 1.7 inches (4.3 cm) at 300 DPI; a 64×64 piece at 16× is 1024 pixels, about 3.4 inches (8.7 cm). For posters, start from the 16× PNG and let the print shop enlarge it with nearest neighbor, or ask for “no smoothing” — at that size each art pixel is already a block of hundreds of printed dots.</p>

      <h3>Scaling pixel art for a game screen</h3>
      <p>Games draw the art at a small base resolution and scale the whole screen by a whole number. Choose a base size that divides your target display evenly:</p>
      <div class="prose-table">
        <table>
          <thead>
            <tr><th scope="col">Base resolution</th><th scope="col">Scale</th><th scope="col">Screen size</th></tr>
          </thead>
          <tbody>
            <tr><th scope="row">320×180</th><td>4× / 6×</td><td>1280×720 / 1920×1080</td></tr>
            <tr><th scope="row">384×216</th><td>5×</td><td>1920×1080</td></tr>
            <tr><th scope="row">480×270</th><td>4×</td><td>1920×1080</td></tr>
            <tr><th scope="row">640×360</th><td>2× / 3×</td><td>1280×720 / 1920×1080</td></tr>
            <tr><th scope="row">256×224</th><td>4×</td><td>1024×896</td></tr>
          </tbody>
        </table>
      </div>
      <p>Inside the game, keep sprites at 1× and let the engine scale them with a point or nearest filter; pre-scaled sprites waste memory and break collision sizes. The resizer is for everything around the game: store screenshots, trailers, press kits and devlog images.</p>

      <h2>Reading back enlarged pixel art</h2>
      <p>Pixel art often travels already enlarged: an 8× export, a screenshot, a JPEG with faint grid lines. The resizer measures the pixel grid in the image and samples one color per cell, so you get the original art back before scaling it again. If an image has no pixel grid at all, it is a photo — turn it into pixel art with the <NuxtLink to="/converter">image to pixel art converter</NuxtLink> first.</p>

      <h3>How the pixel grid is found</h3>
      <p>The resizer tries grid sizes from 2 pixels up, and for each one every possible starting offset, because a screenshot rarely starts exactly on a pixel boundary. For each guess it shrinks the image and enlarges it again; the guess whose round trip changes the fewest edges is the real grid. Each cell then takes the color that covers most of it, weighted toward the middle of the cell, so grid lines and compression noise along the edges are outvoted.</p>
      <p>Two clean-ups happen at the same time. If the art sits on a plain background color that fills the borders of the image, that background becomes transparent. Then any empty rows and columns around the art are trimmed, so a sprite in the middle of a large screenshot comes back at its own size. The Source panel reports what it found, for example “1024×1024px image, already enlarged 8× — read back to its 128×128 pixels”.</p>

      <h3>Shrink pixel art back to 1×</h3>
      <p>Once the grid is read, pick 1× and download: you get the art at its real size, one file pixel per art pixel. This is the version to keep. It is the smallest file, it opens cleanly in any <NuxtLink to="/editor">pixel art editor</NuxtLink>, and you can enlarge it to any other whole scale later without loss. Read-back works for art up to 256 cells on each side; images larger than 1024 pixels are halved before the grid is measured.</p>

      <h3>When the detected size looks wrong</h3>
      <p>Check the pixel count in the Source panel against what you expect. If a 32×32 sprite reads back as 16×16, the art was drawn with 2×2 clusters and the tool treated each cluster as one pixel; the 2× download gives you the 32×32 version. If the count is far too large, the image was resized with smoothing somewhere along the way and the grid is gone. Find an earlier copy, or redraw the damaged area by hand.</p>

      <h2>Resize pixel art in other tools</h2>
      <p>If you already work in an image editor, the setting that matters is the resampling method. Each of these keeps hard edges when the factor is a whole number:</p>
      <div class="prose-table">
        <table>
          <thead>
            <tr><th scope="col">Tool</th><th scope="col">Menu</th><th scope="col">Setting for sharp pixels</th></tr>
          </thead>
          <tbody>
            <tr><th scope="row">Photoshop</th><td>Image › Image Size</td><td>Resample: Nearest Neighbor (hard edges)</td></tr>
            <tr><th scope="row">GIMP</th><td>Image › Scale Image</td><td>Interpolation: None</td></tr>
            <tr><th scope="row">Aseprite</th><td>Sprite › Sprite Size</td><td>Method: Nearest-neighbor</td></tr>
            <tr><th scope="row">Krita</th><td>Image › Scale Image To New Size</td><td>Filter: Nearest Neighbor</td></tr>
            <tr><th scope="row">CSS</th><td>Stylesheet</td><td><code>image-rendering: pixelated</code></td></tr>
          </tbody>
        </table>
      </div>
      <p>Enter the size as a percentage (200%, 400%) rather than typing pixel values, so a rounding slip cannot turn 4× into 3.97×.</p>

      <h2>Common resizing mistakes</h2>
      <ul>
        <li><strong>Upscaling a JPEG.</strong> The compression noise is enlarged with the art. Read it back to 1× here first; the noise is dropped when each cell is reduced to one color.</li>
        <li><strong>Resizing twice.</strong> Every smooth resize blurs a little more. Keep the 1× original and make each size from it.</li>
        <li><strong>Odd scales.</strong> 1.5× or 2.5× makes pixels of two different widths. Stick to whole numbers, and crop or pad to hit an exact size.</li>
        <li><strong>Scaling before editing.</strong> Drawing on an 8× copy means every fix has to be 8×8 pixels. Edit at 1×, enlarge at the end.</li>
        <li><strong>Losing transparency.</strong> Saving the enlarged sprite as JPEG fills the background with white or black. Keep it as PNG.</li>
      </ul>

      <QnA :items="faq"/>

      <h2>More pixel art tools</h2>
      <ul>
        <li><NuxtLink to="/converter">Image to pixel art converter</NuxtLink></li>
        <li><NuxtLink to="/editor">Pixel art editor</NuxtLink></li>
        <li><NuxtLink to="/gif-to-sprite-sheet">GIF to sprite sheet converter</NuxtLink></li>
        <li><NuxtLink to="/minecraft-pixel-art-generator">Minecraft pixel art generator</NuxtLink></li>
        <li><NuxtLink to="/tilesets/slicer">Sprite sheet slicer</NuxtLink></li>
      </ul>
    </template>
  </ToolLayout>
</template>

<style scoped>
.rs-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1 / 1;
  overflow: auto;
  background: var(--background);
}

.rs-stage.is-dragging {
  outline: 2px dashed var(--primary);
  outline-offset: -4px;
}

.rs-canvas {
  max-width: 100%;
  max-height: 100%;
  image-rendering: pixelated;
  background-image: conic-gradient(var(--border) 25%, transparent 0 50%, var(--border) 0 75%, transparent 0);
  background-size: 16px 16px;
}
</style>
