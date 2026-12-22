<script setup lang="ts">
// The PICO-8 palette: 16 colors picked for small game sprites, a common
// first palette for sprite work. A blank canvas here opens 32×32 with it.
const PICO8 = [
  '#000000', '#1D2B53', '#7E2553', '#008751', '#AB5236', '#5F574F', '#C2C3C7', '#FFF1E8',
  '#FF004D', '#FFA300', '#FFEC27', '#00E436', '#29ADFF', '#83769C', '#FF77A8', '#FFCCAA',
]
const preset = {w: 32, h: 32, colors: PICO8}

const features = [
  'Canvas from 8×8 up to 128×128 pixels, transparent background',
  'Brush, eraser, fill, line, selection, move and stamp tools',
  'Horizontal and vertical mirror drawing for symmetric characters',
  'Layers and custom palettes, or one of 3,000+ palettes from the library',
  'Frames, onion skin and frame tags (idle, walk, attack) for animated sprites',
  'Export a PNG, a sprite sheet, or a sheet + Aseprite-format JSON for Phaser',
]
const steps = [
  {name: 'Pick a size', text: 'The canvas opens at 32×32 with the 16-color PICO-8 palette. Switch to 16×16 for a classic retro sprite from the canvas settings at any time.'},
  {name: 'Draw the silhouette', text: 'Block in the shape in one dark color first and check it reads at 1× zoom. Mirror mode draws both halves of a front-facing character at once.'},
  {name: 'Color and shade', text: 'Fill flat colors, then add one shadow and one highlight per color from a single light direction.'},
  {name: 'Animate it if you like', text: 'Add frames in the timeline below the canvas and turn on onion skin to see the frame before and after.'},
  {name: 'Export', text: 'Download a PNG, a sprite sheet, or "Export for game" for a sheet with an Aseprite-format JSON file.'},
]
const faq = [
  {q: 'Is the sprite maker free?', a: 'Yes. It runs in your browser with no sign-up and no watermark; an account only adds cloud saving.'},
  {q: 'What size should a game sprite be?', a: 'Most pixel art games use 16×16 or 32×32 sprites. Smaller sprites are faster to draw and read well at a distance; 64×64 suits bosses and portraits. Keep every character in one game on the same grid so they match on screen.'},
  {q: 'Can I use the sprites in Unity, Godot or Phaser?', a: 'Yes. Unity and Godot take the sprite sheet PNG and slice it by cell size. Phaser can also read the JSON from "Export for game", which is in the Aseprite format with frame durations and tags. Set the texture filter to point or nearest so the pixels stay sharp.'},
  {q: 'How many frames does a sprite animation need?', a: 'An idle loop works with 2 to 4 frames, a walk cycle with 4 to 8, and an attack with 3 to 6. The editor holds up to 64 frames per sprite.'},
  {q: 'Can I make a sprite from a picture?', a: 'Yes. Pixelate the picture with the image to pixel art converter, open the result here and clean it up by hand; converted art almost always needs a pass to fix the outline and reduce colors.'},
  {q: 'Can I make a whole tileset?', a: 'Yes. The tileset editor builds terrain tiles with the same tools, and the tilemap editor lays them out as a level.'},
  {q: 'What is the difference between a sprite and a tile?', a: 'A tile is a square piece of the level that sits on a fixed grid and does not move: ground, walls, water. A sprite moves freely over the tiles: characters, enemies, items. Both are drawn the same way, often at the same size, so a 16×16 character fits a 16×16 tile grid.'},
  {q: 'Can I make sprites on a phone?', a: 'Yes. The editor works in mobile browsers: tap to place pixels, pinch to zoom and drag with two fingers to move. A tablet with a stylus is the most comfortable for longer sessions.'},
  {q: 'Where is my sprite saved?', a: 'In this browser, automatically, while you draw. Sign in to keep it in your account and open it on another device.'},
]
</script>

