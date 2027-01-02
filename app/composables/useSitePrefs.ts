/** Theme and language, changed from the top bar or from the phone menu. */
export default function useSitePrefs() {
  const {current, setTheme, themes} = useTheme() as any
  const {t, locale, locales} = useI18n()
  const switchLocalePath = useSwitchLocalePath()
  const router = useRouter()
  const veil = useRebuildVeil()

  const localeList = computed(() => locales.value as { code: string; name: string }[])

  function pickTheme(id: string) {
    const th = themes.find((x: any) => x.id === id)
    if (!th || id === current.value) return
    setTheme(id)
    veil.run(t('c_TopPrefs.applyingTheme', {name: t(th.i18n)}))
  }

  function pickLocale(code: string) {
    const l = localeList.value.find(x => x.code === code)
    if (!l || code === locale.value) return
    // The navigation refetches the page in the new language; the veil stays up
    // until that lands, even if it outruns the floor.
    veil.run(t('c_TopPrefs.switchingTo', {name: l.name}), () => router.push(switchLocalePath(code as any)))
  }

  return {current, themes, locale, localeList, pickTheme, pickLocale}
}
