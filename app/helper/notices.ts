// System notices: the one line of news in the top bar. The first entry is
// the one shown; closing it hides it for a day, and a new notice (put it at
// the top, with a new id) shows again for everyone at once.
export interface SystemNotice {
  id: string
  icon?: string
  iconColor?: string
  /** i18n keys */
  text: string
  cta?: string
  href?: string
}

// Empty for now. The Android launch notice ran here from 20/11 to 22/12;
// the app is offered once, by the Android-only bar at the bottom
// (partial/AndroidBar.vue), not in every visitor's top bar as well.
export const SYSTEM_NOTICES: SystemNotice[] = []
