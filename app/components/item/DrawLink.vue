<script setup lang="ts">
// "Draw this": opens a gallery piece in the editor as a remix. Sits over a
// card, inside a `.has-draw` wrapper (a card is a link, so it cannot hold one).
const {value, placement} = defineProps<{
  value: {id_string: string, name?: string, creator?: any, user?: any}, placement: string
}>()
const auth = useAuthStore()
const openInEditor = useOpenInEditor()

function open(e: MouseEvent) {
  const owner = value.creator?.username || value.user?.username
  if (!owner || owner !== auth.logged?.username) track('art_remix', {placement})
  openInEditor(value.id_string, e)
}
</script>

<template>
  <button
      type="button"
      class="draw-link"
      :aria-label="`${$t('p_easy-pixel-art.drawThis')}: ${value.name || value.id_string}`"
      @click="open"
      @mousedown.middle.prevent
      @auxclick.middle="open"
  >
    <span class="icon icon-pen" aria-hidden="true"/><span>{{ $t('p_easy-pixel-art.drawThis') }}</span>
  </button>
</template>

<style>
.has-draw {
  position: relative;
}

/* The card's counts chip (.card-stat), as a link. */
.draw-link {
  position: absolute;
  top: 5px;
  left: 5px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 5px;
  font-size: var(--text-2xs);
  font-weight: 700;
  line-height: 1.4;
  color: #fff;
  background: rgba(0, 0, 0, 0.62);
  border-radius: var(--radius-pill);
}

.draw-link .icon {
  width: var(--icon-xs);
  height: var(--icon-xs);
}

.draw-link:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

/* Desktop: waits for the pointer, and takes the GIF/AI labels' corner. */
@media (hover: hover) and (pointer: fine) {
  .draw-link {
    opacity: 0;
    transition: opacity var(--transition);
  }

  .has-draw .card-badges {
    transition: opacity var(--transition);
  }

  .has-draw:hover .draw-link,
  .draw-link:focus-visible {
    opacity: 1;
  }

  .has-draw:hover .card-badges {
    opacity: 0;
  }
}

/* Touch: always on, so the art starts under it and the labels move right down. */
@media not ((hover: hover) and (pointer: fine)) {
  .draw-link {
    padding: var(--space-1) var(--space-2);
  }

  .has-draw .card .inside {
    padding-top: calc(2 * var(--space-6) + var(--space-1));
  }

  .has-draw .card-badges {
    top: calc(2 * var(--space-6) + var(--space-1));
  }
}
</style>
