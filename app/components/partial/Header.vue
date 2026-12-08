<script setup lang="ts">
const cmdk = useCommandPalette()
const desktop = useIsDesktop()
const {openFeedback} = useFeedback()
const auth = useAuthStore()
const isMac = ref(true)
onMounted(() => {
  isMac.value = /Mac|iPhone|iPad/.test(navigator.platform)
})

function openCommandPalette() {
  cmdk.show()
}
</script>
<template>
  <header>
    <div class="container hdr">
      <NuxtLinkLocale to="/" class="brand" :title="$t('common.home')">
        <img src="/logo.svg?v=crayon2" :alt="$t('common.simplePixelArt')" width="32" height="32" class="brand-logo">
        <span class="brand-name">
          <span class="brand-name-stamp">{{ $t('common.simple') }}</span>
          <span class="brand-name-main">{{ $t('common.pixelart') }}</span>
        </span>
      </NuxtLinkLocale>

      <!-- Phones: a search field beside the logo; tapping it opens the
           command palette (the field itself never takes input). -->
      <button
          type="button"
          class="hdr-search"
          :title="$t('common.openCommandPalette')"
          @click="openCommandPalette"
      >
        <span class="icon icon-search"/>
        <span class="hdr-search-text">{{ $t('common.search') }}</span>
      </button>

      <nav class="hdr-nav" :aria-label="$t('common.primary')">
        <NuxtLinkLocale to="/arts" class="hdr-link" :title="$t('nav.discovery')">
          <span class="icon icon-explore"/>
          <span class="hdr-link-label">{{ $t('nav.discovery') }}</span>
        </NuxtLinkLocale>
        <NuxtLinkLocale to="/challenges" class="hdr-link" :title="$t('common.weeklyChallenges')">
          <span class="icon icon-flag"/>
          <span class="hdr-link-label">{{ $t('nav.challenges') }}</span>
        </NuxtLinkLocale>
        <NuxtLinkLocale to="/work" class="hdr-link" :title="$t('nav.yourWork')">
          <span class="icon icon-workspace"/>
          <span class="hdr-link-label">{{ $t('nav.yourWork') }}</span>
        </NuxtLinkLocale>
        <button v-if="!(desktop === false && auth.isLogged)" type="button" class="hdr-link" :title="$t('c_Feedback.title')" @click="openFeedback('header')">
          <span class="icon icon-chat"/>
          <span class="hdr-link-label">{{ $t('c_Feedback.title') }}</span>
        </button>
        <span class="hdr-divider" aria-hidden="true"/>
        <!-- Phones: balance, notifications, then the account menu (with
             settings and log out); the desktop bar has the same order. -->
        <template v-if="desktop === false">
          <WalletMenu/>
          <PartialNotifyBell/>
          <PartialAccountMenu feedback/>
        </template>
        <button
            type="button"
            class="cmdk-trigger"
            :title="$t('c_Header.openCommandPaletteThemesNavigation')"
            :aria-label="$t('common.openCommandPalette')"
            @click="openCommandPalette"
        >
          <span class="icon icon-search"/>
          <span class="cmdk-hint">
            <kbd class="kbd kbd-on-surface">{{ isMac ? '⌘' : 'Ctrl' }}</kbd><kbd class="kbd kbd-on-surface">K</kbd>
          </span>
        </button>
      </nav>
    </div>
  </header>
</template>

<style>

header .hdr {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-height: 56px;
}

