// The site's languages, in one place for nuxt.config (i18n), the sitemaps,
// the redirect middleware and og:locale. `language` is what goes in
// hreflang; `og` is og:locale's language_TERRITORY.
// Six markets where pixel art, retro games and indie dev are strongest, then
// Polish and Indonesian, which Search Console showed searching in numbers
// (15k and 11k impressions over 28 days, Dec 2026) before they had a page.
export const LOCALES = [
    {code: 'en', language: 'en', name: 'English', file: 'en.json', og: 'en_US'},
    {code: 'ja', language: 'ja', name: '日本語', file: 'ja.json', og: 'ja_JP'},
    {code: 'zh', language: 'zh-Hans', name: '简体中文', file: 'zh.json', og: 'zh_CN'},
    {code: 'ko', language: 'ko', name: '한국어', file: 'ko.json', og: 'ko_KR'},
    {code: 'es', language: 'es', name: 'Español', file: 'es.json', og: 'es_ES'},
    {code: 'pt', language: 'pt-BR', name: 'Português', file: 'pt.json', og: 'pt_BR'},
    {code: 'ru', language: 'ru', name: 'Русский', file: 'ru.json', og: 'ru_RU'},
    {code: 'pl', language: 'pl', name: 'Polski', file: 'pl.json', og: 'pl_PL'},
    {code: 'id', language: 'id', name: 'Bahasa Indonesia', file: 'id.json', og: 'id_ID'},
] as const

/** Every code but English, which keeps the bare paths. */
export const PREFIXED_LOCALES: string[] = LOCALES.filter(l => l.code !== 'en').map(l => l.code)

/** A path's optional locale prefix ("/ja"), as capture group 1. */
export const LOCALE_PREFIX = `(\\/(?:${PREFIXED_LOCALES.join('|')}))?`
