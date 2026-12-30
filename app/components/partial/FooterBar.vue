<script setup lang="ts">
const year = new Date().getFullYear()
const {t} = useI18n()
const route = useRoute()
const {openFeedback} = useFeedback()

// "Ask AI": open an assistant primed with llms.txt (what the site is and
// where everything lives) and the page the visitor is on, in their language,
// so it asks what they want to make and walks them through it. Logos from Simple Icons (CC0). The icon
// classes are spelled out for the icon scanner, which reads literal names:
// icon-ai-chatgpt icon-ai-claude icon-ai-perplexity icon-ai-google
const AI_LINKS = [
  {key: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/?hints=search&q='},
  {key: 'claude', name: 'Claude', url: 'https://claude.ai/new?q='},
  {key: 'perplexity', name: 'Perplexity', url: 'https://www.perplexity.ai/search?q='},
  {key: 'google', name: 'Google AI Mode', url: 'https://www.google.com/search?udm=50&q='},
] as const
const askAi = computed(() => {
  const prompt = t('c_FooterBar.askAiPrompt', {llms: 'https://simplepixelart.com/llms.txt', url: `https://simplepixelart.com${route.path}`})
  return AI_LINKS.map(a => ({...a, href: a.url + encodeURIComponent(prompt)}))
})
</script>

<template>
  <div class="footer-left">
    <nav class="footer-links" :aria-label="$t('c_FooterBar.footer')">
      <NuxtLink to="/learn/how-to-make-pixel-art">{{ $t('c_FooterBar.tutorial') }}</NuxtLink>
      <NuxtLinkLocale to="/compare">{{ $t('c_FooterBar.compare') }}</NuxtLinkLocale>
      <NuxtLinkLocale to="/contact" target="_blank" rel="noopener">{{ $t('c_FooterBar.contact') }}</NuxtLinkLocale>
      <button type="button" @click="openFeedback('footer')">{{ $t('c_Feedback.title') }}</button>
      <span class="footer-sep" aria-hidden="true"/>
      <NuxtLinkLocale to="/guidelines" target="_blank" rel="noopener">{{ $t('common.guidelines') }}</NuxtLinkLocale>
      <NuxtLinkLocale to="/privacy" target="_blank" rel="noopener">{{ $t('c_FooterBar.privacy') }}</NuxtLinkLocale>
      <NuxtLinkLocale to="/terms" target="_blank" rel="noopener">{{ $t('c_FooterBar.terms') }}</NuxtLinkLocale>
      <NuxtLinkLocale to="/dmca" target="_blank" rel="noopener">{{ $t('common.dmca') }}</NuxtLinkLocale>
    </nav>
    <div class="footer-end">
      <div class="footer-ai">
        <span class="footer-ai-label">{{ $t('c_FooterBar.askAi') }}</span>
        <a
            v-for="a in askAi"
            :key="a.key"
            :href="a.href"
            target="_blank"
            rel="noopener nofollow"
            class="footer-ai-link"
            :title="$t('c_FooterBar.askAiWith', {name: a.name})"
            :aria-label="$t('c_FooterBar.askAiWith', {name: a.name})"
        ><span class="icon" :class="`icon-ai-${a.key}`" aria-hidden="true"/></a>
      </div>
      <span class="footer-sep" aria-hidden="true"/>
      <span class="footer-copy">© {{ year }} SimplePixelArt.com</span>
    </div>
  </div>
</template>

<style scoped>
.footer-left {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  min-width: 0;
  font-size: var(--text-xs);
}

/* The links lead; the AI shortcuts and the copyright close the bar. */
.footer-end {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  margin-left: auto;
}

.footer-copy {
  color: var(--muted);
  white-space: nowrap;
}

/* A short rule between groups. */
.footer-sep {
  width: 1px;
  height: 12px;
  background: var(--border);
}

.footer-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}

.footer-links :is(a, button) {
  display: inline-flex;
  align-items: center;
  color: var(--muted);
  transition: color var(--transition);
}

/* The bar centres itself at this width, but these are flex rows of their own
   and stayed hard left under a centred row of social links. */
@media (max-width: 767px) {
  .footer-left,
  .footer-links {
    justify-content: center;
  }

  .footer-end {
    justify-content: center;
    margin-left: 0;
  }
}

.footer-ai {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--muted);
}

.footer-ai-label {
  white-space: nowrap;
}

.footer-ai-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  color: var(--muted);
  transition: color var(--transition);
}

.footer-ai-link .icon {
  width: 14px;
  height: 14px;
}

@media (hover: hover) and (pointer: fine) {
  .footer-ai-link:hover {
    color: var(--foreground);
  }
}

@media (pointer: coarse) {
  .footer-links :is(a, button) {
    min-height: 32px;
  }
}

@media (hover: hover) and (pointer: fine) {
  .footer-links :is(a, button):hover {
    color: var(--primary);
  }
}
</style>
