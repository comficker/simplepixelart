/**
 * Where a link worded "easy pixel art" goes. In English that search lands on
 * Home (#4-7) while /easy-pixel-art sits at #31-44 (GSC 12/2026), so the words
 * point at Home's easy pieces. In Polish, Russian and Korean the page itself
 * ranks, so other languages keep it.
 */
export function useEasyArtLink() {
  const {locale} = useI18n()
  return computed(() => locale.value === 'en' ? '/#easy-pixel-art' : '/easy-pixel-art')
}