<template>
  <EditorLanding
      path="/sprite-maker"
      title="Sprite Maker – Free 2D Pixel Art Sprite Editor"
      description="Free online sprite maker: create 2D pixel art sprites for your game in the browser, animate them frame by frame and export a sprite sheet for Unity, Godot or Phaser."
      keywords="sprite maker, 2d sprite maker, create sprite, sprite editor, pixel sprite maker, game sprite maker, sprite sheet maker"
      app-name="Sprite Maker"
      :features="features"
      :steps="steps"
      :faq="faq"
      :preset="preset"
  >
    <h1>Sprite Maker: Create 2D Pixel Art Sprites</h1>
    <p>Create sprites for your game right here: the canvas above is a full pixel art editor. On a first visit it opens as an empty 32×32 grid with the 16-color PICO-8 palette (a drawing you left in progress opens instead), so you can start drawing a character straight away, animate it frame by frame, and export a sprite sheet your engine can read. Free, in the browser, no sign-up.</p>

    <h2>What is a sprite?</h2>
    <p>A sprite is a small 2D image that moves around in a game: the player, an enemy, a coin, a bullet. In pixel art games each sprite sits on a fixed grid such as 16×16 or 32×32 pixels, with a transparent background so it can be drawn over any level. An animated sprite is a set of those images, one per frame, usually stored side by side in a single file called a sprite sheet.</p>

    <h2>Sprite sizes: which grid to use</h2>
    <p>Pick the grid before you draw; every character in one game should share it so they line up with the tiles and with each other.</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Size</th><th scope="col">Typical use</th><th scope="col">Colors</th><th scope="col">Seen in</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">8×8</th><td>Items, bullets, particles, tiny map characters</td><td>2–4</td><td>Game Boy and NES hardware tiles</td></tr>
          <tr><th scope="row">16×16</th><td>Player and enemy characters, collectibles, tiles</td><td>4–8</td><td>NES and Game Boy era platformers, top-down RPGs</td></tr>
          <tr><th scope="row">16×32</th><td>Taller humanoid characters on a 16-pixel tile grid</td><td>8–12</td><td>Farming and life-sim games, action RPGs</td></tr>
          <tr><th scope="row">32×32</th><td>Detailed characters with faces, shading and outfits</td><td>8–16</td><td>SNES and GBA era RPGs, modern indie games</td></tr>
          <tr><th scope="row">48×48, 64×64</th><td>Bosses, large monsters, portraits, vehicles</td><td>16–32</td><td>Fighting games, boss fights, dialogue portraits</td></tr>
        </tbody>
      </table>
    </div>
    <p>Not sure? Start at 16×16. It is the quickest size to learn on, and a sprite that reads well at 16×16 is easy to redraw bigger later.</p>

    <h2>How to create a sprite that reads well</h2>
    <h3>Start with the silhouette</h3>
    <p>Fill the whole shape in one dark color before adding any detail. At game size the player sees the outline first, so a pose that is clear as a black shape will be clear in color. If two parts merge (an arm across the body), move them apart now rather than fixing it with shading later.</p>
    <h3>Use a small palette</h3>
    <p>Four to eight colors per sprite is plenty at 16×16. The PICO-8 palette this page opens with has 16 colors chosen to work together, which is why so many small games use it. You can load any other set from the <NuxtLink to="/palettes">palette library</NuxtLink>, and changing one color in the palette repaints every pixel that uses it.</p>
    <h3>Palettes that suit game sprites</h3>
    <p>A fixed palette keeps every sprite in a game looking like it belongs together. A few well-known starting points:</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Palette</th><th scope="col">Colors</th><th scope="col">Why use it</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Game Boy</th><td>4</td><td>Four shades of one green; forces clear shapes and strong contrast</td></tr>
          <tr><th scope="row">NES-style</th><td>3 per sprite + transparent</td><td>The console drew each sprite with three colors; a good limit for a retro look</td></tr>
          <tr><th scope="row">PICO-8</th><td>16</td><td>Bright, balanced set made for tiny games; what this page opens with</td></tr>
          <tr><th scope="row">32-color sets</th><td>32</td><td>Room for skin tones, materials and lighting in 32×32 and larger sprites</td></tr>
        </tbody>
      </table>
    </div>
    <p>Whatever you pick, give each sprite its own short ramp of 3 to 4 shades per material (skin, cloth, metal) and reuse those ramps across the cast.</p>
    <h3>Outline and shading</h3>
    <p>A dark outline separates the sprite from busy backgrounds. Use a darker shade of the fill color rather than pure black for a softer look. Shade from one light source, usually the top left: one shadow tone on the far side, one highlight on the near side, and stop there on small sprites.</p>
    <h3>Draw symmetric sprites with mirror mode</h3>
    <p>Front-facing characters, ships and items are often symmetric. Turn on vertical mirroring and every pixel you draw on one side appears on the other, which halves the work. Turn it off for the last details, such as a sword in one hand, so the sprite does not look stiff.</p>

    <h2>Side view, top-down and isometric sprites</h2>
    <p>The camera angle of your game decides how each sprite is drawn, and how many versions you need.</p>
    <h3>Side view (platformers)</h3>
    <p>One view per character, facing right; the engine flips it to face left, so draw only one side. The feet sit on the bottom row of the grid so the sprite lands exactly on the floor tiles.</p>
    <h3>Top-down (RPGs and adventure games)</h3>
    <p>Most top-down games use four directions: down, up, left and right, where left is often the right view flipped. The character is drawn at a slight angle, showing the top of the head and the front of the body, and is usually taller than wide, such as 16×24 or 16×32 on a 16-pixel tile grid.</p>
    <h3>Isometric</h3>
    <p>Isometric sprites are seen from a corner, with lines that step two pixels across for each pixel up. They need four or eight directions and take the longest to draw. The isometric line tool draws those 2:1 steps, and an isometric grid can be turned on in the canvas settings.</p>

    <h2>Animate your sprite</h2>
    <p>Add frames in the timeline under the canvas. Duplicate the current frame and change only what moves; onion skin shows the frames before and after in faded color so the motion stays smooth. Frame tags name each loop (idle, walk, attack) inside one sprite, and they are kept in the game export.</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Animation</th><th scope="col">Frames</th><th scope="col">Time per frame</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Idle (breathing, blinking)</th><td>2–4</td><td>200–400 ms</td></tr>
          <tr><th scope="row">Walk cycle</th><td>4–8</td><td>100–150 ms</td></tr>
          <tr><th scope="row">Run cycle</th><td>6–8</td><td>70–100 ms</td></tr>
          <tr><th scope="row">Jump</th><td>2–4</td><td>held on the top frame</td></tr>
          <tr><th scope="row">Attack</th><td>3–6</td><td>short wind-up, longer hold on the hit</td></tr>
        </tbody>
      </table>
    </div>
    <p>For longer animations, the <NuxtLink to="/pixel-art-animation-maker">pixel art animation maker</NuxtLink> opens with a few frames ready. Already have a GIF? Split it into frames with <NuxtLink to="/gif-to-sprite-sheet">GIF to sprite sheet</NuxtLink>.</p>

    <h2>Export a sprite sheet for your game engine</h2>
    <p>The File menu has three exports for sprites. <strong>Download PNG</strong> saves the current frame, at 1× for a game or scaled up to 32× for sharing. <strong>Download spritesheet</strong> puts every frame side by side in one PNG. <strong>Export for game</strong> saves that sheet together with a JSON file in the Aseprite format, with each frame's position, its duration and the frame tags.</p>
    <h3>Unity</h3>
    <p>Drop the PNG into your Assets folder, set Texture Type to Sprite (2D and UI), Sprite Mode to Multiple, Filter Mode to Point (no filter) and Compression to None, then slice it in the Sprite Editor by cell size. Set Pixels Per Unit to your sprite size (16 or 32) so one sprite fills one world unit.</p>
    <h3>Godot</h3>
    <p>Set the default texture filter to Nearest in Project Settings (Rendering, Textures) so sprites stay sharp. Load the sheet into an AnimatedSprite2D through a SpriteFrames resource and add the frames from the sprite sheet by grid, or use an Aseprite importer plugin with the JSON file to keep tags and timing.</p>
    <h3>Phaser</h3>
    <p>Set <code>pixelArt: true</code> in the game config. Load the PNG with <code>this.load.spritesheet()</code> and your frame width and height, or load the PNG and JSON pair with <code>this.load.aseprite()</code> and create every tagged animation in one call with <code>this.anims.createFromAseprite()</code>.</p>
    <h3>Other engines and the web</h3>
    <p>GameMaker, Construct, Defold and plain CSS animations all take a horizontal strip: give the engine the frame width and the frame count. For a quick preview to share, export an animated GIF instead.</p>

    <h3>Strip or grid: how the sheet is laid out</h3>
    <p>The sprite sheet export puts the frames in one horizontal row, the layout almost every engine can slice by frame width alone. Keep all frames the same size, even when the character is smaller in some of them; an empty border is cheaper than code that handles frames of different sizes. If you keep several animations in one sprite, give each its tag before exporting so the JSON names the frame range for idle, walk and the rest.</p>

    <h2>Common sprite mistakes</h2>
    <ul>
      <li><strong>Blurry pixels in the game.</strong> The engine is smoothing the texture. Switch its filter to point or nearest, and scale the camera by whole numbers (2×, 3×, 4×).</li>
      <li><strong>Sprites of different sizes.</strong> A 32×32 hero next to 16×16 enemies looks like two games. Pick one grid and one pixel scale for the whole project.</li>
      <li><strong>Too many colors.</strong> Gradients and soft brushes turn into noise at sprite size. Stick to a few shades per color, picked from one palette.</li>
      <li><strong>Pillow shading.</strong> Dark edges all around and a light middle make the sprite look flat. Light it from one side instead.</li>
      <li><strong>Jittery animation.</strong> When the whole body shifts by a pixel between frames, the sprite shakes. Keep the parts that should stay still on exactly the same pixels; onion skin makes this easy to check.</li>
    </ul>

    <h2>From sprites to a whole game</h2>
    <p>Characters need a world to stand in. Build ground, walls and props in the <NuxtLink to="/tilesets/editor">tileset editor</NuxtLink> with the same tools and the same palette, then lay them out as a level in the tilemap editor. For a single illustration or an icon rather than a game asset, the full <NuxtLink to="/editor">pixel art maker</NuxtLink> works the same way without the sprite preset.</p>
  </EditorLanding>
</template>
