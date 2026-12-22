<script setup lang="ts">
import type {ResponseSharedPage} from '~/types'
const {t, locale} = useI18n()
const isEn = computed(() => locale.value === 'en')
const localHtml = useLocalHtml()
const EASY_SIZES = computed(() => [
  {slug: '8x8', label: '8×8', note: t('p_easy-pixel-art.sizeNote0')},
  {slug: '10x10', label: '10×10', note: t('p_easy-pixel-art.sizeNote1')},
  {slug: '12x12', label: '12×12', note: t('p_easy-pixel-art.sizeNote2')},
  {slug: '13x13', label: '13×13', note: t('p_easy-pixel-art.sizeNote3')},
  {slug: '15x15', label: '15×15', note: t('p_easy-pixel-art.sizeNote4')},
  {slug: '16x16', label: '16×16', note: t('p_easy-pixel-art.sizeNote5')},
])

const steps = computed(() => [
  {
    h: t('p_easy-pixel-art.step0h'),
    p: t('p_easy-pixel-art.step0p'),
  },
  {
    h: t('p_easy-pixel-art.step1h'),
    p: t('p_easy-pixel-art.step1p'),
  },
  {
    h: t('p_easy-pixel-art.step2h'),
    p: t('p_easy-pixel-art.step2p'),
  },
  {
    h: t('p_easy-pixel-art.step3h'),
    p: t('p_easy-pixel-art.step3p'),
  },
])

const EN_FAQ = [
  {
    q: 'What are some easy pixel art ideas?',
    a: '<p>A heart, a strawberry, a cherry, a mushroom, a cat face, a ghost, a star and a small potted plant. Each fits on an 8×8 to 12×12 grid with three or four colors and takes about ten minutes. More by theme in the <a href="/arts/cute">cute pixel art gallery</a> and on the <a href="/ideas">pixel art ideas</a> page.</p>',
  },
  {
    q: 'How many colors should simple pixel art use?',
    a: '<p>Three is enough for most easy pieces: an outline, a main color and a highlight. Add a fourth for shadow once the shape reads well. Pieces under 16×16 rarely need more than five.</p>',
  },
  {
    q: 'What is mini pixel art?',
    a: '<p>Mini or small pixel art is anything on a grid of about 16×16 or less: icons, emoji-style faces, food and tiny animals. The small size is what makes it easy, because every square is a visible decision and there is no room for detail that goes muddy.</p>',
  },
  {
    q: 'How do I make cute pixel art?',
    a: '<p>Make the head big and the body small, put the eyes low and wide apart, and round off the corners by removing single corner pixels. Two pink pixels under the eyes add blush. Soft, light colors with a dark brown outline instead of black look cuter than high-contrast sets.</p>',
  },
  {
    q: 'Is there an easy pixel art grid I can print?',
    a: '<p>Yes. The <a href="/pixel-art-grid">pixel art grid</a> page has blank grids in common sizes, and any piece in the gallery can be opened in the editor to read it square by square. For paper, use 1/4 inch graph paper and treat each square as one pixel.</p>',
  },
]

const faq = computed(() => [
  ...[0, 1, 2, 3, 4, 5].map(i => ({
    q: t(`p_easy-pixel-art.faq${i}q`),
    a: t(`p_easy-pixel-art.faq${i}a`),
  })),
  ...(isEn.value ? EN_FAQ : []),
])

// English-only step-by-step for the long-form guide below; also a HowTo in
// the JSON-LD when the page is in English.
const HEART_STEPS = [
  {name: 'Make an 8×8 canvas', text: 'Open the editor and pick the 8×8 size preset. Zoom in until each square is easy to click.'},
  {name: 'Pick three colors', text: 'Dark red (#8b1a2b) for the outline, red (#e43b44) for the fill and white (#ffffff) for the highlight.'},
  {name: 'Turn on mirror drawing', text: 'Turn on mirror drawing across the vertical middle so every square you place on the left half is copied to the right.'},
  {name: 'Draw the outline', text: 'With the brush in dark red, follow the rows in the table: row 1 columns 2-3, row 2 columns 1 and 4, rows 3 and 4 column 1, row 5 column 2, row 6 column 3, row 7 column 4. The mirror fills in the right half.'},
  {name: 'Fill the inside', text: 'Pick the red and click once inside the outline with the fill bucket. All 22 inside squares fill in one click because the outline is closed.'},
  {name: 'Add the highlight', text: 'Turn mirror drawing off. Place one white square at row 2 column 2 and one at row 3 column 2, the upper left of the heart, so the light reads as coming from one side.'},
  {name: 'Check and export', text: 'Zoom out to 100% to check the shape at real size, then download it as a PNG at 8x or 16x so it stays sharp when shared.'},
]

