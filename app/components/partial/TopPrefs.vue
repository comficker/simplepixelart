<script setup lang="ts">
const {current, themes, locale, localeList, pickTheme, pickLocale} = useSitePrefs()
const {openFeedback} = useFeedback()
const currentLocale = computed(() =>
    localeList.value.find(l => l.code === locale.value)?.name || locale.value)
</script>

<template>
  <button type="button" class="hdr-link" :title="$t('c_Feedback.title')" :aria-label="$t('c_Feedback.title')" @click="openFeedback('header')">
    <span class="icon icon-chat"/>
  </button>

  <ui-dropdown-menu position="right" :label="$t('c_TopPrefs.theme')">
    <button type="button" class="hdr-link" :title="$t('c_TopPrefs.theme')">
      <span class="icon icon-palette"/>
    </button>
    <template #menu>
      <div class="file-menu">
        <div class="file-menu-item file-menu-heading">{{ $t('c_TopPrefs.theme') }}</div>
        <button v-for="t in themes" :key="t.id" class="file-menu-item" @click="pickTheme(t.id)">
          <span class="file-menu-label">
            <span>{{ $t(t.i18n) }}</span>
            <span v-if="current === t.id" class="icon icon-check"/>
          </span>
        </button>
      </div>
    </template>
  </ui-dropdown-menu>

  <ui-dropdown-menu position="right" :label="$t('c_TopPrefs.language')">
    <button type="button" class="hdr-link" :title="`${$t('c_TopPrefs.language')}: ${currentLocale}`">
      <span class="icon icon-earth"/>
    </button>
    <template #menu>
      <div class="file-menu">
        <div class="file-menu-item file-menu-heading">{{ $t('c_TopPrefs.language') }}</div>
        <button
            v-for="l in localeList"
            :key="l.code"
            class="file-menu-item"
            @click="pickLocale(l.code)"
        >
          <span class="file-menu-label">
            <span>{{ l.name }}</span>
            <span v-if="l.code === locale" class="icon icon-check"/>
          </span>
        </button>
      </div>
    </template>
  </ui-dropdown-menu>
</template>
