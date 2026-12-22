<script setup lang="ts">
/** `compact` is the top bar: the project's own accounts are in the sidebar
 *  from 1024px up, so it drops them, and its controls are icons like the rest
 *  of that row. The footer stays as it is -- it is the only place the project
 *  links appear below that width, and it has room for words. */
withDefaults(defineProps<{ compact?: boolean }>(), {compact: false})

const auth = useAuthStore()
const loginModal = useLoginModal()
// Home's hero already has the two calls to action; a lit "Get started" in
// the bar beside them was a third. There the bar offers a plain sign-in.
const routeBase = useRouteBaseName()
const route = useRoute()
const onHome = computed(() => routeBase(route) === 'index')
</script>

<template>
  <div class="social-auth">
    <a
        v-if="!compact"
        href="https://github.com/comficker/simplepixelart"
        target="_blank"
        rel="noopener"
        class="social-ic"
        :title="$t('c_SocialAuth.openSourceOnGithub')"
        :aria-label="$t('c_SocialAuth.githubRepository')"
    >
      <span class="icon icon-github"/>
    </a>
    <a
        v-if="!compact"
        href="https://x.com/comficker"
        target="_blank"
        rel="noopener"
        class="social-ic"
        :title="$t('c_SocialAuth.followOnX')"
        :aria-label="$t('c_SocialAuth.xTwitter')"
    >
      <span class="icon icon-brand-x"/>
    </a>
    <a
        v-if="!compact"
        href="https://www.pinterest.com/pxartmaker/"
        target="_blank"
        rel="noopener"
        class="social-ic"
        :title="$t('c_SocialAuth.followOnPinterest')"
        :aria-label="$t('c_SocialAuth.followOnPinterest')"
    >
      <span class="icon icon-pinterest"/>
    </a>
    <span v-if="!compact" class="social-sep" aria-hidden="true"/>
    <PartialAccountMenu v-if="compact && auth.isLogged"/>
    <NuxtLinkLocale v-else-if="compact" to="/settings" class="hdr-link" :title="$t('common.settings')">
      <span class="icon icon-cog"/>
    </NuxtLinkLocale>
    <NuxtLinkLocale v-else to="/settings" class="social-auth-link">{{ $t('common.settings') }}</NuxtLinkLocale>

    <template v-if="!auth.isLogged">
      <template v-if="compact">
        <span class="social-sep" aria-hidden="true"/>
        <button v-if="onHome" type="button" class="btn social-auth-signin" @click="loginModal.show()">
          {{ $t('c_SocialAuth.login') }}
        </button>
        <button v-else type="button" class="btn primary social-auth-cta" @click="loginModal.show(undefined, 'register')">
          {{ $t('c_SocialAuth.getStarted') }}
        </button>
      </template>
      <template v-else>
        <button type="button" class="social-auth-link" @click="loginModal.show()">{{ $t('c_SocialAuth.login') }}</button>
        <button type="button" class="social-auth-link" @click="loginModal.show(undefined, 'register')">{{ $t('c_LoginModal.createAccount') }}</button>
      </template>
    </template>
  </div>
</template>

<style scoped>
.social-auth {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
}

.social-ic {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: calc(var(--space-6) + var(--space-2));
  height: calc(var(--space-6) + var(--space-2));
  color: var(--muted);
  transition: color var(--transition);
}

.social-ic .icon {
  width: var(--icon-md);
  height: var(--icon-md);
}

.social-sep {
  width: 1px;
  height: 14px;
  background: var(--border);
}

.social-auth-link {
  display: inline-flex;
  align-items: center;
  padding: 0;
  border: 0;
  background: none;
  font-size: inherit;
  font-weight: 600;
  color: var(--foreground);
  cursor: pointer;
  transition: color var(--transition);
}

@media (pointer: coarse) {
  .social-ic,
  .social-auth-link {
    min-height: 32px;
    min-width: 32px;
    justify-content: center;
  }
}

@media (hover: hover) and (pointer: fine) {
  .social-ic:hover,
  .social-auth-link:hover {
    color: var(--primary);
  }
}
</style>