// Searchers for "easy pixel art" want pieces to copy, not a tool: this
// gallery is the page. Hand-pixelled, most liked first, on grids from 8x8 to
// 16x16 -- the API caps the size from above only, so it is over-fetched and
// the tiny 4x4 and 5x7 doodles are dropped here.
const EASY_MIN = 8
const EASY_SHOWN = 48
const {data: ideas} = await useAuthFetch<ResponseSharedPage>('/coloring/shared-pages/', {
  key: 'easy-pixel-art-ideas',
  query: {status: 'public', width__lt: 17, height__lt: 17, is_ai: 'false', ordering: '-score,-id', page_size: 96},
  transform: (res: ResponseSharedPage) => res?.results ? {
    ...res,
    results: res.results.filter(a => +a.width >= EASY_MIN && +a.height >= EASY_MIN).slice(0, EASY_SHOWN),
  } : res,
})
const artAlt = useArtAlt()
const artImage = useArtImage()

useCustomSeoMeta({
  title: () => t('p_easy-pixel-art.seoTitle'),
  description: () => t('p_easy-pixel-art.seoDescription'),
  keywords: 'easy pixel art, pixel art easy, simple pixel art, pixel art for beginners, easy pixel art ideas, small pixel art, 8x8 pixel art, easy pixel art grid, beginner pixel art',
  canonical: 'https://simplepixelart.com/easy-pixel-art',
  ogType: 'article',
  script: [
    {
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        // The pieces on the page, for image search: each an ImageObject
        // with its own page and creator.
        ...(ideas.value?.results?.length ? [{
          '@type': 'ImageGallery',
          name: t('p_easy-pixel-art.easyPixelArt'),
          url: 'https://simplepixelart.com/easy-pixel-art',
          image: ideas.value.results.map(a => ({
            '@type': 'ImageObject',
            contentUrl: artImage(a),
            name: artAlt(a.name, t('c_Card.pixelArtArtwork'), a),
            url: `https://simplepixelart.com/art/${a.id_string}`,
            width: a.width,
            height: a.height,
            ...(a.creator?.username ? {creator: {'@type': 'Person', name: a.creator.username}} : {}),
            creditText: a.creator?.username || 'SimplePixelArt',
            copyrightNotice: a.creator?.username || 'SimplePixelArt',
            acquireLicensePage: `https://simplepixelart.com/art/${a.id_string}`,
          })),
        }] : []),
        {
          '@type': 'HowTo',
          name: 'How to make easy pixel art',
          description: 'Draw readable pixel art on a small grid with a limited palette.',
          totalTime: 'PT10M',
          tool: [{'@type': 'HowToTool', name: 'SimplePixelArt editor (free, browser-based)'}],
          step: steps.value.map((s, i) => ({
            '@type': 'HowToStep',
            position: i + 1,
            name: s.h,
            text: s.p,
          })),
        },
        ...(isEn.value ? [{
          '@type': 'HowTo',
          name: 'How to draw a pixel art heart on an 8×8 grid',
          description: 'Draw a simple pixel art heart with three colors on an 8×8 grid, using mirror drawing and the fill bucket.',
          totalTime: 'PT5M',
          supply: [{'@type': 'HowToSupply', name: 'Three colors: dark red, red and white'}],
          tool: [{'@type': 'HowToTool', name: 'SimplePixelArt editor (free, browser-based)'}],
          step: HEART_STEPS.map((s, i) => ({
            '@type': 'HowToStep',
            position: i + 1,
            name: s.name,
            text: s.text,
          })),
        }] : []),
        {
          '@type': 'FAQPage',
          mainEntity: faq.value.map(f => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: {'@type': 'Answer', text: f.a.replace(/<[^>]+>/g, '')},
          })),
        },
      ],
    }),
    },
  ],
})
</script>

