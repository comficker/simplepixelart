<script setup lang="ts">
const cmdk = useCommandPalette()
const desktop = useIsDesktop()
const auth = useAuthStore()
const loginModal = useLoginModal()
const menuOpen = ref(false)
</script>
<template>
  <header>
    <div class="container hdr">
      <button
          type="button"
          class="hdr-link hdr-menu"
          :aria-label="$t('nav.menu')"
          aria-haspopup="dialog"
          :aria-expanded="menuOpen"
          @click="menuOpen = true"
      >
        <span class="icon icon-menu"/>
      </button>
      <NuxtLinkLocale to="/" class="brand" :title="$t('common.home')">
        <img src="/logo.svg?v=crayon2" :alt="$t('common.simplePixelArt')" width="32" height="32" class="brand-logo">
        <span class="brand-name">
          <span class="brand-name-stamp">{{ $t('common.simple') }}</span>
          <span class="brand-name-main">{{ $t('common.pixelart') }}</span>
        </span>
      </NuxtLinkLocale>

      <button
          type="button"
          class="hdr-search"
          :title="$t('common.openCommandPalette')"
          @click="cmdk.show()"
      >
        <span class="icon icon-search"/>
        <span class="hdr-search-text">{{ $t('common.search') }}</span>
      </button>

      <div class="hdr-nav">
        <template v-if="desktop === false && auth.isLogged">
          <WalletMenu/>
          <PartialNotifyBell/>
          <PartialAccountMenu feedback/>
        </template>
        <button v-else-if="!auth.isLogged" type="button" class="btn hdr-login" @click="loginModal.show()">
          {{ $t('c_SocialAuth.login') }}
        </button>
      </div>
      <LazyPartialSiteMenu v-if="menuOpen" @close="menuOpen = false"/>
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

/* Menu, logo, a search field and you: everything else is in the menu, named. */
.hdr-menu {
  margin-left: calc(-1 * var(--space-2));
  flex-shrink: 0;
}

.hdr-login {
  height: 36px;
}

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

@media (max-width: 1023px) {
  header .hdr { gap: var(--space-3); }
  header .hdr .brand { margin-left: 0; }
}

@media (max-width: 767px) {
  header .brand { padding: var(--space-1); }
  /* Phones: the logo alone (its alt names the site); the wordmark crowded
     the row. */
  header .brand-name { display: none; }
  .hdr-nav { gap: 0; }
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
