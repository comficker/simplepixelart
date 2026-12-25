import {CONSENT_KEY, CONSENT_ZONES} from './app/helper/consent';
import {LOCALES as SITE_LOCALES} from './app/helper/locales';
import {MERGED_TAGS} from './app/helper/thin-tags';
import {WINDOWS_APP_HEAD} from './app/helper/windows-app';

const adsEnabled = process.env.NUXT_PUBLIC_ADS_ENABLED !== 'false';

const LOCALES = SITE_LOCALES.map(({code, language, name, file}) => ({code, language, name, file}));

// A 301 for the bare path and each locale prefix (English keeps bare paths).
function localizedRedirects(from: string, to: string) {
    const rules: Record<string, {redirect: {to: string, statusCode: 301}}> = {};
    for (const {code} of LOCALES) {
        const p = code === 'en' ? '' : `/${code}`;
        rules[p + from] = {redirect: {to: p + to, statusCode: 301}};
    }
    return rules;
}

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
    compatibilityDate: '2025-07-15',
    // DevTools costs a few hundred MB and a slower dev server; turn it on
    // here when you need it.
    devtools: {enabled: false},
    // NuxtLink fetched every linked page's code as soon as the link scrolled
    // into view: the home page pulled the whole editor (~226 KB) and a dozen
    // tool pages on a phone before anyone tapped. Prefetch on hover/focus/
    // touch instead -- still ahead of the click, without the waste.
    experimental: {
        defaults: {
            nuxtLink: {prefetchOn: {visibility: false, interaction: true}},
        },
    },
    modules: ['@pinia/nuxt', '@nuxtjs/i18n'],
    i18n: {
        // Subdirectories, not a cookie: a language only earns traffic if Google
        // has a URL of its own to index for it. English keeps the bare paths so
        // nothing it already ranks for moves.
        strategy: 'prefix_except_default',
        defaultLocale: 'en',
        // Message fallback is a vue-i18n option, not a module one -- the
        // module's own fallbackLocale belongs to browser detection.
        vueI18n: './i18n.config.ts',
        locales: LOCALES,
        lazy: true,
        bundle: {optimizeTranslationDirective: false},
        // README/FAQ copy is prose with inline markup, rendered through v-html.
        // The compiler rejects HTML in messages by default, which 404s the locale chunk.
        compilation: {strictMessage: false, escapeHtml: false},
        // No automatic redirect: a visitor who lands on an English URL from
        // search should stay on it, or the ranking page bounces them away.
        detectBrowserLanguage: false,
        baseUrl: 'https://simplepixelart.com',
    },
    nitro: {
        // Pre-compress hashed assets at build so nginx's gzip_static can serve
        // them without compressing on every request. Brotli is off: nginx 1.18
        // on the box has no brotli module (and Debian ships none for it), so
        // the 96 .br files it produced were 664 KB deployed and never read.
        // Cloudflare is what would serve brotli, and it cannot -- gzip_static
        // hands it a gzip body, which it passes through rather than
        // recompressing. Turning gzip_static off would get brotli from the
        // edge; that trade is a deploy-side decision, not a build one.
        compressPublicAssets: {gzip: true, brotli: false},
        routeRules: {
            // Static files from public/ went out with no cache-control, so
            // browsers and Cloudflare revalidated fonts and art on every visit
            // (Lighthouse: 47 resources with no cache lifetime).
            '/fonts/**': {headers: {'cache-control': 'public, max-age=2592000, stale-while-revalidate=604800'}},
            '/images/**': {headers: {'cache-control': 'public, max-age=604800, stale-while-revalidate=604800'}},
            // Always asked for anew, or a fix would wait behind Cloudflare.
            '/windows-sw.js': {headers: {'cache-control': 'no-cache'}},
            '/windows-app-files.json': {headers: {'cache-control': 'no-cache'}},
            '/logo.svg': {headers: {'cache-control': 'public, max-age=604800'}},
            '/icons/**': {headers: {'cache-control': 'public, max-age=604800, stale-while-revalidate=604800'}},
            // Old color-tool slugs → keyword-rich slugs (permanent 301).
            '/palettes/extract': {redirect: {to: '/palettes/color-palette-from-image', statusCode: 301}},
            '/palettes/scheme': {redirect: {to: '/palettes/color-palette-from-color', statusCode: 301}},
            // Tools renamed after the thing they are, not the verb (301 so the
            // old URLs keep whatever they have earned).
            ...localizedRedirects('/generate', '/generator'),
            ...localizedRedirects('/convert', '/converter'),
            // "easy" is no tag, so /arts/easy rendered the easy-pixel-art copy
            // under a 404. Searchers type it; send them to the real page.
            ...localizedRedirects('/pixel-art-ideas', '/ideas'),
            ...localizedRedirects('/sprite-sheet-splitter', '/tilesets/slicer'),
        ...localizedRedirects('/arts/easy', '/easy-pixel-art'),
            ...Object.assign({}, ...Object.entries(MERGED_TAGS).map(([from, to]) =>
                localizedRedirects(`/arts/${from}`, `/arts/${to}`))),
        },
    },
    css: [
        './app/assets/css/main.css',
    ],
    typescript: {
        tsConfig: {
            compilerOptions: {
                noUnusedLocals: false,
                noUnusedParameters: false
            }
        }
    },
    // Component CSS was both inlined into every HTML response and linked as a
    // file; keep only the cached files. (One merged stylesheet was tried and
    // dropped: at 67 KB it held the first paint of the light pages back.)
    features: {inlineStyles: false},
    vite: {
        build: {
            sourcemap: false
        }
    },
    $development: {
        nitro: {
            routeRules: {
                '/**': {
                    headers: {
                        'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
                        'pragma': 'no-cache',
                        'expires': '0',
                    },
                },
            },
        },
        // No cache headers on Vite's modules: it already revalidates source
        // files and fingerprints deps, and no-store made every reload pull all
        // ~230 modules (~8 MB) again instead of answering 304s.
    },
    runtimeConfig: {
        api: 'https://touch.ninosaur.com',
        public: {
            api: process.env.NUXT_PUBLIC_API || 'https://touch.ninosaur.com',
            siteUrl: process.env.NUXT_PUBLIC_SITE_URL || 'https://simplepixelart.com',
            // Icon set baked into the CSS (public/icons/<set>/); ?icons=<set>
            // swaps it in the browser for testing.
            iconSet: process.env.NUXT_PUBLIC_ICON_SET || 'mdi',
            adsEnabled,
            // The Windows app opening offline (public/windows-sw.js).
            windowsOffline: 'true',
            firebase: {
                apiKey: "AIzaSyCF1i7uBqd1OEeJEYfLAVgrs9XlKhLk8tQ",
                authDomain: "simplepixelart-78b18.firebaseapp.com",
                projectId: "simplepixelart-78b18",
                storageBucket: "simplepixelart-78b18.firebasestorage.app",
                messagingSenderId: "17213734973",
                appId: "1:17213734973:web:f589f41ae083d475776a54",
                measurementId: "G-2W3W9J4ER3",
            },
        }
    },
    app: {
        head: {
            titleTemplate: '%s - SimplePixelArt.com',
            title: "Simple Pixel Art - Create & Discover Pixel Art Online",
            link: [
                {rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg?v=crayon2'},
                {rel: 'icon', type: 'image/x-icon', href: '/favicon.ico?v=crayon2'},
                {rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png?v=crayon2'},
                {rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png?v=crayon2'},
                {rel: 'icon', type: 'image/png', sizes: '96x96', href: '/favicon-96x96.png?v=crayon2'},
                {rel: 'icon', type: 'image/png', sizes: '192x192', href: '/android-chrome-192x192.png?v=crayon1'},
                {rel: 'icon', type: 'image/png', sizes: '512x512', href: '/android-chrome-512x512.png?v=crayon1'},
                {rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png?v=crayon1'},
                {key: 'manifest', rel: 'manifest', href: '/site.webmanifest'},
                {rel: 'preload', as: 'font', type: 'font/woff2', href: '/fonts/manrope-latin.woff2', crossorigin: ''},
                {rel: 'preload', as: 'font', type: 'font/woff2', href: '/fonts/micro5-latin.woff2', crossorigin: ''},
                {rel: 'alternate', type: 'application/rss+xml',
                    title: 'Simple Pixel Art — new pieces', href: '/rss.xml'},
                {rel: 'preconnect', href: 'https://touch.ninosaur.com'},
            ],
            meta: [
                {
                    name: 'viewport',
                    content: 'width=device-width, initial-scale=1.0'
                },
                {
                    name: 'description',
                    content: "Create and discover amazing pixel art online. Free pixel art editor with advanced tools, daily updates, and a vibrant community of creators. Start your pixel art journey today!"
                },
                {
                    name: 'keywords',
                    content: 'pixel art, pixel editor, pixel art maker, create pixel art, pixel art online, retro art, 8-bit art, pixel drawing, pixel art tools, free pixel art'
                },
                {
                    name: 'author',
                    content: 'SimplePixelArt.com'
                },
                ...(adsEnabled ? [{
                    name: 'google-adsense-account',
                    content: 'ca-pub-7842478840527195'
                }] : []),
                {
                    name: 'robots',
                    content: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
                },
                {name: 'apple-touch-fullscreen', content: 'yes'},
                {name: 'apple-mobile-web-app-status-bar-style', content: 'default'},
                {name: 'theme-color', content: '#6366f1'},
                {name: 'msapplication-TileColor', content: '#6366f1'},
                
                // Open Graph tags
                {property: 'og:type', content: 'website'},
                {property: 'og:site_name', content: 'SimplePixelArt.com'},
                {property: 'og:title', content: 'Simple Pixel Art - Create & Discover Pixel Art Online'},
                {property: 'og:description', content: 'Create and discover amazing pixel art online. Free pixel art editor with advanced tools and vibrant community.'},
                {property: 'og:url', content: 'https://simplepixelart.com'},
                {property: 'og:image', content: 'https://simplepixelart.com/og-image-v2.png'},
                {property: 'og:image:width', content: '1200'},
                {property: 'og:image:height', content: '630'},
                {property: 'og:image:alt', content: 'SimplePixelArt free pixel art editor with a 32×32 mushroom on the canvas'},
                
                // Twitter Card tags
                {name: 'twitter:card', content: 'summary_large_image'},
                {name: 'twitter:site', content: '@comficker'},
                {name: 'twitter:creator', content: '@comficker'},
                {name: 'twitter:title', content: 'Simple Pixel Art - Create & Discover Pixel Art Online'},
                {name: 'twitter:description', content: 'Create and discover amazing pixel art online. Free pixel art editor with advanced tools.'},
                {name: 'twitter:image', content: 'https://simplepixelart.com/og-image-v2.png'},
                {name: 'twitter:image:alt', content: 'SimplePixelArt free pixel art editor with a 32×32 mushroom on the canvas'},
            ],
            script: [
                {innerHTML: WINDOWS_APP_HEAD, type: 'text/javascript', tagPosition: 'head'},
                // Restore the editor's fullscreen layout BEFORE first paint (no
                // flash on hard-reload). Scoped to /editor so other pages are
                // untouched; the component owns the class from mount onward.
                {
                    innerHTML: `try{if(location.pathname==='/editor'){var v=localStorage.getItem('editor_fullscreen');if(v&&v!=='off')document.documentElement.classList.add('editor-fullscreen')}}catch(e){}`,
                    type: 'text/javascript',
                    tagPosition: 'head',
                },
                ...(adsEnabled ? [
                // Consent Mode v2 defaults: denied until the visitor accepts in
                // the EEA, the UK and Switzerland, where consent comes first;
                // granted elsewhere. Denied everywhere hid ~65% of visits from
                // GA after 2026-09-26 (Search Console clicks rose meanwhile).
                // ConsentBanner asks in the same regions. Google tells the
                // region by IP and the banner by time zone, so whoever the
                // banner asks is denied here too, wherever their IP is. A saved
                // choice wins, and is read here so no Google tag runs before it.
                {
                    innerHTML: `
                      window.dataLayer = window.dataLayer || [];
                      function gtag(){dataLayer.push(arguments);}
                      var deny = true;
                      try {
                        var saved = JSON.parse(localStorage.getItem('${CONSENT_KEY}') || 'null');
                        deny = saved ? saved.choice !== 'accepted' : ${CONSENT_ZONES}.test(Intl.DateTimeFormat().resolvedOptions().timeZone || '');
                      } catch (e) {}
                      var base = deny ? 'denied' : 'granted';
                      gtag('consent', 'default', {
                        'ad_storage': base,
                        'ad_user_data': base,
                        'ad_personalization': base,
                        'analytics_storage': base,
                        'functionality_storage': 'granted',
                        'security_storage': 'granted'
                      });
                      gtag('consent', 'default', {
                        'ad_storage': 'denied',
                        'ad_user_data': 'denied',
                        'ad_personalization': 'denied',
                        'analytics_storage': 'denied',
                        'functionality_storage': 'granted',
                        'security_storage': 'granted',
                        'wait_for_update': 500,
                        'region': ['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE','IS','LI','NO','GB','CH']
                      });
                    `,
                    type: 'text/javascript',
                    tagPosition: 'head',
                },
                // NOTE: adsbygoogle.js is no longer loaded here. It is lazy-injected
                // by the AdSlot component on mount, so the AdSense script (and any
                // Auto Ads it would place) only runs on content-rich pages where an
                // AdSlot actually renders — currently `/` and `/art/[id_string]`
                // with the hasOriginalContent guard. This satisfies AdSense's
                // "no ads on screens without publisher content" policy.
                ] : []),
            ],
        }
    },
})