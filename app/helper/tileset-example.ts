// The two tiles behind the Tileset Editor's "Try an example": drawn here at
// the tileset's own cell size, so they need no request and always fit.
const EXAMPLE_TILES = {
  grass: {colors: ['#5aa843', '#3f8a3a', '#83c95a'], marks: [[[0, 0], [1, 1], [2, 0]], [[0, 0], [0, 1]]]},
  dirt: {colors: ['#9b6b43', '#7d5233', '#b98a5c'], marks: [[[0, 0], [1, 0], [1, 1]], [[0, 0]]]},
} as const

export function exampleTile(kind: keyof typeof EXAMPLE_TILES, w: number, h: number) {
  const {colors, marks} = EXAMPLE_TILES[kind]
  const pixels: Record<string, number> = {}
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pixels[`${x}_${y}`] = 0
  // A fixed seed: the same tile every time. Marks wrap round the edges, so
  // the tile repeats without a seam.
  let seed = kind === 'grass' ? 7 : 23
  const next = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return Math.floor((seed / 2147483648) * n)
  }
  const step = 5
  for (let gy = 0; gy < Math.max(1, Math.floor(h / step)); gy++) {
    for (let gx = 0; gx < Math.max(1, Math.floor(w / step)); gx++) {
      const mark = marks[next(marks.length)]!
      const color = 1 + next(2)
      const ox = gx * step + next(3)
      const oy = gy * step + next(3)
      for (const [dx, dy] of mark) pixels[`${(ox + dx) % w}_${(oy + dy) % h}`] = color
    }
  }
  return {width: w, height: h, colors: [...colors], layers: [{name: 'Layer 1', x: 0, y: 0, pixels}]}
}
