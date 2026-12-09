<script setup lang="ts">
import {K3_DESK} from '~/composables/useK3Desk'

// Lines a dragged window snapped to (useK3Desk). A component of its own so
// the guides changing mid-drag re-renders only these lines, not the editor
// that hosts the desk.
const desk = inject(K3_DESK, null)
</script>

<template>
  <template v-if="desk">
    <div
        v-for="(g, i) in desk.guides.value"
        :key="i"
        class="k3-guide"
        :class="`k3-guide-${g.axis}`"
        :style="g.axis === 'x' ? {left: `${g.at}px`} : {top: `${g.at}px`}"
        aria-hidden="true"
    />
  </template>
</template>
