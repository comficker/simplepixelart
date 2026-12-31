<template>
  <Widget v-if="shown.length" id="easy-pixel-art" :title="$t('p_easy-pixel-art.ideasH')">
    <template #ctl>
      <NuxtLinkLocale to="/easy-pixel-art" class="widget-ctl-btn" :aria-label="`${$t('p_index.viewAll')}: ${$t('p_easy-pixel-art.ideasH')}`">
        <span class="widget-ctl-name">{{ $t('p_index.viewAll') }}</span><span class="icon icon-angle-right"/>
      </NuxtLinkLocale>
    </template>
    <ArtIdeaGallery :items="shown" placement="home_easy"/>
  </Widget>
</template>

<script setup lang="ts">
import type {SharedPage} from '~/types'
import type {EasyArt} from '~~/server/api/home-easy.get'

const {data} = await useFetch<EasyArt[]>('/api/home-easy', {default: () => []})
// Two rows of eight; narrower screens show fewer (.home-library on Home).
const shown = computed(() => (data.value || []).slice(0, 16) as SharedPage[])
</script>
