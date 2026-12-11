export type Point = { x: number; y: number }

/** Clockwise TL → TR → BR → BL in canvas coordinates (y grows downward). */
export function orderQuad(pts: readonly Point[]): [Point, Point, Point, Point] {
  if (pts.length !== 4) throw new Error('需要四个角点')
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4
  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  )
  let start = 0
  let best = Number.POSITIVE_INFINITY
  for (let i = 0; i < 4; i++) {
    const score = sorted[i].x + sorted[i].y
    if (score < best) {
      best = score
      start = i
    }
  }
  const ring = [0, 1, 2, 3].map((offset) => sorted[(start + offset) % 4])
  return [ring[0], ring[1], ring[2], ring[3]]
}

function dist(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function quadSize(ordered: readonly [Point, Point, Point, Point]) {
  const [tl, tr, br, bl] = ordered
  const width = Math.max(1, Math.round((dist(tl, tr) + dist(bl, br)) / 2))
  const height = Math.max(1, Math.round((dist(tl, bl) + dist(tr, br)) / 2))
  return { width, height }
}
