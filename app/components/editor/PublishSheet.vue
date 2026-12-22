<script setup lang="ts">
import {isPlaceholderTitle} from '~/helper/publish'

// The Publish form of the tileset and tilemap editors: the same fields and
// title rule as the pixel editor's, for pieces that only need a name, an
// optional description and a visibility.
const props = defineProps<{
  heading: string
  name: string
  desc?: string
  withDesc?: boolean
  isPublic: boolean
  busy?: boolean
  // Default names this editor gives, which count as no title.
  defaults?: string[]
}>()
const emit = defineEmits<{
  close: []
  submit: [v: { name: string, desc: string, isPublic: boolean }]
}>()

const {t} = useI18n()
const name = ref(props.name || '')
const desc = ref(props.desc || '')
// The button that opens this says Publish, so Public unless it is changed.
const status = ref<'public' | 'private'>('public')
const titleNeeded = computed(() => status.value === 'public' && isPlaceholderTitle(name.value, props.defaults))
const action = computed(() => t(status.value === 'public' ? 'common.publish' : 'common.save'))

function submit() {
  if (titleNeeded.value || props.busy) return
  emit('submit', {name: name.value.trim(), desc: desc.value.trim(), isPublic: status.value === 'public'})
}
</script>

<template>
  <UiModal @close="emit('close')">
    <h3 class="publish-heading">{{ heading }}</h3>
    <form class="publish-form" @submit.prevent="submit">
      <div>
        <label class="publish-label" for="publish-sheet-title">{{ $t('common.title') }}</label>
        <input
            id="publish-sheet-title"
            v-model="name"
            type="text"
            maxlength="60"
            class="publish-input"
            :placeholder="$t('c_PXEditor.whatDoesItShow')"
            :aria-invalid="titleNeeded || undefined"
            aria-describedby="publish-sheet-hint"
        />
        <p v-if="titleNeeded" id="publish-sheet-hint" class="text-2xs text-muted">{{ $t('c_PXEditor.titleNeeded') }}</p>
      </div>
      <div v-if="withDesc">
        <label class="publish-label" for="publish-sheet-desc">{{ $t('common.description') }}</label>
        <textarea
            id="publish-sheet-desc"
            v-model="desc"
            rows="2"
            maxlength="500"
            class="publish-input publish-textarea"
            :placeholder="$t('c_PXEditor.aSentenceOrTwoAboutIt')"
        />
      </div>
      <div class="publish-status-row">
        <label class="publish-label" for="publish-sheet-status">{{ $t('common.status') }}</label>
        <select id="publish-sheet-status" v-model="status" class="publish-input">
          <option value="public">{{ $t('c_PXEditor.publicListedInTheGallery') }}</option>
          <option value="private">{{ $t('common.private') }}</option>
        </select>
      </div>
      <div class="publish-actions">
        <button type="submit" class="btn primary block" :disabled="titleNeeded || busy">
          <span class="icon" :class="status === 'public' ? 'icon-earth' : 'icon-earth-off'"/>
          <span>{{ action }}</span>
        </button>
      </div>
    </form>
  </UiModal>
</template>
