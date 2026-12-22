<script setup lang="ts">
import type {SharedPage} from '~/types'

// A gallery of pieces to copy, each with a "Draw this" link into the editor.
// `grid` draws the cell lines over each piece (one per pixel), for pages
// whose readers want to copy a piece square by square.
const props = defineProps<{ items: SharedPage[], grid?: boolean }>()
const artAlt = useArtAlt()
const artImage = useArtImage()
</script>

<template>
  <ul class="results idea-gallery">
    <li v-for="(a, i) in props.items" :key="a.id">
      <NuxtLinkLocale :to="`/art/${a.id_string}`" class="card idea-card">
        <span
            class="idea-art"
            :class="{'idea-grid': grid}"
            :style="{aspectRatio: `${a.width} / ${a.height}`, '--cols': a.width, '--rows': a.height}"
        >
          <img
              :src="artImage(a)"
              :alt="artAlt(a.name, $t('c_Card.pixelArtArtwork'), a)"
              :width="a.width" :height="a.height" :loading="i < 6 ? 'eager' : 'lazy'" decoding="async"
          >
        </span>
      </NuxtLinkLocale>
      <NuxtLinkLocale :to="`/editor?id=${a.id_string}`" rel="nofollow" class="idea-draw text-xs">
        {{ $t('p_easy-pixel-art.drawThis') }}
      </NuxtLinkLocale>
    </li>
  </ul>
</template>

<style scoped>
.prose > .idea-gallery {
  max-width: none;
  padding: 0;
  list-style: none;
}

.idea-gallery li {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
}

.idea-card {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  padding: var(--space-2);
}

.idea-art {
  position: relative;
  display: block;
  /* The card is square: a tall piece narrows so its height fits too. */
  width: min(100%, calc(100% * var(--cols) / var(--rows)));
}

.idea-art img {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
}

/* One line per cell, drawn over the piece. */
.idea-grid::after {
  content: "";
  position: absolute;
  inset: 0;
  background-image:
      linear-gradient(to right, var(--border) 1px, transparent 1px),
      linear-gradient(to bottom, var(--border) 1px, transparent 1px);
  background-size: calc(100% / var(--cols)) calc(100% / var(--rows));
  box-shadow: inset -1px -1px 0 var(--border);
  pointer-events: none;
}

.idea-draw {
  text-align: center;
}
</style>
