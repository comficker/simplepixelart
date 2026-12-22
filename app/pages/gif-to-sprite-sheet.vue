<script setup lang="ts">
// The editor above is the tool: "Import files…" reads an animated GIF into
// frames (helper/pixel/gif.ts via the store), and the File menu writes the
// sheet. English only, like /sprite-maker.
const features = [
  'Opens an animated GIF as editable frames, keeping each frame’s delay',
  'Reads upscaled GIFs back to their real pixels, so a 4× GIF gives 1× frames',
  'One crop shared by every frame, so a sprite that moves keeps its motion',
  'Exports a PNG sprite sheet, or a sheet + JSON with frame timings in the Aseprite format',
  'The other way round too: import a sprite sheet as frames and download an animated GIF',
  'Runs in your browser, no sign-up; up to 64 frames',
]
const steps = [
  {name: 'Import the GIF', text: 'In the editor above, open File › Import files… and pick your animated GIF. It is preselected to open on the current canvas; “New board” keeps your current work beside it.'},
  {name: 'Check the frames', text: 'Every frame lands in the timeline below the canvas with its own delay. Play it, fix pixels, or delete frames you do not need.'},
  {name: 'Export the sprite sheet', text: 'File › Download spritesheet saves one PNG with the frames side by side; Export for game (sheet + JSON) adds a JSON file with frame sizes, durations and tags.'},
  {name: 'Or go back to a GIF', text: 'Have a sheet instead? File › Import sprite strip slices it into frames by columns and rows, then Download GIF (animated) saves the animation.'},
]
const faq = [
  {q: 'How do I convert a GIF to a sprite sheet?', a: 'Import the GIF with File › Import files… in the editor on this page, then choose File › Download spritesheet. Every frame of the GIF becomes one cell of the sheet.'},
  {q: 'Does it keep the frame timing?', a: 'Yes. Each frame keeps the delay stored in the GIF. Export for game (sheet + JSON) writes those durations into the JSON so your engine can play the animation at the same speed.'},
  {q: 'Can I turn a sprite sheet into a GIF?', a: 'Yes. Use File › Import sprite strip, set the number of columns and rows, then File › Download GIF (animated).'},
  {q: 'My GIF is enlarged — will the frames be blurry?', a: 'No. The importer measures the pixel grid in the first frame and reads every frame back at its real size, so a 16×16 sprite saved at 8× imports as 16×16.'},
  {q: 'Are there limits?', a: 'Up to 64 frames per GIF. A GIF wider or taller than 256 pixels after its pixel grid is read back is treated as a photo and imported as a single still image.'},
  {q: 'Which browsers work?', a: 'Reading animated GIFs uses the browser’s ImageDecoder, which current Chrome, Edge and Firefox support. In a browser without it, the GIF opens as one still frame.'},
  {q: 'Can I use the sheet in Godot, Unity or Phaser?', a: 'Yes. Use the PNG sheet with an AnimatedSprite2D in Godot, slice it in Unity’s Sprite Editor, or load the sheet + JSON in Phaser and other engines that read the Aseprite JSON format.'},
  {q: 'Can I combine several GIFs into one sprite sheet?', a: 'Yes. Pick all the files at once in File › Import files… and choose As frames; they become the frames of one animation in the order you picked them, up to 64 frames in total. The default, As boards, opens each file on its own board. Tag each range (idle, walk) before exporting so the JSON keeps them apart.'},
  {q: 'Why is the downloaded sprite sheet bigger than my GIF?', a: 'Download spritesheet enlarges the frames for viewing: about 320 pixels on the longest side of each frame, between 1× and 16×. For a game use Export for game, which writes the sheet at 1×, one PNG pixel per art pixel.'},
]
</script>

