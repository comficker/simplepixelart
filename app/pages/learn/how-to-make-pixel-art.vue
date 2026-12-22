<script setup lang="ts">
const {locale, defaultLocale} = useI18n()

const PAGE_URL = 'https://simplepixelart.com/learn/how-to-make-pixel-art'
const IMG = '/images/learn/how-to-make-pixel-art'
// "how to make pixel art" and "pixel art tutorial" (GSC 90d to 19/12/2026:
// position 40 and 46) lead the title.
const TITLE = "How to Make Pixel Art: Step-by-Step Tutorial"
const DESC = 'How to make pixel art in 7 steps: pick a tiny canvas, limit your colors, then silhouette, outline, flat colors and details. A beginner pixel art tutorial with a real 18×18 sprite.'

const steps = [
  {name: 'Pick a tiny canvas', text: 'Start on 16×16 or smaller: every pixel is a clear decision and you finish a sprite in under an hour, before you lose motivation.'},
  {name: 'Limit your palette', text: 'Pick 4 to 8 colors before drawing, as short ramps of 2–3 shades per material. Use a very dark neutral for outlines instead of pure black.'},
  {name: 'Block in the silhouette', text: 'Fill the whole shape with one color and check at 1× zoom that it reads as a single flat shape.'},
  {name: 'Add the outline', text: 'Draw the outline on top, avoiding doubles on diagonals and keeping the steps of curves even (3-2-1, not 3-1-2).'},
  {name: 'Flat colors', text: 'Fill each area with its base color, still without shading, and remove areas too small to read.'},
  {name: 'Details and shading', text: 'Add a few details; when shading, pick one light source and use 2–3 hue-shifted tones per color. Avoid pillow shading and banding.'},
  {name: 'Export without blur', text: 'Save as PNG and scale up by whole numbers (2×, 3×, 4×) with nearest-neighbor scaling.'},
]

const faq = [
  {q: 'Is pixel art hard to learn?', a: 'The basics are among the easiest in digital art: there are no brushes, pressure or blending, only a grid and a few colors. Most beginners draw a readable 16×16 sprite on day one. What takes practice is reading shapes at small sizes and choosing colors, and that comes from finishing many small pieces.'},
  {q: 'What size should a beginner use for pixel art?', a: '16×16. It is big enough for a face and a pose, small enough to finish in under an hour. Drop to 8×8 for icons and items; move to 32×32 once 16×16 sprites feel easy.'},
  {q: 'How many colors should pixel art have?', a: 'For a 16×16 sprite, 4 to 8 colors including the outline. For 32×32, 8 to 16. Count the colors when you are done: if two shades sit next to each other and you can barely tell them apart, merge them.'},
  {q: 'Do I need a drawing tablet to make pixel art?', a: 'No. Pixel art is placed pixel by pixel, so a mouse works as well as a pen; many pixel artists prefer a mouse for precise single clicks. A tablet helps for sketching big shapes on larger canvases, not for the detail work.'},
  {q: 'How long does it take to make pixel art?', a: 'A simple 16×16 item takes 15–30 minutes, a 16×16 character 30–60 minutes, a shaded 32×32 character 1–3 hours and a 64×64 piece or small scene an afternoon or more. Animation multiplies that by the number of frames.'},
  {q: 'Should pixel art outlines be black?', a: 'Not pure black on colorful sprites. A very dark neutral like #171717 or a dark shade of the fill color looks cleaner. Pure black works for strict retro palettes such as Game Boy or for high-contrast UI icons.'},
  {q: 'Why does my pixel art look blurry when I upload it?', a: 'Something scaled it with smoothing, or by a fractional amount. Export a PNG at a whole-number scale (4× or 8× for sharing) yourself, so the site or app does not resize it; JPG adds color noise on top.'},
  {q: 'Can I turn a photo into pixel art?', a: 'Yes, as a starting point. Run it through an image to pixel art converter at a small size, then redraw the outline and reduce the colors by hand. Converted art without cleanup almost always looks noisy.'},
]

// Written in English only: the other locales point Google back here rather
// than serving the same English text under /ja/, /ko/ and so on.
const translated = computed(() => locale.value === defaultLocale)

