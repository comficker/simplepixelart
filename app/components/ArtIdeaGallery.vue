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
      <NuxtLinkLocale :to="`/art/${a.id_string}`" class="idea-card">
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
      <NuxtLinkLocale :to="`/editor?id=${a.id_string}`" rel="nofollow" class="idea-draw">
        <span class="icon icon-pen" aria-hidden="true"/><span>{{ $t('p_easy-pixel-art.drawThis') }}</span>
      </NuxtLinkLocale>
    </li>
  </ul>
</template>

<style scoped>
.idea-gallery {
  margin: 0;
  padding: 0;
  list-style: none;
}

.idea-gallery li {
  position: relative;
  margin: 0;
}

/* The same frame and inset as the other art cards. Set here, not left to
   .card: that rule lives in ItemCard's stylesheet, which a page without an
   ItemCard never loads (a direct visit drew these frameless). */
.idea-card {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  padding: var(--space-3);
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow);
  image-rendering: pixelated;
  --fold-size: 10px;
  -webkit-mask: linear-gradient(225deg, transparent calc(var(--fold-size) * 0.7071 - 0.25px), #000 calc(var(--fold-size) * 0.7071 + 0.25px));
  mask: linear-gradient(225deg, transparent calc(var(--fold-size) * 0.7071 - 0.25px), #000 calc(var(--fold-size) * 0.7071 + 0.25px));
}

/* The folded corner, as on ItemCard. */
.idea-card::after {
  content: "";
  position: absolute;
  top: -1px;
  right: -1px;
  width: var(--fold-size);
  height: var(--fold-size);
  background: linear-gradient(225deg, var(--border) calc(50% + 1.25px), var(--surface-2) calc(50% + 1.75px));
  border-left: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  border-bottom-left-radius: var(--radius-sm);
  pointer-events: none;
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

/* The card's counts chip (.card-stat), as a link. */
.idea-draw {
  position: absolute;
  left: 5px;
  bottom: 5px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 5px;
  font-size: var(--text-2xs);
  font-weight: 700;
  line-height: 1.4;
  color: #fff;
  text-decoration: none;
  background: rgba(0, 0, 0, 0.62);
  border-radius: var(--radius-pill);
}

.idea-draw .icon {
  width: var(--icon-xs);
  height: var(--icon-xs);
}

.idea-draw:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

@media (hover: hover) and (pointer: fine) {
  .idea-draw {
    opacity: 0;
    transition: opacity var(--transition);
  }

  .idea-gallery li:hover .idea-draw,
  .idea-draw:focus-visible {
    opacity: 1;
  }
}

/* Touch: the chip always shows, so the art stops above it. */
@media not ((hover: hover) and (pointer: fine)) {
  .idea-card {
    padding-bottom: calc(var(--space-6) + var(--space-3));
  }
}
</style>