<template>
  <EditorLanding
      path="/gif-to-sprite-sheet"
      title="GIF to Sprite Sheet Converter — Free, Online"
      description="Convert an animated GIF to a sprite sheet in your browser: frames and timings kept, upscaled GIFs read back to real pixels, PNG sheet or sheet + JSON export. Free."
      keywords="gif to sprite sheet, gif to spritesheet, convert gif to sprite sheet, sprite sheet to gif, gif frames to png, animated gif to sprite sheet"
      app-name="GIF to Sprite Sheet Converter"
      :features="features"
      :steps="steps"
      :faq="faq"
  >
    <h1>GIF to Sprite Sheet Converter</h1>
    <p>Turn an animated GIF into a sprite sheet for your game: the editor above opens every frame of the GIF with its timing, lets you touch them up, and exports a PNG sheet or a sheet with JSON. It works the other way too — slice a sprite sheet into frames and save an animated GIF.</p>

    <h2>GIF or sprite sheet: which one you need</h2>
    <p>A GIF and a sprite sheet can hold the same animation, but they are built for different jobs. A GIF plays by itself anywhere an image can be shown. A sprite sheet is a single still PNG with every frame laid side by side, and a game engine or a script decides which part to show and when.</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col"></th><th scope="col">Animated GIF</th><th scope="col">PNG sprite sheet</th><th scope="col">Sheet + JSON</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Plays on its own</th><td>Yes, in any browser or chat app</td><td>No, needs code or an engine</td><td>No, needs code or an engine</td></tr>
          <tr><th scope="row">Transparency</th><td>On or off per pixel only</td><td>Full alpha channel</td><td>Full alpha channel</td></tr>
          <tr><th scope="row">Colors</th><td>Up to 256 per frame</td><td>Any</td><td>Any</td></tr>
          <tr><th scope="row">Frame timing</th><td>Stored per frame, in hundredths of a second</td><td>Not stored; set in the engine</td><td>Stored per frame, in milliseconds</td></tr>
          <tr><th scope="row">Named animations</th><td>No, one loop per file</td><td>No</td><td>Yes, as frame tags</td></tr>
          <tr><th scope="row">Best for</th><td>Sharing, previews, websites</td><td>Engines that slice by grid</td><td>Phaser, Aseprite-aware importers, custom engines</td></tr>
        </tbody>
      </table>
    </div>
    <p>Most game projects need the sheet; most posts and READMEs need the GIF. Because the editor holds the frames themselves, you can export both from the same import without converting twice.</p>

    <h2>How a GIF is split into frames</h2>
    <p>File › Import files… decodes the GIF frame by frame in your browser and builds an animation from it, with one timeline column per frame. Four things happen on the way in.</p>

    <h3>Frame delays become frame durations</h3>
    <p>Every GIF frame carries its own delay, so a walk cycle may hold the contact pose longer than the passing pose. Each frame keeps that delay as its own duration in the timeline. The animation’s overall speed is set from the median delay, so one long pause at the end of a loop does not slow the playback of the rest. Delays shorter than 20 ms are raised to 20 ms, a common floor for GIF players.</p>
    <p>If you want an even speed instead, turn on all-frames mode and type one value in the timeline’s Frame field; it is applied to every frame at once.</p>

    <h3>Upscaled GIFs are read back to real pixels</h3>
    <p>GIFs shared online are often enlarged 4× or 8× so they are visible in a feed. The importer measures the pixel grid on the first frame — the size of one art pixel and where the grid starts — and reads every frame back with that same grid. A 16×16 character saved as a 128×128 GIF imports as 16×16 frames, and the sprite sheet you export is a true 1× sheet rather than a blown-up copy.</p>

    <h3>One crop for every frame</h3>
    <p>Empty space around the animation is cut away, but with a single box that fits everything any frame draws. Trimming each frame on its own would be shorter work for the computer and wrong for the animation: a character that bobs up and down would stop bobbing, and one that steps forward would jitter. With one shared crop, every cell of the sprite sheet has the same size and the character keeps its position inside the cell.</p>

    <h3>Transparency in GIF frames</h3>
    <p>GIF transparency is all or nothing: a pixel is either fully see-through or fully colored. Pixels with almost no opacity are read as empty, and everything else becomes a solid pixel of its color. If the GIF was made with a background color instead of transparency, the background comes in as pixels; erase it in all-frames mode, where every stroke of the eraser applies to all frames at once.</p>

    <h2>Limits and browser support</h2>
    <p>Reading frames uses the browser’s ImageDecoder, available in current Chrome, Edge and Firefox. Without it, the GIF opens as one still image. Up to 64 frames are read; later frames are dropped. A GIF whose frames are larger than about one megapixel, or whose art is still wider or taller than 256 pixels after the grid is read back, is footage rather than sprite art and is imported as a single still. For a video clip or a photo GIF, pixelate a frame with the <NuxtLink to="/converter">image to pixel art converter</NuxtLink> instead.</p>

    <h2>Export options</h2>
    <p>Once the frames are in, the File menu shows three animation exports. They differ in scale, file count and what they keep:</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">File menu item</th><th scope="col">Files</th><th scope="col">Scale</th><th scope="col">Keeps</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Download spritesheet</th><td>name-spritesheet.png</td><td>1× to 16×, about 320 px per frame</td><td>Frames in one row, transparency</td></tr>
          <tr><th scope="row">Export for game (sheet + JSON)</th><td>name-sheet.png and name-sheet.json</td><td>Always 1×</td><td>Frames, per-frame durations, frame tags</td></tr>
          <tr><th scope="row">Download GIF (animated)</th><td>name.gif</td><td>1× to 16×, about 320 px per frame</td><td>Frames, durations, loop setting</td></tr>
        </tbody>
      </table>
    </div>
    <p>Both sheets put all frames in one horizontal row, left to right in timeline order, every cell the same size. A 24-frame animation of 32×32 frames becomes a 768×32 sheet at 1×. The static background layer, if you drew one, is drawn into every cell.</p>

    <h3>What is in the JSON file</h3>
    <p>The JSON follows the layout Aseprite writes with “Array” frames, so tools that read Aseprite or TexturePacker array exports can load it without changes:</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Field</th><th scope="col">What it holds</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">frames[].filename</th><td>The frame number as text: “0”, “1”, “2”, the Aseprite <code>{frame}</code> naming most importers expect</td></tr>
          <tr><th scope="row">frames[].frame</th><td>x, y, w and h of the cell inside the PNG</td></tr>
          <tr><th scope="row">frames[].duration</th><td>How long the frame stays on screen, in milliseconds</td></tr>
          <tr><th scope="row">meta.size</th><td>Width and height of the whole sheet</td></tr>
          <tr><th scope="row">meta.frameTags</th><td>Each tag’s name, first and last frame, and direction: forward, reverse or ping-pong</td></tr>
        </tbody>
      </table>
    </div>

    <h3>Sprite sheet to GIF</h3>
    <p>The reverse trip starts at File › Import sprite strip. Choose a PNG, WebP or GIF sheet and set the number of columns and rows; a grid preview shows where the cuts fall, and the dialog tells you the frame size, for example “8 frames · 32×32px each”. The sheet has to divide evenly: a 250 pixel wide sheet cannot be cut into 8 columns. Empty cells at the end of the last row are skipped, so a 3×3 grid holding 7 frames imports 7.</p>
    <p>The dialog guesses the layout for you. A file name ending in <code>_strip8</code> is read as 8 columns, the naming GameMaker uses, and a sheet that is an exact multiple of its height wide is read as a row of square frames. Then press Download GIF (animated). Set the speed in the timeline first: imported strip frames all start at the same duration.</p>
    <p>GIFs have no partial transparency, so the GIF export fills empty pixels with the canvas background color when you set a solid one, and with white otherwise. Turn Loop off in the timeline if the GIF should play once and stop.</p>

    <h2>Using the sprite sheet in a game engine</h2>
    <h3>Phaser</h3>
    <p>The sheet + JSON pair loads as a texture atlas: <code>this.load.atlas('hero', 'hero-sheet.png', 'hero-sheet.json')</code> gives you every frame by its number. Or load the pair with <code>this.load.aseprite('hero', 'hero-sheet.png', 'hero-sheet.json')</code> and call <code>this.anims.createFromAseprite('hero')</code>: every frame tag becomes an animation with the frame durations from the JSON. With the plain PNG, <code>this.load.spritesheet()</code> and the frame width and height are enough.</p>
    <h3>Godot 4</h3>
    <p>Add an AnimatedSprite2D, create a new SpriteFrames resource, and in the SpriteFrames panel use “Add frames from sprite sheet”. Set Horizontal to the frame count and Vertical to 1, select all cells and add them. The animation plays at one FPS; frames that held longer in the GIF can be given a larger relative duration in the same panel.</p>
    <h3>Unity</h3>
    <p>Import the PNG, set Sprite Mode to Multiple and Filter Mode to Point, then open the Sprite Editor and choose Slice › Grid By Cell Count with the frame count as columns and 1 row. Select the sliced sprites in the Project window and drag them into the scene to create an animation clip from them.</p>
    <h3>GameMaker</h3>
    <p>Rename the 1× sheet so it ends in <code>_stripN</code>, where N is the number of frames, for example <code>slime_strip6.png</code>. GameMaker splits a strip named that way into frames when you import it as a sprite. Otherwise, use Import Strip Image in the sprite’s image editor and enter the frame count and size by hand.</p>
    <h3>CSS sprite animation</h3>
    <p>A 1× horizontal sheet is also all a web page needs. Show one cell with a fixed width and height, use the sheet as its background, and animate <code>background-position</code> to minus the sheet width with <code>steps(N)</code>, where N is the frame count. Add <code>image-rendering: pixelated</code> and scale the element by a whole number to keep the pixels sharp.</p>

    <h2>Clean up the frames before you export</h2>
    <ul>
      <li><strong>Drop repeated frames.</strong> GIF makers often duplicate a frame to hold it. Delete the copies and give the remaining frame a longer duration; the sheet gets shorter and the timing stays the same.</li>
      <li><strong>Remove soft edges.</strong> A GIF exported from a painting app can have a ring of in-between colors around the character. Erase that ring on one frame in all-frames mode, or fix it frame by frame with onion skin on.</li>
      <li><strong>Trim the palette.</strong> Near-identical colors from dithering or compression show up as separate swatches. Set them to one color in the palette; changing a swatch repaints every pixel that uses it, on every frame.</li>
      <li><strong>Tag the loops.</strong> If the GIF holds an idle and a walk back to back, tag each range in the timeline. The tags go into the JSON and become separate animations in Phaser or an Aseprite importer.</li>
      <li><strong>Match the grid.</strong> If the sprite will stand on 16×16 tiles, check that the read-back frame size fits that grid before exporting.</li>
    </ul>

    <h2>Common problems</h2>
    <ul>
      <li><strong>Only one frame came in.</strong> The browser has no ImageDecoder, or the GIF is larger than the sprite limits. Try Chrome or Edge, or check the GIF’s size.</li>
      <li><strong>Frames look blurry in the engine.</strong> The engine is smoothing the texture. Switch it to point or nearest filtering; the sheet itself has hard edges.</li>
      <li><strong>The animation plays too fast or slow in the engine.</strong> A plain PNG sheet carries no timing. Use Export for game and read the durations from the JSON, or set the engine’s frame rate to match the timeline speed.</li>
      <li><strong>The sheet has the wrong size.</strong> You used Download spritesheet, which is enlarged for viewing. Export for game writes it at 1×. To change the scale of a finished sheet, use the <NuxtLink to="/pixel-art-resizer">pixel art resizer</NuxtLink>.</li>
    </ul>
    <p>Need to cut a big sheet of tiles rather than animation frames? The <NuxtLink to="/tilesets/slicer">sprite sheet slicer</NuxtLink> splits tile sheets into a tileset. To draw a new animation instead of converting one, start in the <NuxtLink to="/pixel-art-animation-maker">pixel art animation maker</NuxtLink>.</p>
  </EditorLanding>
</template>
