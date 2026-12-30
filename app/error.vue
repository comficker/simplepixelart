<script setup lang="ts">
const props = defineProps<{
  error: {
    statusCode: number
    message: string
  }
}>()

// error.vue replaces app.vue, so nothing else sets the theme here; without
// this the page fell back to :root, which is the Game Boy palette.
useTheme()
const {t} = useI18n()
const {openFeedback} = useFeedback()

const is404 = computed(() => props.error.statusCode === 404)
const heading = computed(() => is404.value ? t('c_error.heading404') : t('c_error.headingError'))
const sub = computed(() =>
    is404.value
        ? t('c_error.sub404')
        : t('c_error.subError')
)

useHead({
  title: () => is404.value ? t('c_error.title404') : t('c_error.titleError'),
  meta: [
    {name: 'robots', content: 'noindex, follow'},
  ],
})

const handleError = () => clearError({ redirect: '/' })
</script>

<template>
  <div class="err-wrap">
    <section class="err-card">
      <div class="err-art" aria-hidden="true">
        <div class="err-grid">
          <span v-for="n in 36" :key="n" class="err-pix" :style="{ animationDelay: `${(n % 7) * 60}ms` }"/>
        </div>
        <div class="err-code">{{ error.statusCode }}</div>
      </div>
      <h1 class="err-title">{{ heading }}</h1>
      <p class="err-sub">{{ sub }}</p>
      <div class="err-actions">
        <button class="btn primary" @click="handleError">
          <span class="icon icon-square"/>
          <span>{{ $t('c_error.backToHome') }}</span>
        </button>
        <NuxtLinkLocale to="/arts" class="btn">
          <span class="icon icon-search"/>
          <span>{{ $t('common.browseGallery') }}</span>
        </NuxtLinkLocale>
        <button type="button" class="btn" @click="openFeedback('footer')">
          <span class="icon icon-chat"/>
          <span>{{ $t('c_Feedback.title') }}</span>
        </button>
      </div>
    </section>
    <PartialFeedbackCard/>
  </div>
</template>

<style scoped>
.err-wrap {
  min-height: calc(100vh - 200px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 3rem var(--space-4);
}

.err-card {
  max-width: 520px;
  width: 100%;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-5);
}

.err-art {
  position: relative;
  width: 168px;
  height: 168px;
  margin-bottom: var(--space-2);
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
  background:
    linear-gradient(135deg, color-mix(in oklab, var(--primary) 8%, transparent), transparent 70%),
    var(--surface);
  overflow: hidden;
}

.err-grid {
  position: absolute;
  inset: var(--space-2);
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  grid-template-rows: repeat(6, 1fr);
  gap: var(--space-1);
  opacity: 0.55;
}

.err-pix {
  background: color-mix(in oklab, var(--primary) 60%, var(--foreground));
  border-radius: var(--radius-sm);
  opacity: 0;
  animation: errPix 2.4s cubic-bezier(.4,0,.2,1) infinite;
}

@keyframes errPix {
  0%, 30%   { opacity: 0; transform: scale(0.5); }
  45%, 70%  { opacity: 0.9; transform: scale(1); }
  100%      { opacity: 0; transform: scale(0.5); }
}

.err-code {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: calc(var(--text-4xl) * 1.6);
  font-weight: 800;
  font-variation-settings: "wght" 800;
  letter-spacing: -0.04em;
  color: var(--foreground);
  background: linear-gradient(
      135deg,
      var(--foreground) 0%,
      color-mix(in oklab, var(--foreground) 60%, var(--primary)) 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  text-shadow: 3px 3px 0 color-mix(in oklab, var(--primary) 25%, transparent);
  pointer-events: none;
  z-index: 1;
}

.err-title {
  font-size: var(--text-2xl);
  font-weight: 800;
  letter-spacing: -0.025em;
  color: var(--foreground);
}

.err-sub {
  color: var(--muted);
  max-width: 38ch;
  font-size: var(--text-sm);
}

.err-actions {
  display: flex;
  gap: 0.625rem;
  margin-top: var(--space-1);
  flex-wrap: wrap;
  justify-content: center;
}

@media (prefers-reduced-motion: reduce) {
  .err-pix { animation: none; opacity: 0.4; }
}
</style>
