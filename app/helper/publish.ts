// Names the editors or a file upload give, which say nothing in the gallery.
const PLACEHOLDER_TITLE = /^(untitled|board\s*\d+|art|images?|img|download|screenshot|pixel\s*art)[\s_\-()\d]*$|^[0-9a-f]{16,}$/i

/** A title that would publish as noise: empty, a default name or a file name. */
export function isPlaceholderTitle(name: string | null | undefined, defaults: string[] = []): boolean {
    const v = (name || '').trim()
    if (!v) return true
    if (defaults.some(d => d && d.trim().toLowerCase() === v.toLowerCase())) return true
    return PLACEHOLDER_TITLE.test(v)
}

// The slug the first autosave makes, before the piece has a name.
const AUTO_SLUG = /^(untitled|board-\d+|art|custom-url-slug|images?|img|download)(-\d+)*$|^\d+$|^[0-9a-f]{16,}$/i

export function isAutoSlug(slug: string | null | undefined): boolean {
    return AUTO_SLUG.test(slug || '')
}

export function slugify(v: string): string {
    return v.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '')
}
