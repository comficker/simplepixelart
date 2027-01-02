// bun test tests/
import {expect, test} from 'bun:test'
import {reflowTerrain, terrainsOfMeta} from '../app/helper/autotile'
import {FLIP_H, flagsOf, makeLayer, normalizeTilemap, tileOf} from '../app/helper/tilemap'
import {remapMap, remapTilesetMeta} from '../app/helper/tileset-remap'
import {exportJSON} from '../app/helper/world-export'

const grass = {id: 'g', name: 'Grass', type: 'wang16' as const, map: Object.fromEntries(Array.from({length: 16}, (_, i) => [i, 100 + i]))}

test('a terrain of another tileset keeps its tile and mark', () => {
  const l = makeLayer('Ground', 'l1')
  l.terrain = {'1_1': 'other', '2_1': 'g'}
  l.cells = {'1_1': 7}
  reflowTerrain(l, [grass], 2, 1, {cols: 5, rows: 5})
  expect(l.terrain['1_1']).toBe('other')
  expect(l.cells['1_1']).toBe(7)
  expect(tileOf(l.cells['2_1']!)).toBe(100)
})

test('terrains are read from groups when no list was saved', () => {
  const groups = [{id: 'a', name: 'Tiles', kind: 'group', tiles: [1]}, {id: 'g', name: 'Grass', kind: 'terrain', type: 'corner16', map: {1: 5}}, {id: 'e', kind: 'terrain', map: {}}]
  expect(terrainsOfMeta({groups})).toEqual([{id: 'g', name: 'Grass', type: 'corner16', map: {1: 5}}])
  expect(terrainsOfMeta({groups, terrains: [grass]})).toEqual([grass])
})

test('an uploaded tileset points at its new tiles everywhere', () => {
  const ids = {1: 501, 2: 502}
  const out = remapTilesetMeta({
    registry: {1: 'a', 2: 'b'}, solid: [2],
    groups: [
      {id: 'g0', kind: 'group', tiles: [1, 2], pos: {1: {x: 3, y: 4}}, weights: {2: 5}},
      {id: 't', kind: 'terrain', tiles: [], map: {0: 2}, builder: {base: 1, under: 2, edge: null, pages: {0: 'b', 1: 'gone'}}},
    ],
  }, ids, {a: 'sa', b: 'sb'})
  expect(out.registry).toEqual({501: 'sa', 502: 'sb'})
  expect(out.solid).toEqual([502])
  expect(out.groups[0]).toMatchObject({tiles: [501, 502], pos: {501: {x: 3, y: 4}}, weights: {502: 5}})
  expect(out.groups[1].map).toEqual({0: 502})
  expect(out.groups[1].builder).toEqual({base: 501, under: 502, edge: null, corner: undefined, inner: undefined, pages: {0: 502}})
})

test('a map keeps how its tiles are turned when they are renumbered', () => {
  const c = normalizeTilemap(null)
  c.layers[0]!.cells = {'0_0': 1 | FLIP_H, '1_0': 9}
  remapMap(c, {1: 501})
  expect(tileOf(c.layers[0]!.cells['0_0']!)).toBe(501)
  expect(flagsOf(c.layers[0]!.cells['0_0']!)).toBe(FLIP_H)
  expect(c.layers[0]!.cells['1_0']).toBe(9)
})

test('the JSON export carries the points of object layers', async () => {
  const c = normalizeTilemap(null)
  c.layers.push({...makeLayer('Objects', 'o', 'object'), objects: [{id: 'p', name: 'spawn', col: 2, row: 3}]})
  const {blob} = exportJSON({config: c, name: 'm', slugOf: () => '', slugs: {}, registry: {}} as any)
  expect(JSON.parse(await blob.text()).layers.at(-1).objects).toEqual([{id: 'p', name: 'spawn', col: 2, row: 3}])
})
