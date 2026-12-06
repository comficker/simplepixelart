export default defineNuxtPlugin(() => {
  const auth = useAuthStore()
  const route = useRoute()

  // The editor store is loaded only here, when it is needed: imported
  // statically it sat in the entry bundle of every page.
  if (auth.isLogged && route.query.access_token) {
    import('~/stores/editor.store')
        .then(({useEditor}) => useEditor().syncLocalToCloud())
        .catch(() => {  })
  }
})
