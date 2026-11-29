<template>
  <UiModal class="welcome-log" :title="$t('c_WelcomeLog.title')" width="520px" @close="close(false)">
    <!-- A boot log, like the app's first run: one line per thing worth
         knowing, each "installing" for a beat and then reporting ok, a
         cursor at the end. Every line keeps its room from the start, so the
         box opens at full height instead of growing. -->
    <div class="welcome-term" role="log" aria-live="polite">
      <div
          v-for="(l, i) in lines"
          :key="i"
          class="welcome-line"
          :class="{shown: i < shown, privacy: l.privacy}"
          :aria-hidden="i >= shown"
      >
        <span class="welcome-n">{{ String(i + 1).padStart(2, '0') }}</span>
        <span class="welcome-key">{{ l.key }}</span>
        <span class="welcome-note">{{ l.note }}</span>
        <span class="welcome-status" :class="{ok: i < done}">{{ i < done ? 'ok' : spin }}</span>
      </div>
      <div class="welcome-line shown">
        <span class="welcome-n">{{ String(lines.length + 1).padStart(2, '0') }}</span>
        <span class="welcome-cursor" :class="{on: finished && blink}"/>
      </div>
    </div>
    <div class="welcome-actions">
      <button type="button" class="btn" @click="close(false)">{{ $t('c_WelcomeLog.later') }}</button>
      <button type="button" class="btn primary" @click="close(true)">{{ $t('c_WelcomeLog.startDrawing') }}</button>
    </div>
  </UiModal>
</template>

<script setup lang="ts">
const emit = defineEmits<{ close: [] }>()
const {tm, rt} = useI18n()
const localePath = useLocalePath()

// "key · note" rows from the locale; the last one is the AI-training promise
// and is set apart.
const lines = computed(() => {
  const rows = (tm('c_WelcomeLog.lines') as any[]).map(r => rt(r))
  return rows.map((row, i) => {
    const at = row.indexOf('·')
    return {
      key: at < 0 ? '' : row.slice(0, at).trim(),
      note: at < 0 ? row : row.slice(at + 1).trim(),
      privacy: i === rows.length - 1,
    }
  })
})

// Printing: a line appears, spins for a beat, then reports ok while the
// next one appears. Reduced motion prints the whole log at once.
const STEP = 260
const shown = ref(0)
const done = ref(0)
const blink = ref(true)
const frame = ref(0)
const SPIN = ['|', '/', '-', '\\']
const spin = computed(() => SPIN[frame.value % SPIN.length])
const finished = computed(() => done.value >= lines.value.length)
let timer: ReturnType<typeof setInterval> | null = null
let spinner: ReturnType<typeof setInterval> | null = null
let blinker: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  const n = lines.value.length
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    shown.value = done.value = n
  } else {
    shown.value = 1
    timer = setInterval(() => {
      done.value = Math.min(n, done.value + 1)
      if (shown.value < n) shown.value++
      if (done.value >= n && timer) { clearInterval(timer); timer = null }
    }, STEP)
    spinner = setInterval(() => { frame.value++ }, 90)
  }
  blinker = setInterval(() => { blink.value = !blink.value }, 530)
})
onBeforeUnmount(() => {
  for (const t of [timer, spinner, blinker]) if (t) clearInterval(t)
})

function close(start: boolean) {
  try { localStorage.setItem('welcome_seen', '1') } catch { /* private mode */ }
  emit('close')
  if (start) navigateTo(localePath('/editor'))
}
</script>

<style>
/* Teleported with UiModal, so not scoped. */
.welcome-log .welcome-term {
  margin-top: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  background: #1b1b1f;
  color: #e6e1d3;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.55;
}

.welcome-log .welcome-line {
  display: grid;
  grid-template-columns: 1.75rem 4.75rem minmax(0, 1fr) 1.5rem;
  gap: var(--space-2);
  align-items: baseline;
  visibility: hidden;
}

.welcome-log .welcome-line.shown {
  visibility: visible;
}

.welcome-log .welcome-n {
  color: #6f6a5f;
}

.welcome-log .welcome-key {
  overflow: hidden;
  color: #d2b477;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.welcome-log .welcome-note {
  min-width: 0;
}

.welcome-log .welcome-line.privacy .welcome-note {
  color: #fff;
  font-weight: 600;
}

.welcome-log .welcome-status {
  color: #6f6a5f;
  text-align: right;
}

.welcome-log .welcome-status.ok {
  color: #7fd18b;
}

.welcome-log .welcome-cursor {
  display: inline-block;
  width: 0.6em;
  height: 1.1em;
  vertical-align: text-bottom;
  background: transparent;
}

.welcome-log .welcome-cursor.on {
  background: #d2b477;
}

.welcome-log .welcome-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

@media (max-width: 480px) {
  .welcome-log .welcome-line {
    grid-template-columns: 1.5rem 4rem minmax(0, 1fr) 1.25rem;
    gap: var(--space-1);
  }
  .welcome-log .welcome-term {
    font-size: 11.5px;
  }
}
</style>
