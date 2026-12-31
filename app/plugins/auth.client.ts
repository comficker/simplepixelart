export default defineNuxtPlugin(() => {
  const auth = useAuthStore()
  // Set by server/middleware/auth-tokens.ts when this visit is a sign-in.
  const fresh = useCookie('auth_fresh')
  if (!fresh.value) return
  useState('auth_fresh', () => false).value = true
  fresh.value = null

  // The editor store is loaded only here, when it is needed: imported
  // statically it sat in the entry bundle of every page.
  if (auth.isLogged) {
    import('~/stores/editor.store')
        .then(({useEditor}) => useEditor().syncLocalToCloud())
        .catch(() => {  })
  }
})
