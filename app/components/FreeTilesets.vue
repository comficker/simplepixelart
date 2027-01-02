<script setup lang="ts">
// Links to the tilesets offered as a free download; nothing while there are
// none. Rendered as one list item or paragraph of the page it sits in.
withDefaults(defineProps<{ tag?: string }>(), {tag: 'p'})
const {data} = useFetch('/api/free-tilesets', {key: 'free-tilesets', default: () => []})
</script>

<template>
  <component :is="tag" v-if="data?.length">
    {{ $t('p_tilesets_id_string.freeTilesets') }}:
    <template v-for="(s, i) in data.slice(0, 5)" :key="s.id_string">{{ i ? ', ' : '' }}<NuxtLinkLocale :to="`/tilesets/${s.id_string}`">{{ s.name }}</NuxtLinkLocale></template>
  </component>
</template>
