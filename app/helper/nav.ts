import {TOOLS, type ToolKey} from '~/helper/tools'

export interface NavItem { key: string, to: string, icon: string, i18n: string }

export const PRIMARY_NAV: NavItem[] = [
  {key: 'challenges', to: '/challenges', icon: 'icon-flag', i18n: 'nav.challenges'},
  {key: 'work', to: '/work', icon: 'icon-workspace', i18n: 'nav.yourWork'},
]

// Grouped by what you are doing rather than "page vs tool": browsing and
// making pixel art, working with colour, building for a game. Shared by the
// sidebar (desktop) and the menu (phones, tablets).
const tool = (key: ToolKey): NavItem => TOOLS.find(t => t.key === key)!
export const NAV_SECTIONS: { key: string, items: NavItem[] }[] = [
  {
    key: 'c_Sidebar.pixelArt',
    items: [
      {key: 'discovery', to: '/arts', icon: 'icon-explore', i18n: 'nav.discovery'},
      tool('draw'), tool('convert'), tool('ai'), tool('upload'), tool('slicer'),
    ],
  },
  {
    key: 'c_Sidebar.gameDev',
    // The public lists first, then the editors: "Tileset" alone read as a list
    // but opened a blank editor.
    items: [
      {key: 'tilesets', to: '/tilesets', icon: 'icon-apps', i18n: 'crumb.tilesets'},
      {key: 'tilemaps', to: '/worlds', icon: 'icon-earth', i18n: 'crumb.tilemaps'},
      tool('tileset'), tool('tilemap'),
    ],
  },
  {
    key: 'c_Sidebar.color',
    items: [
      {key: 'palettes', to: '/palettes', icon: 'icon-bucket', i18n: 'nav.palettes'},
      tool('extract'),
    ],
  },
]

// The public libraries, as tabs over each of their index pages.
export const LIBRARY_TABS: NavItem[] = [
  {key: 'arts', to: '/arts', icon: 'icon-explore', i18n: 'c_Sidebar.pixelArt'},
  {key: 'tilesets', to: '/tilesets', icon: 'icon-apps', i18n: 'crumb.tilesets'},
  {key: 'worlds', to: '/worlds', icon: 'icon-earth', i18n: 'crumb.tilemaps'},
  {key: 'collections', to: '/collections', icon: 'icon-rhombus', i18n: 'crumb.collections'},
  {key: 'palettes', to: '/palettes', icon: 'icon-bucket', i18n: 'nav.palettes'},
]
