<script setup lang="ts">
// A blank canvas here opens with four frames, ready for a walk cycle.
const preset = {frames: 4}
const features = [
  'Frame timeline with add, duplicate, reorder and per-frame duration',
  'Onion skin: faded previous and next frames while you draw',
  'Static background layer shared by every frame',
  'All-frames mode to paint or move across every frame at once',
  'Frame tags (idle, walk, jump) kept in the game export',
  'Export an animated GIF, a sprite sheet, or a sheet + JSON for game engines',
  'Import a sprite strip or several images as frames',
]
const steps = [
  {name: 'Draw the first frame', text: 'Sketch the pose on the canvas above; small grids such as 16×16 or 32×32 are the quickest to animate. A blank canvas here already has four frames in the timeline.'},
  {name: 'Draw the key poses', text: 'Put the extreme poses on their own frames first, such as both contact poses of a walk, and play them back before adding anything in between.'},
  {name: 'Add in-between frames', text: 'Duplicate a frame in the timeline under the canvas and change only what moves. Onion skin shows the previous frame in red and the next one in blue.'},
  {name: 'Set the timing', text: 'Each frame starts at 100 ms. Type a new duration in the Frame field to hold a pose longer, or turn on all-frames mode to change every frame at once.'},
  {name: 'Tag the loops', text: 'If one file holds several animations, tag each frame range (idle, walk, attack) and pick forward, reverse or ping-pong playback.'},
  {name: 'Export', text: 'Download an animated GIF to share, or a sprite sheet for Unity, Godot or Phaser, with an Aseprite-format JSON that Phaser reads directly.'},
]
const faq = [
  {q: 'How do I make a pixel art animation?', a: 'Draw one frame, duplicate it, and change only the moving parts. A walk cycle usually needs 4 to 8 frames; an idle loop 2 to 4.'},
  {q: 'Can I export my animation as a GIF?', a: 'Yes. Download it as an animated GIF, or as a sprite sheet if it is going into a game.'},
  {q: 'How many frames can an animation have?', a: 'Up to 64 frames, each with its own duration if you need one.'},
  {q: 'Is it free?', a: 'Yes. It runs in your browser with no sign-up and no watermark.'},
  {q: 'How do I make a pixel art walk cycle?', a: 'Start with two contact poses, where both feet touch the ground with opposite legs forward. Add a passing pose between them, where one leg swings past the other and the body rises by one pixel. Four frames give a basic loop; eight give a smoother one.'},
  {q: 'What frame rate should pixel art animation use?', a: 'Most pixel art plays at 8 to 12 frames per second, which is 125 to 83 ms per frame. Fast actions such as runs and attacks use shorter frames around 60 to 80 ms; idle loops use longer ones around 150 to 250 ms.'},
  {q: 'Why is my GIF background white?', a: 'GIF pixels are either fully transparent or fully colored, and the export fills empty pixels with the canvas background. Set a solid background color in the canvas settings to choose it; without one, white is used.'},
  {q: 'Can I animate an existing sprite?', a: 'Yes. Open it in the editor and add frames, or import a sprite strip or several PNG files as frames from the File menu. An animated GIF can be opened as frames too.'},
  {q: 'Does my animation save automatically?', a: 'Yes. Frames, durations and tags are saved in this browser while you work. Sign in to keep the animation in your account and open it on another device.'},
]
</script>

