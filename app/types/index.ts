export interface Links {
    next: string
    previous: string
}

export interface Sizes {
    thumb_24: string
    thumb_256: string
}

export interface TagMetaSchema {

}

export interface TagSchema {
    id: number
    updated: string
    created: string
    db_status: number
    name: string
    id_string: string
    title: string
    desc: string
    /** Detail only: this locale's hand-written page copy (Taxonomy.meta.seo),
     *  or null. `description` may hold "{count}". */
    seo?: {
        title: string
        description?: string
        h1?: string
        intro?: string
        about_h2?: string
        about?: string
    } | null
    meta: TagMetaSchema
    type: string
    path: string
}

export interface Step {
    type: string,
    value: any,
    t?: string,
    v?: any,
    k?: string,
    c?: number,
}

export interface Tax {
    "id": number
    "id_string": string
    "name": string
    "title": string
    "desc": string
}

export interface SharedPage {
    next: string
    // Labels beside the creator's name: 'pro' | 'verified' | 'artist'.
    creator_badges?: string[]
    // The creator's own pages; follow says whether they earn a followed link.
    creator_links?: { links: Record<string, string>, follow: boolean } | null
    id: number
    width: number
    height: number
    updated: string
    created?: string
    db_status: number
    is_template: boolean
    is_tile?: boolean
    name: string
    id_string: string
    desc: any
    meta: any
    /** List rows only: annotated flags, so the grid can skip meta entirely. */
    is_anim?: boolean
    is_ai?: boolean
    /** Counted art-page views, on list rows and the detail. */
    view_count?: number
    /** List rows: who made it, for the card's corner avatar. */
    creator?: { username: string; avatar: string | null; founding?: boolean } | null
    has_image?: boolean
    /** Detail only: whether /art/<slug> should be indexed. The backend owns the
     *  rule so sitemap-page.xml and the page agree. */
    indexable?: boolean
    colors: any[]
    map_numbers: { [key: string]: number }
    layers: Layer[]
    steps: Step[]
    status: string
    user: User | null
    template?: number | null
    palette?: number | null
    taxonomies: Tax[]

    tags: string[]
    results?: { [key: string]: number }

    is_vote?: boolean

    collections: Collection[]
    // Art page (`?lite=1`) only: the public tilesets the piece is in, and
    // the viewer's own. There, collections come as just id_string + name.
    tilesets?: { id_string: string; name: string }[]
    // The piece this one was remixed from, while that piece is public.
    template_info?: { id_string: string; name: string; username: string | null } | null;
    likes?: number;
    is_liked?: boolean;
    // Public pieces made from this one.
    remixes?: number;
}

export interface ResponseSharedPage {
    instance: any
    properties: any[]
    meta: { desc: string, title: string }
    links: Links
    count: number
    page_size: number
    num_pages: number
    results: SharedPage[]
}

export interface Palette {
    id: number
    id_string: string
    name: string
    desc?: string
    colors: string[]
    color_count: number
    like_count: number
    usage_count: number
    download_count?: number
    score?: number
    source: string
    status: string
    user?: User | null
    taxonomies?: Tax[]
    created?: string
    updated: string
}

export interface ResponsePalette {
    instance: any
    properties: any[]
    meta: { desc: string, title: string }
    links: Links
    count: number
    page_size: number
    num_pages: number
    results: Palette[]
}

export interface User {
    id: number
    first_name: string
    last_name: string
    username: string,
    login?: string,
    is_staff?: boolean
    meta: {
        coloring: {
            current?: string,
            editor?: string
        }
    }
}

export interface Options {
    color: number,
    pointer: string,
    zoom: number,
    isMoving: boolean,
    isPainting: boolean,
    paletteFunc: string,
    boardFunc: string,
}

export interface APIResponse<T> {
    instance: any
    properties: any[]
    links: Links
    count: number
    page_size: number
    num_pages: number
    results: T[]
}

export interface Collection {
    id?: number,
    title: string,
    name: string,
    id_string: string,
    desc: string,
    items: number[],
    featured: any[][]
}

export interface Layer {
    name: string;
    pixels: {
        [key: string]: number;
    };
    x: number;
    y: number
    // Marks the editor's floating-selection layer. It is spliced into
    // editorData.layers while a selection is moved, so the UI needs to tell it
    // apart — by a flag that survives cloneDeep, not by its name, which a user
    // can type themselves.
    _virtual?: boolean
    // Hidden layers stay in the data but are left out of the canvas, exports
    // and the saved image.
    hidden?: boolean
    // Locked layers can't be painted on, moved or cleared.
    locked?: boolean
    // How strongly the layer shows while drawing, in percent (absent = 100).
    // Editor view only: the saved image and exports stay at full colour.
    dim?: number
}

export interface EditorBg {
    type: 'none' | 'solid' | 'art';
    color?: string;
    artId?: string;
    artUrl?: string;
}

export interface AnimationFrame {
    id: string;
    layers: Layer[];
    duration?: number;
}

export interface AnimationTag {
    id: string;
    name: string;
    from: number;
    to: number;
    direction: 'forward' | 'reverse' | 'pingpong';
    color: string;
}

export interface EditorAnimation {
    fps: number;
    loop: boolean;
    frames: AnimationFrame[];
    shared?: Layer[];
    tags?: AnimationTag[];
}

export interface EditorMeta {
    iso?: {
        mode: 'square' | 'iso' | 'off';
        cell: { width: number; height: number };
    };
    bg?: EditorBg;
    animation?: EditorAnimation;
    // Set by the server the first time the piece goes public.
    published_at?: string;
    // What others may do with the piece: '' / absent = all rights reserved.
    license?: string;
    // Drawn by an image model (generator, editor agent). Shown as an "AI"
    // label; the server never lets an edit take it off.
    ai?: boolean;
}

export interface EditorData {
    id: number | string;
    id_string: string;
    name: string;
    desc: string;
    version: number;
    tags: string[];
    width: number;
    height: number;
    colors: string[];
    layers: Layer[];
    template?: number | null;
    palette?: number | null;
    // Offered as a base: a starting point others pick in the editor.
    is_base?: boolean;
    updated: string;
    is_public: boolean;
    // What the server actually stored. A publish can land as `pending` when
    // the rights filter holds it, and the editor should say so rather than
    // report the status it asked for.
    status?: string;
    status?: string;
    meta?: EditorMeta;
}