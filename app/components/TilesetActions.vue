<script setup lang="ts">
// What to do with a tileset besides downloading it: side by side, each on its
// own line only when the labels do not fit.
defineProps<{
  primary?: boolean
  opening?: boolean
  editId?: string
}>()
defineEmits<{ paint: []; draw: [] }>()
</script>

<template>
  <div class="art-actions tsa">
    <button type="button" class="btn" :class="{primary}" :disabled="opening" @click="$emit('paint')">
      <span class="icon icon-grid"/>
      <span>{{ opening ? $t('p_tilesets_id_string.opening') : $t('p_tilesets_id_string.paintMap') }}</span>
    </button>
    <button type="button" class="btn" @click="$emit('draw')">
      <span class="icon icon-pen"/>
      <span>{{ $t('p_tilesets_id_string.drawWithTiles') }}</span>
    </button>
    <NuxtLinkLocale v-if="editId" :to="`/tilesets/editor?id=${editId}`" class="btn">
      <span class="icon icon-pencil"/>
      <span>{{ $t('common.editTileset') }}</span>
    </NuxtLinkLocale>
  </div>
</template>

<style scoped>
.tsa .btn {
  white-space: nowrap;
}
</style>
