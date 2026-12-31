// Opens a piece in the editor from a button. /editor?id= pages are noindex,
// so a gallery full of links to them only feeds crawlers URLs to discard.
// Ctrl/Cmd-click and the middle button open a new tab, as a link would.
export function useOpenInEditor() {
  const localePath = useLocalePath()
  return (id: string, e?: MouseEvent) => {
    const url = localePath(`/editor?id=${id}`)
    if (e && (e.metaKey || e.ctrlKey || e.button === 1)) window.open(url, '_blank', 'noopener')
    else navigateTo(url)
  }
}
