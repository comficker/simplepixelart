// Keeps page translators (Chrome/Edge translate, Immersive Translate) off a
// live tool. They swap Vue's text nodes for their own, and the next patch
// hits a node that is gone: the `null (reading 'nextSibling' / 'insertBefore'
// / 'emitsOptions')` and `setting 'nodeValue'` errors from the editor, all
// from translated sessions. The UI is already localised in nine languages.
// Set on <html> (teleported panels sit outside the tool's root) and taken
// off again when the tool unmounts, so the article pages stay translatable.
export function useNoTranslate() {
  // Both forms: `translate="no"` is the standard, `notranslate` the class
  // the extensions also skip.
  onMounted(() => {
    document.documentElement.setAttribute('translate', 'no')
    document.documentElement.classList.add('notranslate')
  })
  onBeforeUnmount(() => {
    document.documentElement.removeAttribute('translate')
    document.documentElement.classList.remove('notranslate')
  })
}