useCustomSeoMeta({
  title: TITLE,
  description: DESC,
  keywords: 'how to make pixel art, pixel art tutorial, how to do pixel art, pixel art for beginners, pixel art shading, how to draw pixel art, pixel art steps, beginner pixel art',
  canonical: PAGE_URL,
  robots: () => translated.value ? 'index, follow' : 'noindex, follow',
  ogType: 'article',
  ogImage: `https://simplepixelart.com${IMG}/cover-1000x420.png`,
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Article',
            headline: TITLE,
            description: DESC,
            image: `https://simplepixelart.com${IMG}/cover-1000x420.png`,
            datePublished: '2026-11-03',
            dateModified: '2026-12-22',
            mainEntityOfPage: PAGE_URL,
            publisher: {'@type': 'Organization', name: 'SimplePixelArt.com', url: 'https://simplepixelart.com/'},
          },
          {
            '@type': 'HowTo',
            name: 'How to make pixel art',
            description: DESC,
            image: `https://simplepixelart.com${IMG}/steps.png`,
            totalTime: 'PT1H',
            tool: [{'@type': 'HowToTool', name: 'SimplePixelArt editor (free, browser-based)'}],
            step: steps.map((s, i) => ({'@type': 'HowToStep', position: i + 1, name: s.name, text: s.text, url: `${PAGE_URL}#step-${i + 1}`})),
          },
          {
            '@type': 'FAQPage',
            mainEntity: faq.map(f => ({'@type': 'Question', name: f.q, acceptedAnswer: {'@type': 'Answer', text: f.a}})),
          },
        ],
      }),
    },
  ],
})
</script>