<template>
  <ToolLayout>
    <div class="screen">
      <div class="screen-head">
        <div class="screen-head-main">
          <div class="screen-head-text">
            <h1 class="screen-title">{{ $t('p_easy-pixel-art.easyPixelArt') }}</h1>
            <p class="screen-desc">{{ $t('p_easy-pixel-art.ideasP') }}</p>
          </div>
          <div class="screen-actions">
            <NuxtLinkLocale to="/editor?new=true" rel="nofollow" class="btn primary">
              <span class="icon icon-pen"/><span>{{ $t('p_easy-pixel-art.openTheEditor') }}</span>
            </NuxtLinkLocale>
          </div>
        </div>
      </div>

      <Widget v-if="ideas?.results?.length" :title="$t('p_easy-pixel-art.ideasH')">
        <ArtIdeaGallery :items="ideas.results"/>
      </Widget>
    </div>

    <template #doc>
      <p v-html="localHtml($t('p_easy-pixel-art.pixelArtGetsEasyTheMoment'))"/>

      <h2>{{ $t('p_easy-pixel-art.theEasiestCanvasSizes') }}</h2>
      <p v-html="localHtml($t('p_easy-pixel-art.eachOfTheseHasRealPieces'))"/>
      <ul>
        <li v-for="s in EASY_SIZES" :key="s.slug">
          <NuxtLinkLocale :to="`/arts/size-${s.slug}`"><strong>{{ $t('p_easy-pixel-art.labelPixelArt', {label: s.label}) }}</strong></NuxtLinkLocale>
          — {{ s.note }}
        </li>
      </ul>
      <p>
        {{ $t('p_easy-pixel-art.biggerGridsOnceTheseFeelSmall') }}
        <NuxtLinkLocale to="/arts/size-20x20">20×20</NuxtLinkLocale> ·
        <NuxtLinkLocale to="/arts/size-24x24">24×24</NuxtLinkLocale> ·
        <NuxtLinkLocale to="/arts/size-32x32">32×32</NuxtLinkLocale>.
      </p>

      <h2>{{ $t('p_easy-pixel-art.fourStepsThatDoMostOf') }}</h2>
      <ol>
        <li v-for="s in steps" :key="s.h">
          <strong>{{ s.h }}</strong> — {{ s.p }}
        </li>
      </ol>

      <h2>{{ $t('p_easy-pixel-art.whereToGoNext') }}</h2>
      <ul>
        <li><NuxtLinkLocale to="/editor"><strong>{{ $t('p_easy-pixel-art.pixelArtEditor') }}</strong></NuxtLinkLocale> {{ $t('p_easy-pixel-art.brushesFillLayersMirrorModeAnd') }}</li>
        <li><NuxtLinkLocale to="/palettes"><strong>{{ $t('p_easy-pixel-art.colorPalettes') }}</strong></NuxtLinkLocale> {{ $t('p_easy-pixel-art.readyMade38ColorSets') }}</li>
        <li><NuxtLinkLocale to="/converter"><strong>{{ $t('common.photoToPixelArt') }}</strong></NuxtLinkLocale> {{ $t('p_easy-pixel-art.convertAnImageThenCleanIt') }}</li>
        <li><NuxtLinkLocale to="/arts"><strong>{{ $t('p_easy-pixel-art.browseTheGallery') }}</strong></NuxtLinkLocale> {{ $t('p_easy-pixel-art.everyPieceOpensInTheEditor') }}</li>
        <li><NuxtLinkLocale to="/pixel-art-grid"><strong>{{ $t('p_pixel-art-grid.h1') }}</strong></NuxtLinkLocale> — {{ $t('p_pixel-art-grid.meta') }}</li>
        <li v-html="localHtml($t('p_easy-pixel-art.graphPaper'))"/>
      </ul>

      <template v-if="isEn">
        <h2>Easy pixel art ideas by theme</h2>
        <p>The ideas below are the subjects that work on a small grid with only a few colors. Grid size is the smallest that still reads clearly; time is for a first attempt, including fixes. Every subject links to a gallery of real pieces you can open square by square.</p>
        <div class="prose-table">
          <table>
            <thead>
              <tr><th scope="col">Idea</th><th scope="col">Grid</th><th scope="col">Colors</th><th scope="col">Time</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">Heart</th><td>8×8</td><td>3</td><td>5 min</td></tr>
              <tr><th scope="row">Star</th><td>9×9</td><td>3</td><td>5 min</td></tr>
              <tr><th scope="row">Cherry</th><td>8×8</td><td>4</td><td>8 min</td></tr>
              <tr><th scope="row">Strawberry</th><td>10×10</td><td>4</td><td>10 min</td></tr>
              <tr><th scope="row">Mushroom</th><td>10×10</td><td>4</td><td>10 min</td></tr>
              <tr><th scope="row">Smiley face</th><td>10×10</td><td>3</td><td>8 min</td></tr>
              <tr><th scope="row">Ghost</th><td>10×10</td><td>3</td><td>8 min</td></tr>
              <tr><th scope="row">Cat face</th><td>12×12</td><td>4</td><td>15 min</td></tr>
              <tr><th scope="row">Frog</th><td>12×12</td><td>4</td><td>15 min</td></tr>
              <tr><th scope="row">Flower in a pot</th><td>12×12</td><td>5</td><td>15 min</td></tr>
              <tr><th scope="row">Pumpkin</th><td>12×12</td><td>4</td><td>15 min</td></tr>
              <tr><th scope="row">Christmas tree</th><td>13×13</td><td>5</td><td>20 min</td></tr>
              <tr><th scope="row">Ice cream cone</th><td>12×16</td><td>5</td><td>20 min</td></tr>
              <tr><th scope="row">Small character</th><td>16×16</td><td>5–6</td><td>45 min</td></tr>
            </tbody>
          </table>
        </div>
        <p>Pick one from the top half of the table first. Once a 10×10 piece takes you under ten minutes, the 12×12 and 16×16 rows are the next step.</p>

        <h3>Easy food pixel art</h3>
        <p>Food is the most forgiving subject because the shapes are simple and the colors tell you what it is. A cherry is two red circles of 3×3 squares with a green stem; a strawberry is a red triangle with rounded corners, a row of green leaves on top and four or five pale yellow seeds spaced two squares apart. A donut works on 12×12: a brown ring, a pink icing ring one square inside it and three or four single-square sprinkles. Avoid food that depends on texture, such as bread or a burger with many layers, until you have done a few of these. More in the <NuxtLink to="/arts/food">food pixel art gallery</NuxtLink> and the <NuxtLink to="/arts/strawberry">strawberry</NuxtLink> pieces.</p>

        <h3>Cute easy pixel art animals</h3>
        <p>Draw animals as a head with a tiny body, or as a head only. A cat face on 12×12 needs two triangle ears of 2 to 3 squares, two single-square eyes four squares apart and a 1-square nose; a frog is a wide green oval with two eye bumps on top. Keep the eyes low on the face and wide apart: that is most of what makes small pixel art look cute. Two pink squares under the eyes add blush for one extra color. See <NuxtLink to="/arts/cat">cat pixel art</NuxtLink>, <NuxtLink to="/arts/frog">frogs</NuxtLink> and the wider <NuxtLink to="/arts/animal">animal gallery</NuxtLink>.</p>

        <h3>Simple faces and emoji-style pixel art</h3>
        <p>A 10×10 yellow circle with a dark outline is a good practice shape, because getting a round edge right on a square grid is the main skill in pixel art. The curve is made of steps that get shorter toward the sides: on 10×10, a run of 2 squares at the top of each half, then 2, then 1, then a straight run of 4 down the side, and mirror it. Eyes are one or two squares each; a smile is a row of three squares with one square raised at each end. Change only the eyes and mouth to get a whole set of expressions from the same circle. <NuxtLink to="/arts/emoji">Emoji pixel art</NuxtLink> has more to copy.</p>

        <h3>Hearts, stars and small icons</h3>
        <p>Icons are the classic first pixel art because they are symmetric and need no shading. A heart fits on 8×8 (step by step below), a five-point star on 9×9, a lightning bolt on 8×10 and a diamond on 7×7. These are the shapes used in game health bars and menus, so they are also useful once drawn. Open the <NuxtLink to="/arts/heart">heart pixel art</NuxtLink> and <NuxtLink to="/arts/star">star pixel art</NuxtLink> galleries for versions with different outlines and highlights.</p>

        <h3>Nature: mushrooms, flowers and trees</h3>
        <p>A red mushroom cap with three white spots over a cream stem is the most drawn easy pixel art piece for a reason: a half circle, a rectangle and three dots. Flowers work on 12×12 as five petals of 2×2 squares around a 2×2 center, with a two-square-wide stem. A simple tree is a green blob on a brown trunk two squares wide; add one darker green on the lower side of the blob for depth. Browse <NuxtLink to="/arts/mushroom">mushroom</NuxtLink> and <NuxtLink to="/arts/flower">flower</NuxtLink> pieces for ideas.</p>

        <h3>Easy holiday pixel art</h3>
        <p>Holiday subjects are mostly the shapes above with a seasonal palette. A Christmas tree on 13×13 is three stacked green triangles, each wider by two squares, on a brown trunk with a yellow star on top. A pumpkin is an orange oval with two vertical dark orange lines and a green stem; give it two triangle eyes and it becomes a jack-o'-lantern. A ghost on 10×10 is a white dome with a wavy bottom edge of alternating squares. For the full sets, see <NuxtLink to="/arts/christmas">Christmas pixel art</NuxtLink>, <NuxtLink to="/arts/halloween">Halloween pixel art</NuxtLink>, <NuxtLink to="/arts/pumpkin">pumpkins</NuxtLink> and <NuxtLink to="/arts/ghost">ghosts</NuxtLink>.</p>

        <h2>Step by step: a pixel art heart on an 8×8 grid</h2>
        <p>This is the easiest complete piece to start with: 8×8 squares, three colors and about five minutes. Columns are counted 1 to 8 from the left and rows 1 to 8 from the top; row 8 stays empty so the heart has a little room at the bottom.</p>
        <ol>
          <li v-for="s in HEART_STEPS" :key="s.name"><strong>{{ s.name }}.</strong> {{ s.text }}</li>
        </ol>
        <p>Here is the whole heart row by row, both halves included, so you can check your work or draw it on paper:</p>
        <div class="prose-table">
          <table>
            <thead>
              <tr><th scope="col">Row</th><th scope="col">Outline (dark red)</th><th scope="col">Fill (red)</th><th scope="col">Highlight (white)</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">1</th><td>2, 3, 6, 7</td><td>none</td><td>none</td></tr>
              <tr><th scope="row">2</th><td>1, 4, 5, 8</td><td>3, 6, 7</td><td>2</td></tr>
              <tr><th scope="row">3</th><td>1, 8</td><td>3–7</td><td>2</td></tr>
              <tr><th scope="row">4</th><td>1, 8</td><td>2–7</td><td>none</td></tr>
              <tr><th scope="row">5</th><td>2, 7</td><td>3–6</td><td>none</td></tr>
              <tr><th scope="row">6</th><td>3, 6</td><td>4, 5</td><td>none</td></tr>
              <tr><th scope="row">7</th><td>4, 5</td><td>none</td><td>none</td></tr>
            </tbody>
          </table>
        </div>
        <p>That is 18 outline squares, 20 red squares and 2 white ones. Once it works, try the same steps on a strawberry at 10×10: a red shape that narrows to a point at the bottom, four green leaf squares across the top row and yellow seeds where the white highlight was. The full method for bigger pieces is in the <NuxtLink to="/learn/how-to-make-pixel-art">how to make pixel art</NuxtLink> tutorial.</p>

        <h2>Easy pixel art grid: planning the squares</h2>
        <h3>Easy pixel art with a grid on paper</h3>
        <p>Many people sketch first on squared paper, then copy the result into the editor. Use 1/4 inch graph paper so each square is big enough to color with a marker, draw a border around an 8×8 or 10×10 area and fill whole squares only, never half squares. A blank, printable <NuxtLink to="/pixel-art-grid">pixel art grid</NuxtLink> in the common sizes saves you drawing the border. On screen, the editor shows the grid lines at every zoom level, so you can count squares the same way.</p>
        <h3>Odd or even width: where the middle goes</h3>
        <p>On an even grid such as 8×8 or 16×16 the middle line falls between two columns, so symmetric shapes like the heart have a two-square-wide center. On an odd grid such as 9×9 or 13×13 there is a single middle column, which suits shapes with a point at the top or bottom: a star, a Christmas tree, a sword or a face with a one-square nose. Choose the grid to suit the shape before you start, because moving a center later means redrawing.</p>
        <h3>Small pixel art and mini pixel art sizes</h3>
        <p>Mini pixel art usually means 16×16 or less. Under 8×8 there are too few squares for most shapes to be recognisable; a 5×5 heart works, a 5×5 cat does not. Between 8×8 and 12×12 you get icons, food and faces; 16×16 is enough for a small full-body character or animal. The galleries for <NuxtLink to="/arts/size-8x8">8×8</NuxtLink>, <NuxtLink to="/arts/size-10x10">10×10</NuxtLink>, <NuxtLink to="/arts/size-12x12">12×12</NuxtLink> and <NuxtLink to="/arts/size-16x16">16×16</NuxtLink> show what fits at each size.</p>

        <h2>Simple pixel art colors for beginners</h2>
        <h3>The three-color rule</h3>
        <p>Start every easy piece with three colors: a dark outline, one main color and one light highlight. A fourth color, a shade between the main color and the outline, is the first thing to add when you want depth. Put it on the side away from your light, usually the bottom right. Five colors cover nearly every piece up to 16×16.</p>
        <h3>Outline color</h3>
        <p>Pure black outlines work, but a dark version of the main color looks softer: dark red around a red heart, dark green around a frog, dark brown around a cookie. For cute pixel art in pastel colors, a dark purple or brown outline keeps it gentle.</p>
        <h3>Simple palettes to start with</h3>
        <p>Choosing colors is the hardest beginner decision, so skip it. The <NuxtLink to="/palettes">palette library</NuxtLink> has small ready-made sets; load one in the editor and pick only from it. When you change a color in the palette, every square that uses it changes too, so you can try a blue heart or a pink frog in one click.</p>

        <h2>Common beginner mistakes and how to fix them</h2>
        <div class="prose-table">
          <table>
            <thead>
              <tr><th scope="col">Mistake</th><th scope="col">What you see</th><th scope="col">Fix</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">Canvas too big</th><td>A 64×64 canvas that is never finished</td><td>Start at 8×8 to 16×16 and finish the piece</td></tr>
              <tr><th scope="row">Too many colors</th><td>Noisy, blotchy shapes</td><td>Three colors, then add one shade at a time</td></tr>
              <tr><th scope="row">Jagged curves</th><td>Steps of uneven length, like 3, 1, 2, 1</td><td>Make the runs shrink steadily: 4, 2, 1, 1</td></tr>
              <tr><th scope="row">Doubled outline</th><td>Thick, L-shaped corners on the outline</td><td>Erase the square inside each corner so the line is one square thick</td></tr>
              <tr><th scope="row">Lopsided shape</th><td>One side of a heart or face wider than the other</td><td>Draw with mirror drawing on, then turn it off for details</td></tr>
              <tr><th scope="row">Pillow shading</th><td>Dark edges all round and a light middle</td><td>Light from one side: highlight top left, shadow bottom right</td></tr>
              <tr><th scope="row">Details too small</th><td>Single stray squares that read as noise</td><td>Remove them; at 10×10 every square must mean something</td></tr>
            </tbody>
          </table>
        </div>
        <p>Undo takes back any square, so none of these cost more than a few clicks. Zoom out to real size often: a mistake that is hard to see when zoomed in is obvious at 100%.</p>

        <h2>A one-week practice plan</h2>
        <p>Ten to twenty minutes a day is enough to go from a first heart to a small character.</p>
        <ol>
          <li><strong>Day 1:</strong> the heart above on 8×8, then a star on 9×9.</li>
          <li><strong>Day 2:</strong> a cherry and a strawberry; practise round edges.</li>
          <li><strong>Day 3:</strong> a smiley face on 10×10, then three expressions from the same circle.</li>
          <li><strong>Day 4:</strong> a mushroom and a flower with one shadow color each.</li>
          <li><strong>Day 5:</strong> a cat or frog face on 12×12 with blush.</li>
          <li><strong>Day 6:</strong> copy a 16×16 piece from the <NuxtLink to="/arts/cute">cute pixel art</NuxtLink> gallery square by square.</li>
          <li><strong>Day 7:</strong> draw your own 16×16 character from scratch with five colors.</li>
        </ol>

        <h2>Tools in the editor that make easy pixel art easier</h2>
        <p>The <NuxtLink to="/editor">pixel art maker</NuxtLink> runs in the browser and has what a beginner needs and little else to learn. The brush places one square at a time, and the brush size can be raised to block in big areas. The fill bucket colors a closed area in one click, which is why drawing the outline first is quicker. The eyedropper, or Alt and click with the brush, picks a color from the canvas. Mirror drawing copies each square to the other side, horizontally or vertically. Layers keep a sketch separate from the clean version, and PNG export scales from 1× up to 32× so a small piece stays sharp when you share or print it.</p>
      </template>

      <QnA :title="$t('common.questionsAmpAnswers')" :items="faq"/>
    </template>
  </ToolLayout>
</template>