.hdr-nav {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.hdr-divider {
  width: 1px;
  align-self: stretch;
  margin: var(--space-1) 2px;
  background: var(--border);
}

header .brand {
  margin-left: calc(var(--space-2) * -1);
  display: inline-flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-1) 6px;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

/* The logo tile at 32px: its pencil cells are whole 4px squares. */
header .brand-logo {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  image-rendering: pixelated;
}

header .brand-name {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  font-family: var(--font-display);
  font-size: var(--text-xl);
  line-height: 1;
  white-space: nowrap;
}

header .brand-name-stamp {
  display: inline-block;
  padding: 3px 7px 3px var(--space-2);
  transform: rotate(-2deg);
  font-size: var(--text-2xs);
  font-weight: 800;
  font-variation-settings: "wght" 800;
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: var(--primary-foreground);
  background: var(--primary-fill);
  border-radius: var(--radius-sm);
}

header .brand-name-main {
  display: block;
  font-size: var(--text-base);
  font-weight: 800;
  font-variation-settings: "wght" 800;
  letter-spacing: -0.04em;
  color: var(--foreground);
}

.hdr-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius);
  font-size: var(--text-sm);
  font-weight: 600;
  white-space: nowrap;
  transition: color 160ms ease, background 160ms ease;
  -webkit-tap-highlight-color: transparent;
}

.hdr-link > .icon {
  width: var(--icon-md);
  height: var(--icon-md);
  flex-shrink: 0;
}

@media (hover: hover) and (pointer: fine) {
  .hdr-link:hover {
    color: var(--foreground);
    background: color-mix(in oklab, var(--surface) 60%, transparent);
  }
}

.hdr-link.router-link-active {
  color: var(--foreground);
  background: var(--surface);
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--primary) 35%, transparent);
}

.hdr-link.router-link-active .icon {
  color: var(--primary);
}

.cmdk-trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: 7px 10px;

  margin-right: -10px;
  background: transparent;
  border: 0;
  border-radius: var(--radius);
  color: var(--muted);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: color 160ms ease, background 160ms ease, transform 160ms ease;
}

.cmdk-trigger:hover {
  color: var(--foreground);
  background: color-mix(in oklab, var(--surface) 60%, transparent);
}

.cmdk-trigger:active { transform: scale(0.97); }

.cmdk-trigger > .icon { width: var(--icon-lg); height: var(--icon-lg); }

.cmdk-hint {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

@media (max-width: 767px) {
  header .hdr { gap: var(--space-3); min-height: 56px; }
  header .brand { gap: var(--space-3); padding: var(--space-1); }
  /* Phones: the logo alone (its alt names the site); the wordmark crowded
     the row once the icon buttons and the bell joined it. */
  header .brand-name { display: none; }
  .hdr-nav { gap: 0; }
  .hdr-link { padding: 7px 9px; }
  /* The search moves beside the logo as a field; the icon at the row's end
     would only repeat it. */
  header .hdr-nav .cmdk-trigger { display: none; }
  header .hdr-divider { display: none; }
  .hdr-search {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: 36px;
    padding: 0 var(--space-3);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    /* --muted on the surface failed contrast (Lighthouse). */
    color: color-mix(in oklab, var(--foreground) 72%, var(--surface));
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }
  .hdr-search:active { border-color: var(--primary); }
  .hdr-search > .icon { flex-shrink: 0; width: var(--icon-md); height: var(--icon-md); }
  .hdr-search-text { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .hdr-nav { margin-left: 0; }
}

@media (min-width: 768px) {
  .hdr-search { display: none; }
}

/* Signed in, the bell and the balance join the row, and on a 360px phone it
   ran 8px past the screen, so the whole page scrolled sideways. */
@media (max-width: 479px) {
  .hdr-link { padding-left: var(--space-2); padding-right: var(--space-2); }
}

/* Icon-only below 1024px (the labels hide): a square button with the icon
   centred and at the 20px the search icon uses. The padding rules above left
   a 16px icon off-centre in a 32px box. */
@media (max-width: 1023px) {
  .hdr-link { justify-content: center; width: 36px; height: 36px; padding: 0; }
  .hdr-link > .icon { width: var(--icon-lg); height: var(--icon-lg); }
}

@media (max-width: 400px) {
  .hdr-link { width: 34px; height: 34px; }
}

</style>