<template>
  <article class="page prose learn">
    <p class="page-meta">Pixel art tutorial</p>
    <h1>How to make pixel art: a step-by-step tutorial</h1>
    <p>
      Most people who try pixel art for the first time open a 256×256 canvas, pick 40 colors and give up an hour
      later. The trick is the opposite: start smaller than feels reasonable and use fewer colors than feels possible.
    </p>
    <p>
      This pixel art tutorial walks through how to make pixel art in seven steps, shown on an 18×18 cat. It works
      the same for characters, items and icons, and every step can be done in a free online editor.
    </p>
    <figure>
      <img :src="`${IMG}/steps.png`" alt="Four steps of a pixel art cat: silhouette, outline, flat colors, details" width="1014" height="316">
    </figure>
    <p>
      <NuxtLinkLocale to="/editor?new=true" class="btn primary">Open the editor and follow along</NuxtLinkLocale>
    </p>

    <h2>What pixel art is, in one paragraph</h2>
    <p>
      Pixel art is an image drawn one pixel at a time on a small grid, with a fixed, short list of colors, then
      shown enlarged so each pixel is a visible square. It started as a hardware limit (the NES drew each sprite
      with 3 colors on an 8×8 tile grid) and stayed as a style because it reads well at small sizes and is quick to
      draw. You don't need to know how to draw to start: if you can count squares on graph paper, you can make
      pixel art. The difference from normal digital painting is that every pixel is placed on purpose, so the whole
      skill is deciding <em>which</em> pixel goes where.
    </p>

    <h2 id="step-1">1. Pick a tiny canvas</h2>
    <p>Small canvases are easier, not harder. Every pixel is a clear decision and you finish before you lose motivation.</p>
    <ul>
      <li><NuxtLinkLocale to="/arts/size-8x8"><strong>8×8</strong></NuxtLinkLocale> — icons, tiny items, coins</li>
      <li><NuxtLinkLocale to="/arts/size-16x16"><strong>16×16</strong></NuxtLinkLocale> — classic game characters, tiles</li>
      <li><NuxtLinkLocale to="/arts/size-32x32"><strong>24×24 – 32×32</strong></NuxtLinkLocale> — characters with more detail, portraits</li>
      <li><NuxtLinkLocale to="/arts/size-64x64"><strong>64×64</strong></NuxtLinkLocale> — big sprites, small scenes</li>
    </ul>
    <p>If you're unsure, take 16×16. The cat above is 18×18 because its tail needed two more columns.</p>

    <h3>What size should pixel art be?</h3>
    <p>
      Size decides how much detail you can show, how many colors make sense and how long a piece takes. These are
      typical numbers for one character or object, drawn by someone in their first few months:
    </p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Canvas</th><th scope="col">Good for</th><th scope="col">Colors</th><th scope="col">Time to finish</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">8×8</th><td>Icons, coins, hearts, bullets</td><td>2–4</td><td>10–20 min</td></tr>
          <tr><th scope="row">16×16</th><td>Game characters, items, tiles, emoji-style faces</td><td>4–8</td><td>30–60 min</td></tr>
          <tr><th scope="row">32×32</th><td>Shaded characters with outfits, avatars, portraits</td><td>8–16</td><td>1–3 h</td></tr>
          <tr><th scope="row">64×64</th><td>Bosses, detailed portraits, small scenes</td><td>16–32</td><td>4–10 h</td></tr>
          <tr><th scope="row">128×128 and up</th><td>Full scenes and illustrations</td><td>32+</td><td>a day or more</td></tr>
        </tbody>
      </table>
    </div>
    <p>
      Doubling the side length means four times as many pixels, so a 32×32 sprite is not twice the work of a
      16×16 one but closer to four times. That is why big canvases are where beginners quit. If you want a
      chunky retro look, see <NuxtLink to="/8-bit-pixel-art">8-bit pixel art</NuxtLink>; for a printable or
      on-screen grid to plan on, use the <NuxtLink to="/pixel-art-grid">pixel art grid</NuxtLink>.
    </p>

    <h2 id="step-2">2. Limit your palette</h2>
    <p>
      Pick 4 to 8 colors before you draw a single pixel. A limited palette forces the image to read clearly and
      keeps colors consistent across sprites.
    </p>
    <figure>
      <img :src="`${IMG}/palette.png`" alt="The six colors used for the pixel art cat" width="520" height="120">
    </figure>
    <p>
      The cat uses six: a near-black outline, the orange body, a cream belly, and three tiny accents (peach, pink,
      white) that only cover eleven pixels together. If you don't want to build a palette yourself, borrow one from
      the <NuxtLinkLocale to="/palettes">pixel art palette library</NuxtLinkLocale>: PICO-8 (16 colors), Endesga 32
      and Sweetie 16 are popular starting points.
    </p>
    <p>
      Don't use pure black for outlines on colorful sprites. A very dark neutral (here <code>#171717</code>) looks
      cleaner, and on soft styles a dark version of the body color looks even better.
    </p>

    <h3>How many colors to use</h3>
    <p>
      A useful way to count: one outline color, plus a short ramp (2–4 shades from dark to light) for each
      material such as skin, hair, cloth or metal. A 16×16 character with skin, hair and a shirt at two shades each
      lands at 7 colors.
    </p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Sprite size</th><th scope="col">Total colors</th><th scope="col">Shades per material</th><th scope="col">Palette to borrow</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">8×8</th><td>2–4</td><td>1–2</td><td>Game Boy (4)</td></tr>
          <tr><th scope="row">16×16</th><td>4–8</td><td>2–3</td><td>PICO-8 (16), use part of it</td></tr>
          <tr><th scope="row">32×32</th><td>8–16</td><td>3–4</td><td>Sweetie 16, PICO-8</td></tr>
          <tr><th scope="row">64×64</th><td>16–32</td><td>4–5</td><td>Endesga 32</td></tr>
        </tbody>
      </table>
    </div>
    <p>
      Borrowing a 16- or 32-color palette doesn't mean using all of it on one sprite. Pick the few you need; the rest
      keep the next sprite in the same family.
    </p>

    <h3>Build a color ramp with hue shifting</h3>
    <p>
      A ramp is the set of shades you shade one material with. The beginner version is one color made darker and
      lighter, which looks grey and muddy. The better version also moves the hue: shadows turn toward blue or
      purple, highlights toward yellow. For an orange fur ramp, that could be a dark red-brown shadow, the orange
      base and a pale yellow-orange highlight, instead of dark orange, orange and light orange. Keep the steps
      between shades about the same size so the ramp reads as one material.
    </p>

    <h2 id="step-3">3. Block in the silhouette</h2>
    <p>
      Fill the whole shape with one color. No outline, no details. You're only checking one thing:
      <strong>is it recognizable as a single flat shape?</strong>
    </p>
    <p>
      If the silhouette doesn't read, no amount of shading will fix it later. Squint at it, or zoom out to 1×. For
      the cat, the two ear bumps and the tail are what make it read as a cat, so they stick out clearly.
    </p>
    <h3>Check readability at 1× zoom</h3>
    <p>
      You draw zoomed in at 20× or more, but people see the sprite at 1× to 4×. Keep a small preview at real size
      open while you work, or zoom out every few minutes. Exaggerate what defines the object: bigger ears, a longer
      tail, a sword a pixel thicker than realistic. Separate parts that would merge, such as an arm in front of the
      body, by moving them apart in the pose rather than by adding outlines later.
    </p>

    <h2 id="step-4">4. Add the outline</h2>
    <p>Draw the outline on top of the silhouette. Two rules keep it clean:</p>
    <ul>
      <li>
        <strong>Avoid "doubles"</strong>: in a diagonal line, each step should touch the next only at a corner. An
        L-shaped clump of three pixels makes the line look thick and jagged.
      </li>
      <li><strong>Keep steps even</strong>: a curve made of steps like 3-2-1-1 looks smooth; 3-1-2-1 looks wobbly.</li>
    </ul>
    <p>
      Inner lines (the eyes, the mouth) come in this step too. On a small sprite a single pixel is a face feature,
      so place them carefully. Here the eyes are two short dashes and the nose is one pixel.
    </p>

    <h3>How to draw clean pixel art lines and curves</h3>
    <p>
      Straight lines look cleanest at angles where every step has the same length: 1:1 (45°), 2:1, 3:1 and so on.
      A 2:1 line goes two pixels across, one up, two across, one up. A line that mixes 2-pixel and 3-pixel steps at
      random looks broken. For curves, let the step length change gradually: long flat steps at the top of a circle,
      shrinking to single pixels at 45°, then growing again. A 16×16 circle drawn as 4-2-1-1-1-1-2-4 per quarter reads
      as round; random step lengths read as a potato.
    </p>
    <h3>Outline color and selective outlining</h3>
    <p>
      One dark outline all the way around is the safest choice for game sprites, because it keeps them visible on
      any background. On larger pieces, many artists use <strong>selective outlining</strong>: the outline takes a
      darker shade of the color it touches, and gets lighter or disappears on the lit side. That softens the sprite
      without losing its edge. Try it after you're comfortable with a plain outline, not before.
    </p>

    <h2 id="step-5">5. Flat colors</h2>
    <p>
      Now fill each area with its base color: body orange, belly cream. Still no shading. This is where you check
      that the colors work together and that areas are big enough to read.
    </p>
    <p>Small areas (1–2 pixels wide) often become noise. If a stripe or a patch doesn't read at 1×, remove it or make it bigger.</p>
    <p>
      The fill (bucket) tool does most of this step in a few clicks, as long as the outline is closed: a single gap
      at a diagonal and the color leaks into the background. Put flat colors on their own layer if you want to
      change them later without touching the outline.
    </p>

    <h2 id="step-6">6. Details and shading</h2>
    <p>
      Last, add the small things that make it feel alive: pink inside the ears, a hint of paws, a highlight. On a
      sprite this small, <strong>fewer details are better</strong>. The cat has no real shading at all, just color
      areas, and it still reads well as a game icon.
    </p>
    <p>When you do shade bigger sprites:</p>
    <ul>
      <li>Pick one light source (top-left is the classic choice) and stick to it.</li>
      <li>Use 2–3 tones per color: base, shadow, highlight.</li>
      <li>
        Shift the hue a little, not just the brightness: shadows slightly cooler or more saturated, highlights
        slightly warmer. It looks far less muddy than plain darker/lighter versions.
      </li>
    </ul>

    <h3>Pixel art shading for beginners: one light, three tones</h3>
    <p>
      Think of the sprite as simple 3D shapes: a ball for the head, a cylinder for the body. With light from the top
      left, the bottom-right side of each shape gets the shadow tone, a small patch near the top left gets the
      highlight, and the rest stays the base color. On a 16×16 sprite the shadow is often a single pixel-wide band
      and the highlight 1–3 pixels. Add a darker shadow under the chin, under the arms and where the character meets
      the ground; those contact shadows do more for depth than any amount of gradient.
    </p>
    <h3>Pillow shading and how to avoid it</h3>
    <p>
      Pillow shading is dark around every edge and light in the middle, following the outline instead of the light.
      It makes everything look like a puffy cushion and is the most common beginner shading mistake. The fix is to
      decide where the light comes from first, then shade only the sides facing away from it. The lit edge should
      stay base color or even get the highlight.
    </p>
    <h3>Banding</h3>
    <p>
      Banding happens when shades run in parallel stripes of equal width that follow the outline, so the eye sees
      the steps instead of a form. Vary the width of each shade band, and don't let two bands start and end on the
      same pixel rows.
    </p>
    <h3>Dithering</h3>
    <p>
      Dithering mixes two colors in a checkerboard or pattern to fake a third shade or a soft transition. It is
      useful for large surfaces like skies and stone at 64×64 and up, and for strict palettes like Game Boy. On a
      16×16 sprite it mostly turns into noise, so skip it there.
    </p>
    <h3>Anti-aliasing, used sparingly</h3>
    <p>
      Anti-aliasing places an in-between color at the corners of a jagged step so a curve looks smoother. Use one
      or two pixels on the inside of long curves on bigger sprites. Don't anti-alias the outer edge of a game sprite:
      the in-between color was picked for one background and looks wrong on every other.
    </p>

    <h2 id="step-7">7. Export without blur</h2>
    <p>
      Pixel art is drawn at 1× and scaled up with <strong>nearest-neighbor</strong> scaling, in whole numbers (2×,
      3×, 4×…). Any smoothing turns crisp pixels into mush:
    </p>
    <figure>
      <img :src="`${IMG}/scaling.png`" alt="The same sprite scaled with smoothing and with nearest-neighbor" width="450" height="260">
    </figure>
    <ul>
      <li>Save as <strong>PNG</strong>, never JPG, which adds color noise.</li>
      <li>Scale by whole numbers only. 2.5× makes some pixels wider than others.</li>
      <li>In game engines, turn off texture filtering (Godot: Default Texture Filter = Nearest; Unity: Filter Mode = Point).</li>
      <li>The <NuxtLink to="/pixel-art-resizer">pixel art resizer</NuxtLink> scales a PNG 2× to 16× this way, and reads an already-enlarged screenshot back to 1×.</li>
    </ul>
    <h3>Which size to export for where</h3>
    <p>
      For a game, export at 1× and let the engine scale it. For social posts and forums, scale up yourself so the
      site doesn't resize it with smoothing: a 16×16 sprite at 32× is 512×512, a 32×32 sprite at 16× is the same.
      For an animation, export a GIF; for a game animation, a sprite sheet with all frames in one PNG.
    </p>

    <h2>Common pixel art mistakes and how to fix them</h2>
    <p>Most beginner pixel art goes wrong in the same few ways. Check a finished piece against this list:</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Mistake</th><th scope="col">What it looks like</th><th scope="col">Fix</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Canvas too big</th><td>Half-finished 128×128 piece, lots of empty detail</td><td>Start again at 16×16 or 32×32 and finish it</td></tr>
          <tr><th scope="row">Too many colors</th><td>Near-identical shades side by side, muddy look</td><td>Merge shades you can't tell apart; aim for 4–8 at 16×16</td></tr>
          <tr><th scope="row">Doubles and jaggies</th><td>Thick, stair-stepped diagonal lines</td><td>Remove the inner corner pixel of each L-shaped clump</td></tr>
          <tr><th scope="row">Uneven curves</th><td>Wobbly circles, lumpy heads</td><td>Make step lengths shrink and grow in order (4-2-1-1)</td></tr>
          <tr><th scope="row">Pillow shading</th><td>Dark edges all round, light center</td><td>Choose one light direction and shade only the far side</td></tr>
          <tr><th scope="row">Banding</th><td>Parallel stripes of shades following the outline</td><td>Vary band widths and offset where they start</td></tr>
          <tr><th scope="row">Noise</th><td>Single stray pixels of random colors</td><td>Every lone pixel must be an eye, a highlight or a detail; delete the rest</td></tr>
          <tr><th scope="row">Low contrast</th><td>Sprite disappears on the background</td><td>Darker outline, bigger gap between base and shadow values</td></tr>
          <tr><th scope="row">Blurry export</th><td>Soft, fuzzy edges after upload</td><td>PNG, whole-number scale, nearest-neighbor</td></tr>
        </tbody>
      </table>
    </div>
    <p>
      A quick test for value contrast: take a screenshot and turn it greyscale. If the shadow and base look the same
      grey, the shadow needs to be darker, whatever its hue.
    </p>

    <h2>Tools</h2>
    <p>
      You don't need anything expensive. Aseprite is the standard paid tool, and LibreSprite is a free fork of an
      older version. Piskel and Lospec's editor run in the browser, and so does the
      <NuxtLinkLocale to="/editor">pixel art editor on this site</NuxtLinkLocale>, with palettes, a grid and
      nearest-neighbor export built in. Any of these will do. The workflow matters more than the tool.
      To start from a photo instead of a blank grid, run it through the
      <NuxtLinkLocale to="/converter">image to pixel art converter</NuxtLinkLocale> and clean up the result by hand.
    </p>
    <h3>Following this tutorial in the SimplePixelArt editor</h3>
    <p>Each step above maps to a few tools in the editor, which runs in the browser with no sign-up:</p>
    <ul>
      <li><strong>Canvas size:</strong> set width and height from 1 to 128 pixels, and resize later if the sprite needs more room.</li>
      <li><strong>Palette:</strong> load any palette from the <NuxtLink to="/palettes">palette library</NuxtLink> or add your own colors; editing a color in the palette's edit mode recolors every pixel that uses it, handy for testing a darker outline.</li>
      <li><strong>Silhouette and flat colors:</strong> brush and fill (bucket) tools, with a color picker to grab a color back from the canvas.</li>
      <li><strong>Symmetry:</strong> horizontal and vertical mirror draw both halves of a front-facing character at once.</li>
      <li><strong>Layers:</strong> keep outline, flat colors and shading apart so you can redo one without the others.</li>
      <li><strong>Animation:</strong> frames with onion skin, when you want the sprite to move.</li>
      <li><strong>Export:</strong> PNG, SVG, animated GIF and a sprite sheet, all without smoothing.</li>
    </ul>

    <h2>Next step: animate your pixel art</h2>
    <p>
      Once a still sprite works, animation is the same skill repeated. Start with a 2-frame idle: copy the frame and
      move the head and body down one pixel, then play it back at 300–400 ms per frame. Next try a 4-frame walk
      cycle at about 150 ms per frame. Onion skin shows the previous and next frame faded, so the parts that shouldn't
      move stay on the same pixels. The <NuxtLink to="/pixel-art-animation-maker">pixel art animation maker</NuxtLink>
      opens with frames ready, and the <NuxtLink to="/sprite-maker">sprite maker</NuxtLink> covers sprite sheets and
      game engine export.
    </p>

    <h2>Practice ideas</h2>
    <p>
      The fastest way to improve is many small finished sprites, not one big unfinished one. A few to try, each in
      16×16 with at most 8 colors:
    </p>
    <ol>
      <li>A potion bottle (simple shape, good for practicing highlights)</li>
      <li>A slime (silhouette practice)</li>
      <li>A sword (diagonal lines without doubles)</li>
      <li>A cat or a frog (readable face in a few pixels)</li>
      <li>A heart, coin and key set (consistent palette across items)</li>
    </ol>
    <h3>A one-week plan for pixel art beginners</h3>
    <p>
      Twenty to thirty minutes a day is enough. Day 1: three 8×8 icons with 3 colors each. Day 2: a 16×16 slime
      and a potion, flat colors only. Day 3: the sword, focusing on clean diagonals. Day 4: a 16×16 face, placing
      single pixels for eyes and mouth. Day 5: shade yesterday's sprites with one light source. Day 6: redraw your
      day-2 sprites with a borrowed palette. Day 7: put five sprites side by side and fix whichever one looks out of
      place. Keep every result; comparing week one with week four is the best motivation there is.
    </p>
    <p>
      For more, browse <NuxtLinkLocale to="/ideas">pixel art ideas</NuxtLinkLocale> by theme or start with
      <NuxtLinkLocale to="/easy-pixel-art">easy pixel art</NuxtLinkLocale>, and look at how others place single
      pixels for eyes and highlights.
    </p>

    <QnA :items="faq" title="Pixel art for beginners: FAQ"/>

    <p>
      <NuxtLinkLocale to="/editor?new=true" class="btn primary">Start drawing</NuxtLinkLocale>
    </p>
  </article>
</template>

<style scoped>
/* The figures are already nearest-neighbor upscales. Never stretch them past
   their own size (that is where pixels would blur); when a narrow column
   shrinks them, smooth scaling keeps pixels even and the labels legible,
   where `pixelated` at a fractional ratio made both jagged. */
.learn figure img {
  width: auto;
  max-width: 100%;
  height: auto;
}
</style>
