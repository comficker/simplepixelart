// What a tileset says about itself in meta.about: its licence, the credit line
// to paste and a description. Only a set that declares a licence is offered
// as a free download.

import {LICENSES} from '~/helper/constants'

export interface TilesetAbout {
  license?: string
  credit?: string
  desc?: string
  /** On a copy: the set it was cloned from, whose maker is still owed credit. */
  from?: { name: string; id_string: string; license: string; credit: string }
}

/** The licence a set is offered under, or null when it declares none we know. */
export function tilesetLicense(about: TilesetAbout | null | undefined) {
  return LICENSES.find(l => l.value && l.value === about?.license) || null
}

/** The credit line, as its maker wrote it, or one made from the name. */
export function tilesetCredit(about: TilesetAbout | null | undefined, name: string, username?: string): string {
  if (about?.credit?.trim()) return about.credit.trim()
  const label = LICENSE_TEXT[about?.license || '']?.short
  return `"${name}" tileset${username ? ` by @${username}` : ''} (simplepixelart.com)${label ? `, ${label}` : ''}`
}

/** What a clone keeps of `about`: where it came from. Not the licence, the
 *  description or the download: those are the original's. */
export function clonedAbout(about: TilesetAbout | null | undefined, set: { name: string; id_string: string; username?: string }): TilesetAbout | undefined {
  if (about?.from) return {from: about.from}
  if (!tilesetLicense(about)) return undefined
  return {from: {name: set.name, id_string: set.id_string, license: about!.license!, credit: tilesetCredit(about, set.name, set.username)}}
}

// English on purpose: the papers travel with the files.
export const LICENSE_TEXT: Record<string, { name: string; short: string; terms: string }> = {
  'cc-by-4.0': {
    name: 'Creative Commons Attribution 4.0 International (CC BY 4.0)', short: 'CC BY 4.0',
    terms: 'Use it in any project, commercial included, and change it as you like.\nCredit the source, for example with the line in CREDITS.txt.',
  },
  'cc0': {
    name: 'Creative Commons Zero 1.0 Universal (CC0)', short: 'CC0',
    terms: 'Use it in any project, commercial included, and change it as you like.\nNo credit is needed.',
  },
  'mit': {
    name: 'The MIT License', short: 'MIT',
    terms: 'Use it in any project, commercial included, and change it as you like.\nKeep the MIT notice with it.',
  },
}