<template>
  <EditorLanding
      path="/pixel-art-animation-maker"
      title="Pixel Art Animation Maker – Free GIF Animator"
      description="Free pixel art animation maker: draw frame by frame with onion skin in your browser, then export an animated GIF or a sprite sheet for your game."
      keywords="pixel art animation maker, pixel art animator, pixel animation maker, pixel art gif maker, sprite animation maker, animate pixel art online"
      app-name="Pixel Art Animation Maker"
      :features="features"
      :steps="steps"
      :faq="faq"
      :preset="preset"
  >
    <h1>Pixel Art Animation Maker</h1>
    <p>Animate pixel art frame by frame right here: the canvas above is a full editor with a timeline underneath. Draw a pose, duplicate the frame, change what moves, and export an animated GIF or a sprite sheet.</p>

    <h2>How to make a pixel art animation</h2>
    <p>Pixel animation is drawn one frame at a time, and every pixel on every frame is placed by hand. That sounds slow, but at 16×16 or 32×32 a frame has only a few hundred pixels, and most of them do not change from one frame to the next. The work is in deciding which pixels move, by how much, and for how long each frame stays on screen.</p>
    <p>The order that saves the most time is the same for any animation: draw the key poses first, play them back, fix the timing, and only then add the frames in between. A walk with two good contact poses and rough in-betweens already reads as a walk; eight polished frames with a weak pose never will.</p>

    <h2>The timeline, frame by frame</h2>
    <p>The timeline under the canvas shows one column per frame and one row per layer, with each frame’s duration under its thumbnail. These are the controls you will use most:</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Control</th><th scope="col">What it does</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Add frame</th><td>Adds a copy of the current frame right after it</td></tr>
          <tr><th scope="row">Frame actions</th><td>Duplicate, move left, move right or delete the current frame</td></tr>
          <tr><th scope="row">Play / pause</th><td>Plays the animation on the canvas; click a tag to play only its range</td></tr>
          <tr><th scope="row">, and . keys</th><td>Step to the previous or next frame without leaving the canvas</td></tr>
          <tr><th scope="row">Frame</th><td>How long the selected frame stays on screen, 10 to 10,000 ms</td></tr>
          <tr><th scope="row">Loop</th><td>Repeat the animation, in playback and in the exported GIF</td></tr>
          <tr><th scope="row">Onion</th><td>Shows faded copies of the previous and next frames while you draw</td></tr>
          <tr><th scope="row">Tag</th><td>Names a frame range, such as idle or walk, for playback and game export</td></tr>
          <tr><th scope="row">BG row</th><td>A static background drawn behind every frame</td></tr>
        </tbody>
      </table>
    </div>

    <h3>Add, duplicate and reorder frames</h3>
    <p>A blank canvas on this page starts with four empty frames. Draw on the first, then click the next frame and draw again, or use Add frame to copy the current frame and edit the copy. Copying is the faster habit: the parts that stay still are already in place, so you only redraw what moves. Frames can be moved left and right to try a different order, and one animation holds up to 64 frames.</p>

    <h3>Onion skin for pixel animation</h3>
    <p>With Onion on, the frame before the current one is drawn underneath it in faded red and the frame after it in faded blue. Use it to check spacing: a hand that moves 1 pixel, then 3, then 1 eases in and out, while one that jumps 4 pixels between two frames will pop. The ghosts disappear while you draw a stroke and while the animation plays, so they never get in the way of the real pixels.</p>

    <h3>A static background for every frame</h3>
    <p>The BG row at the bottom of the timeline is one set of pixels shared by all frames. Put the floor, a sky or a fixed prop there and animate only the character on top. Changing the background later changes it everywhere, and it is drawn into every frame of the GIF and the sprite sheet when you export. Leave it empty for game sprites, which need a transparent background.</p>

    <h3>All-frames mode</h3>
    <p>All-frames mode makes paint, erase, fill and move apply to every frame at once. Use it to recolor a character after the animation is done, to add a hat to all frames in one stroke, or to shift the whole animation a pixel to the left inside its canvas. It also applies a typed duration to every frame, the quickest way to set an even speed.</p>

    <h2>Timing: frames per second and milliseconds</h2>
    <p>Each frame has its own duration in milliseconds. New frames start at 100 ms, which is 10 frames per second. Pixel art tends to look best at lower frame rates than film, because each frame changes only a few pixels:</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Frames per second</th><th scope="col">Ms per frame</th><th scope="col">Feels like</th><th scope="col">Good for</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">4–5</th><td>250–200</td><td>Slow, deliberate</td><td>Breathing idles, blinking, slow water</td></tr>
          <tr><th scope="row">8</th><td>125</td><td>Classic retro</td><td>Walk cycles, ambient loops</td></tr>
          <tr><th scope="row">10</th><td>100</td><td>The default here</td><td>Most character animation</td></tr>
          <tr><th scope="row">12</th><td>83</td><td>Smooth for pixel art</td><td>Runs, flags, torches</td></tr>
          <tr><th scope="row">15–20</th><td>67–50</td><td>Fast, fluid</td><td>Attacks, effects, particles</td></tr>
        </tbody>
      </table>
    </div>
    <p>GIF files store delays in steps of 10 ms, so an 83 ms frame plays as 80 ms in the exported GIF. The sprite sheet JSON keeps the exact value.</p>

    <h3>Hold a frame instead of drawing more</h3>
    <p>Animation that runs at one speed all the way through looks mechanical. Give the strong poses longer durations and the in-betweens shorter ones: an attack might wind up for 150 ms, strike in 50 ms and hold the hit for 200 ms. Holding a frame costs nothing to draw, and it is the main way pixel animators add weight.</p>

    <h3>Make the loop seamless</h3>
    <p>For a loop, the last frame must lead into the first, not repeat it. If frame 1 and frame 8 are the same drawing, the pose shows twice in a row and the loop stutters. Play the animation with Loop on and watch the moment it wraps around; onion skin on the last frame shows only the previous frame, so step from the last frame to the first with the . key to compare them.</p>

    <h2>Pixel art walk cycle</h2>
    <p>A walk cycle is two steps: left foot forward, then right foot forward. Each step has the same four poses, so the whole loop is 4 or 8 frames.</p>
    <div class="prose-table">
      <table>
        <thead>
          <tr><th scope="col">Frame (8-frame walk)</th><th scope="col">Pose</th><th scope="col">What changes</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">1</th><td>Contact</td><td>Front heel and back toe on the ground, legs at their widest</td></tr>
          <tr><th scope="row">2</th><td>Down</td><td>Weight lands on the front leg; body 1 pixel lower</td></tr>
          <tr><th scope="row">3</th><td>Passing</td><td>Back leg swings past the standing leg; arms cross the body</td></tr>
          <tr><th scope="row">4</th><td>Up</td><td>Standing leg pushes off; body 1 pixel higher than at contact</td></tr>
          <tr><th scope="row">5–8</th><td>Contact, down, passing, up</td><td>The same four poses with the other leg and arm in front</td></tr>
        </tbody>
      </table>
    </div>
    <p>For a 4-frame walk, keep frames 1, 3, 5 and 7: two contacts and two passing poses. At 16×16 that is usually enough, played at about 150 ms per frame. At 32×32 the extra down and up frames are worth drawing, at about 100 ms each.</p>

    <h3>Walk animation tips for small sprites</h3>
    <p>Animate the side view facing right; the game flips it for left. Keep the head on the same pixels except for the 1 pixel bob, or the character will seem to shake. Arms swing opposite to the legs. At 16×16 a leg may be only 2 pixels wide, so the walk is often just the feet alternating plus the bob — that is fine, and it reads clearly at game size.</p>

    <h2>Pixel art idle animation</h2>
    <p>An idle keeps a standing character alive. The simplest version is two frames: the normal pose, and the same pose with the chest and head 1 pixel lower, each held 300 to 500 ms. A four-frame breath goes down over two frames and back up over two. Add a blink by giving one frame closed eyes and a short duration of about 100 ms, or put the blink in only every few loops by repeating the open-eye frames.</p>

    <h2>Attack, jump and effect animations</h2>
    <h3>Attack animation</h3>
    <p>An attack has three parts: anticipation, where the character pulls back; the strike, often a single frame with a smear of color along the path of the weapon; and recovery back to the idle pose. Keep the strike short and hold the frame after it, so the hit lands with weight. Four to six frames are typical.</p>
    <h3>Jump animation</h3>
    <p>A jump is a few poses rather than a loop: crouch, take-off, rising, the peak and falling, then a landing squash. The game moves the sprite through the air, so the frames do not move the character up; they only change the pose. Tag the parts separately if the game should hold the peak pose for as long as the jump lasts.</p>
    <h3>Fire and other effect loops</h3>
    <p>Fire, water and smoke are drawn as loops of shapes that rise and break apart. Four to six frames at 80 to 120 ms work well for a torch. Keep the base of the flame fixed and let the tips change most; a tag with ping-pong direction can stretch a short effect without drawing more frames, though back-and-forth motion suits flickers better than flowing flames.</p>

    <h2>Several animations in one file: frame tags</h2>
    <p>A character’s idle, walk and attack can live in one file as one long row of frames. Go to the first frame of a range and press Tag, then set its From and To frames; the tag gets a name, a color in the timeline and a playback direction: forward, reverse or ping-pong. Clicking a tag plays only its frames, so you can polish the walk without watching the idle each time. When you choose Export for game, the tag name becomes the animation name in the JSON and each tag keeps its direction.</p>

    <h2>Export your animation</h2>
    <h3>How to make a pixel art GIF</h3>
    <p>File › Download GIF (animated) saves the animation with each frame’s duration and the loop setting. The GIF is enlarged so each frame is about 320 pixels on its longest side, up to 16×: a 16×16 animation comes out at 256×256 and a 32×32 one at 320×320, with no blur. Because GIF has no partial transparency, empty pixels are filled with the canvas background color if you set a solid one, and with white otherwise. Colors are kept exactly, up to 255 of them.</p>
    <h3>Sprite sheet for a game</h3>
    <p>Download spritesheet puts the frames in one row for previews. Export for game saves the same row at 1× with a JSON file listing each frame’s position, duration and the tags, in the format Aseprite uses. Engine setup for Unity, Godot and Phaser is covered on the <NuxtLink to="/sprite-maker">sprite maker</NuxtLink> page; to bring an existing GIF into the timeline, use <NuxtLink to="/gif-to-sprite-sheet">GIF to sprite sheet</NuxtLink>.</p>

    <h2>Common animation mistakes</h2>
    <ul>
      <li><strong>Animating everything at once.</strong> When every part moves on every frame, nothing stands out. Let the body lead and the hair, cape or tail follow one frame later.</li>
      <li><strong>Even spacing.</strong> Moving a part the same distance each frame looks robotic. Space the frames closer near the extreme poses and further apart in the middle of the motion.</li>
      <li><strong>Boiling lines.</strong> Redrawing an outline from scratch on each frame makes it flicker. Duplicate the frame and edit it, so pixels that should stay put stay put.</li>
      <li><strong>New colors between frames.</strong> A shade that exists on one frame only shows up as a flash. Use the same palette on every frame.</li>
      <li><strong>Too big a canvas.</strong> Each extra row and column is more pixels to redraw on every frame. Start at 16×16 or 32×32 and scale up for display with the <NuxtLink to="/pixel-art-resizer">pixel art resizer</NuxtLink>, never by drawing bigger.</li>
    </ul>
    <p>New to drawing pixel art? Read <NuxtLink to="/learn/how-to-make-pixel-art">how to make pixel art</NuxtLink> first, then come back to animate what you made.</p>
  </EditorLanding>
</template>
