<script setup lang="ts">
// The download of a tileset that declares a licence: what it is, one button
// for the zip, the licence and the credit line to paste.
import {toast} from 'vue-sonner'
import {type TilesetAbout, tilesetCredit, tilesetLicense} from '~/helper/tileset-license'

const props = defineProps<{
  about: TilesetAbout
  name: string
  username?: string
  busy?: boolean
}>()
defineEmits<{ download: [] }>()

const {t} = useI18n()
const license = computed(() => tilesetLicense(props.about))
const credit = computed(() => tilesetCredit(props.about, props.name, props.username))

async function copyCredit() {
  try {
    await navigator.clipboard.writeText(credit.value)
    toast.success(t('p_art_id_string.creditCopied'))
    track('credit_copy', {placement: 'tileset_page'})
  } catch {
    toast.error(credit.value)
  }
}
</script>

<template>
  <div class="tsdl">
    <p v-if="about.desc" class="text-sm">{{ about.desc }}</p>
    <button type="button" class="btn primary" :disabled="busy" @click="$emit('download')">
      <span class="icon icon-download"/>
      <span>{{ busy ? $t('p_tilesets_id_string.preparing') : $t('common.download') }}</span>
    </button>
    <p class="text-xs text-muted">{{ $t('p_tilesets_id_string.downloadHint') }}</p>
    <dl class="art-meta-side">
      <div v-if="license" class="art-meta-row">
        <dt>{{ $t('p_upload.license') }}</dt>
        <dd><a :href="license.url" target="_blank" rel="license noopener" class="art-meta-link">{{ $t(`p_upload.license_${license.key}`) }}</a></dd>
      </div>
      <div class="art-meta-row">
        <dt>{{ $t('p_art_id_string.credit') }}</dt>
        <dd>{{ credit }}</dd>
      </div>
    </dl>
    <button type="button" class="btn" @click="copyCredit">
      <span class="icon icon-content-copy"/>
      <span>{{ $t('p_art_id_string.copyCredit') }}</span>
    </button>
  </div>
</template>

<style scoped>
.tsdl {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.tsdl p {
  margin: 0;
}

.tsdl .btn {
  justify-content: center;
}
</style>
