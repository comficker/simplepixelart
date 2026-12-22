// Try another icon set without a rebuild: ?icons=pixel picks it and keeps
// it (localStorage) until ?icons=<the default> or ?icons=default. The CSS
// for every set is already there, scoped under html[data-icons="<set>"].
export default defineNuxtPlugin(() => {
  const KEY = 'icon_set'
  const fallback = useRuntimeConfig().public.iconSet as string
  const asked = new URLSearchParams(location.search).get('icons')
  if (asked !== null) {
    if (!asked || asked === 'default' || asked === fallback) localStorage.removeItem(KEY)
    else if (/^[a-z0-9-]+$/.test(asked)) localStorage.setItem(KEY, asked)
  }
  const set = localStorage.getItem(KEY)
  if (set) document.documentElement.dataset.icons = set
  else delete document.documentElement.dataset.icons
})
