<script setup lang="ts">
// Directory badges, kept as their embed codes give them (href, utm, image)
// because each site's crawler looks for exactly that link. `tone` picks the
// variant for the theme; a badge with only one look shows in every theme.
// Home only: the sidebar holds them on desktop, the page itself below
// 1024px where the sidebar is hidden.
defineProps<{
  /** Startup Fame verifies its badge at its own 224x36; the sidebar's 190px
   *  rail can't hold that, so only the page's row shows it full size. */
  full?: boolean
}>()

const SB = 'https://startupbase.io/products/simple-pixel-art?utm_source=startupbase&utm_medium=badge&utm_campaign=launch-badge-'
const BADGES = [
  {key: 'sb-light', tone: 'light', href: SB + 'light', img: 'https://statics.startupbase.io/site/badges/launched-on-sb.svg', alt: 'Launched on StartupBase', w: 150, h: 40},
  {key: 'sb-dark', tone: 'dark', href: SB + 'dark', img: 'https://statics.startupbase.io/site/badges/launched-on-sb-dark.svg', alt: 'Launched on StartupBase', w: 150, h: 40},
  {key: 'sf', tone: 'any', href: 'https://startupfa.me/s/simple-pixel-art?utm_source=simplepixelart.com', img: 'https://startupfa.me/badges/featured-badge-small.webp', alt: 'Simple Pixel Art - Featured on Startup Fame', w: 224, h: 36, fixed: true},
  {key: 'it-light', tone: 'light', href: 'https://www.indietools.app/products/simple-pixel-art', img: 'https://www.indietools.app/badges/listed-on-indietools-light.png', alt: 'Listed on IndieTools', w: 176, h: 56},
  {key: 'it-dark', tone: 'dark', href: 'https://www.indietools.app/products/simple-pixel-art', img: 'https://www.indietools.app/badges/listed-on-indietools-dark.png', alt: 'Listed on IndieTools', w: 176, h: 56},
  {key: 'nd-light', tone: 'light', href: 'https://neeed.directory/products/simple-pixel-art?utm_source=simple-pixel-art', img: 'https://neeed.directory/badges/neeed-badge-light.svg', alt: 'Featured on neeed.directory', w: 139, h: 28},
  {key: 'nd-dark', tone: 'dark', href: 'https://neeed.directory/products/simple-pixel-art?utm_source=simple-pixel-art', img: 'https://neeed.directory/badges/neeed-badge-dark.svg', alt: 'Featured on neeed.directory', w: 139, h: 28},
  {key: 'fz-light', tone: 'light', href: 'https://fazier.com', img: 'https://fazier.com/api/v1//public/badges/launch_badges.svg?badge_type=launched&theme=light', alt: 'Fazier badge', w: 103, h: 44},
  {key: 'fz-dark', tone: 'dark', href: 'https://fazier.com', img: 'https://fazier.com/api/v1//public/badges/launch_badges.svg?badge_type=launched&theme=dark', alt: 'Fazier badge', w: 103, h: 44},
  // A black logo with no dark variant: inverted on the dark themes.
  {key: 'tp', tone: 'any', href: 'https://www.toolpilot.ai', img: 'https://www.toolpilot.ai/cdn/shop/files/tp-b-h_bec97d1a-5538-498b-8a26-77de74f90ed5.svg', alt: 'Featured on ToolPilot.ai', w: 101, h: 28, invert: true},
  {key: 'dang', tone: 'any', href: 'https://dang.ai', img: 'https://assets.dang.ai/badges/dang-verified-dark.png', alt: 'Verified on DANG!', w: 260, h: 94, rel: 'dofollow noopener'},
] as const
</script>

<template>
  <!-- Plain links in the SSR HTML so each crawler can verify its own; CSS
       shows the variant that suits the theme. -->
  <div class="dir-badges">
    <a
        v-for="b in BADGES"
        :key="b.key"
        :href="b.href"
        target="_blank"
        :rel="'rel' in b ? b.rel : 'noopener'"
        class="sb-badge"
        :class="[`is-${b.tone}`, {'is-invert': 'invert' in b, 'is-full': full && 'fixed' in b}]"
    ><img :src="b.img" :alt="b.alt" :width="b.w" :height="b.h" loading="lazy" decoding="async"></a>
  </div>
</template>

<style scoped>
/* One small wrapping row at a shared height. */
.dir-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.sb-badge {
  display: inline-flex;
  flex: none;
  max-width: 100%;
  line-height: 0;
}

.sb-badge img {
  width: auto;
  max-width: 100%;
  height: 28px;
  object-fit: contain;
  object-position: left center;
}

.sb-badge.is-full img {
  width: 224px;
  height: 36px;
}

.sb-badge.is-dark,
[data-theme="dark"] .sb-badge.is-light,
[data-theme="lofi"] .sb-badge.is-light,
[data-theme="gameboy"] .sb-badge.is-light {
  display: none;
}

[data-theme="dark"] .sb-badge.is-invert img,
[data-theme="lofi"] .sb-badge.is-invert img,
[data-theme="gameboy"] .sb-badge.is-invert img {
  filter: invert(1);
}

[data-theme="dark"] .sb-badge.is-dark,
[data-theme="lofi"] .sb-badge.is-dark,
[data-theme="gameboy"] .sb-badge.is-dark {
  display: inline-flex;
}
</style>
