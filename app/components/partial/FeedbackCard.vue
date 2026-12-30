<script setup lang="ts">
import {toast} from 'vue-sonner'

// One tap to rate how it went, an optional note, send -- in the shared modal
// chrome (chips like the tip dialog, fields like the collection editor).
// Mounted once in app.vue and opened through useFeedback(): from the header,
// the command palette, or once after the first export. Goes to the backend
// (read on the ninosaur dashboard); GA only gets the rating and whether a
// note was written, never the note itself.
const {open, trigger} = useFeedback()

const {t, locale} = useI18n()
const route = useRoute()
const localePath = useLocalePath()

const RATINGS = ['easy', 'ok', 'hard'] as const
const rating = ref<typeof RATINGS[number] | ''>('')
// "Hard" alone says little; one more tap says where. Kept in the feedback's
// meta (hard_area) so the dashboard can count them.
const HARD_AREAS = ['colors', 'layers', 'mobile', 'finding', 'other'] as const
const hardArea = ref<typeof HARD_AREAS[number] | ''>('')
const text = ref('')
const sending = ref(false)
const sent = ref(false)
// About a third of the notes are prompts ("Goku super saiyan", "a black
// character, idle"): people asking us to draw it for them. When the note
// reads like one -- no question, none of the words people use to report a
// problem, and short when a rating came with it -- the thanks offers the
// Generator with the note as its prompt.
const FEEDBACK_WORDS = /\b(can'?t|cannot|could ?n'?t|bug|error|crash|fix|how|why|love|like|great|good|bad|hard|easy|app|site|website|tool|button|save|export|eraser|undo|layers?|thanks?)\b|no puedo|não consigo|nao consigo|не могу|не работает|无法|不能|怎么|为什么|找不到|colou?rs?|palette|cores|colores|цвет|できない|どこ|色が|少な|難し|使いにく|颜色|难用|好用|喜欢|안 ?돼|어떻게|색이/i
const sentPrompt = ref('')
// The Generator can be switched off on the server; then the thanks offers what
// works today instead of a page that says it is offline.
const generatorOn = ref(false)
async function checkGenerator() {
  try {
    generatorOn.value = !!(await useNativeFetch<any>('/coloring/economy/')).ai_image_enabled
  } catch { generatorOn.value = false }
}
function looksLikePrompt(note: string, rated: boolean) {
  const words = note.split(/\s+/).filter(Boolean).length
  return note.length >= 3 && note.length <= 300 && !/[?？]/.test(note) && !FEEDBACK_WORDS.test(note) && words <= (rated ? 6 : 40)
}
function openGenerator() {
  track('generator_open', {placement: 'feedback'})
  open.value = false
  navigateTo(localePath({path: '/generator', query: {prompt: sentPrompt.value, from: 'feedback'}}))
}
function goInstead(path: '/converter' | '/arts') {
  open.value = false
  navigateTo(localePath(path))
}

watch(open, (v) => {
  if (!v) return
  rating.value = ''
  hardArea.value = ''
  text.value = ''
  sent.value = false
  sentPrompt.value = ''
})

async function send() {
  if (sending.value || (!rating.value && !text.value.trim())) return
  sending.value = true
  try {
    await useNativeFetch('/coloring/feedback/', {
      method: 'POST',
      body: {
        rating: rating.value,
        text: text.value.trim(),
        context: {
          trigger: trigger.value,
          route: String(route.name ?? '').split('___')[0],
          platform: window.matchMedia('(pointer: coarse)').matches ? 'web_touch' : 'web',
          locale: locale.value,
          ...(rating.value === 'hard' && hardArea.value ? {hard_area: hardArea.value} : {}),
        },
      },
    })
    track('feedback', {
      rating: rating.value || 'none', has_text: !!text.value.trim(), trigger: trigger.value,
      ...(rating.value === 'hard' && hardArea.value ? {hard_area: hardArea.value} : {}),
    })
    const note = text.value.trim()
    const prompt = looksLikePrompt(note, !!rating.value)
    if (prompt) await checkGenerator()
    sent.value = true
    if (prompt) sentPrompt.value = note
    else setTimeout(() => { open.value = false }, 1600)
  } catch (e) {
    track('feedback_failed', {reason: failReason(e)})
    toast.error(t('c_Feedback.sendFailed'))
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <UiModal
      v-if="open"
      :title="trigger === 'export' ? $t('c_Feedback.afterExport') : trigger === 'leave' ? $t('c_Feedback.onLeave') : $t('c_Feedback.general')"
      @close="open = false"
  >
    <template v-if="sent">
      <p class="publish-sub">{{ $t('c_Feedback.thanks') }}</p>
      <template v-if="sentPrompt">
        <p class="publish-sub">{{ generatorOn ? $t('c_Feedback.promptHint') : $t('c_Feedback.promptHintOff') }}</p>
        <div v-if="!generatorOn" class="publish-actions stacked">
          <button class="btn block" @click="goInstead('/arts')">{{ $t('c_Feedback.openArts') }}</button>
          <button class="btn primary block" @click="goInstead('/converter')">
            <span class="icon icon-image" aria-hidden="true"/>{{ $t('nav.converter') }}
          </button>
        </div>
        <div v-else class="publish-actions">
          <button class="btn block" @click="open = false">{{ $t('common.close') }}</button>
          <button class="btn primary block" @click="openGenerator">
            <span class="icon icon-auto-fix" aria-hidden="true"/>{{ $t('c_Feedback.openGenerator') }}
          </button>
        </div>
      </template>
    </template>
    <template v-else>
      <div class="publish-form">
        <div class="onb-chips" role="group" :aria-label="$t('c_Feedback.title')">
          <button
              v-for="r in RATINGS" :key="r"
              type="button"
              class="onb-chip"
              :class="{active: rating === r}"
              :aria-pressed="rating === r"
              @click="rating = rating === r ? '' : r"
          >{{ $t('c_Feedback.' + r) }}</button>
        </div>
        <div v-if="rating === 'hard'">
          <span class="publish-label">{{ $t('c_Feedback.whereHard') }}</span>
          <div class="onb-chips" role="group" :aria-label="$t('c_Feedback.whereHard')">
            <button
                v-for="a in HARD_AREAS" :key="a"
                type="button"
                class="onb-chip"
                :class="{active: hardArea === a}"
                :aria-pressed="hardArea === a"
                @click="hardArea = hardArea === a ? '' : a"
            >{{ $t('c_Feedback.hard_' + a) }}</button>
          </div>
        </div>
        <div>
          <label class="publish-label" for="feedback-note">{{ $t('c_Feedback.note') }}</label>
          <textarea
              id="feedback-note"
              v-model="text"
              rows="3"
              maxlength="2000"
              class="publish-input"
              :placeholder="$t('c_Feedback.notePlaceholder')"
          />
        </div>
      </div>
      <div class="publish-actions">
        <button class="btn block" :disabled="sending" @click="open = false">
          {{ $t('common.cancel') }}
        </button>
        <button class="btn primary block" :disabled="sending || (!rating && !text.trim())" @click="send">
          {{ $t('c_Feedback.send') }}
        </button>
      </div>
    </template>
  </UiModal>
</template>
