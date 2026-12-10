/** Classical in-browser helpers for the 移除 tool. */

export type MattingAction = 'removeBg' | 'removeWatermark' | 'removeDigitalWatermark'

type Rgba = { r: number; g: number; b: number; a: number }

function clampByte(n: number) {
  return Math.max(0, Math.min(255, Math.round(n)))
}

function colorDist(a: Rgba, b: Rgba) {
  const dr = a.r - b.r
  const dg = a.g - b.g
  const db = a.b - b.b
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

function readPixel(data: Uint8ClampedArray, i: number): Rgba {
  return { r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] }
}

function writePixel(data: Uint8ClampedArray, i: number, p: Rgba) {
  data[i] = clampByte(p.r)
  data[i + 1] = clampByte(p.g)
  data[i + 2] = clampByte(p.b)
  data[i + 3] = clampByte(p.a)
}

function idx(x: number, y: number, w: number) {
  return (y * w + x) * 4
}

function medianChannel(values: number[]) {
  if (!values.length) return 0
  const sorted = values.slice().sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]!
}

function sampleBorderDominant(data: Uint8ClampedArray, w: number, h: number): Rgba {
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  const push = (x: number, y: number) => {
    const p = readPixel(data, idx(x, y, w))
    if (p.a < 8) return
    rs.push(p.r)
    gs.push(p.g)
    bs.push(p.b)
  }
  for (let x = 0; x < w; x++) {
    push(x, 0)
    push(x, h - 1)
  }
  for (let y = 1; y < h - 1; y++) {
    push(0, y)
    push(w - 1, y)
  }
  return {
    r: medianChannel(rs),
    g: medianChannel(gs),
    b: medianChannel(bs),
    a: 255,
  }
}

/** Soften newly transparent edges so cutouts look less jagged. */
function featherAlpha(data: Uint8ClampedArray, w: number, h: number, radius = 1.25) {
  const src = new Uint8ClampedArray(data)
  const r = Math.max(1, Math.ceil(radius))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = idx(x, y, w)
      if (src[i + 3] === 0 || src[i + 3] === 255) {
        let nearEdge = false
        for (let dy = -r; dy <= r && !nearEdge; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
            const na = src[idx(nx, ny, w) + 3]
            if ((src[i + 3] === 255 && na === 0) || (src[i + 3] === 0 && na === 255)) {
              nearEdge = true
              break
            }
          }
        }
        if (!nearEdge) continue
      }
      let sum = 0
      let weight = 0
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const dist = Math.hypot(dx, dy)
          if (dist > radius) continue
          const ww = 1 - dist / (radius + 0.001)
          sum += src[idx(nx, ny, w) + 3] * ww
          weight += ww
        }
      }
      if (weight > 0) data[i + 3] = clampByte(sum / weight)
    }
  }
}

/**
 * Remove near-uniform background via edge flood-fill + color distance.
 * Works best on solid / studio backgrounds (same idea as sticker RemoveColor).
 */
export function removeBackground(imageData: ImageData, distance = 42): ImageData {
  const { width: w, height: h, data } = imageData
  const out = new ImageData(new Uint8ClampedArray(data), w, h)
  const bg = sampleBorderDominant(out.data, w, h)
  const visited = new Uint8Array(w * h)
  const queue: number[] = []

  const tryEnqueue = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const pIndex = y * w + x
    if (visited[pIndex]) return
    const i = pIndex * 4
    const px = readPixel(out.data, i)
    if (px.a < 8) {
      visited[pIndex] = 1
      return
    }
    if (colorDist(px, bg) > distance) return
    visited[pIndex] = 1
    queue.push(pIndex)
  }

  for (let x = 0; x < w; x++) {
    tryEnqueue(x, 0)
    tryEnqueue(x, h - 1)
  }
  for (let y = 0; y < h; y++) {
    tryEnqueue(0, y)
    tryEnqueue(w - 1, y)
  }

  while (queue.length) {
    const pIndex = queue.pop()!
    const x = pIndex % w
    const y = (pIndex / w) | 0
    const i = pIndex * 4
    out.data[i + 3] = 0
    tryEnqueue(x + 1, y)
    tryEnqueue(x - 1, y)
    tryEnqueue(x, y + 1)
    tryEnqueue(x, y - 1)
  }

  // Also punch remaining near-bg islands that touch already-cleared neighbors.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = idx(x, y, w)
      if (out.data[i + 3] === 0) continue
      const px = readPixel(out.data, i)
      if (colorDist(px, bg) > distance * 0.85) continue
      let touchClear = false
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        if (out.data[idx(nx, ny, w) + 3] === 0) {
          touchClear = true
          break
        }
      }
      if (touchClear) out.data[i + 3] = 0
    }
  }

  featherAlpha(out.data, w, h, 1.4)
  return out
}

function buildMask(w: number, h: number) {
  return new Uint8Array(w * h)
}

function dilateMask(mask: Uint8Array, w: number, h: number, radius: number) {
  if (radius <= 0) return mask
  const next = new Uint8Array(mask)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          if (dx * dx + dy * dy > radius * radius) continue
          next[ny * w + nx] = 1
        }
      }
    }
  }
  return next
}

/** Fast Telea-like fill: repeatedly average known neighbors into masked pixels. */
function inpaintMasked(data: Uint8ClampedArray, mask: Uint8Array, w: number, h: number, passes = 12) {
  const work = new Uint8ClampedArray(data)
  for (let pass = 0; pass < passes; pass++) {
    let changed = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x
        if (!mask[p]) continue
        let r = 0
        let g = 0
        let b = 0
        let a = 0
        let n = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
            const np = ny * w + nx
            // Prefer already-filled / unmasked neighbors.
            if (mask[np] && pass === 0) continue
            const i = np * 4
            r += work[i]
            g += work[i + 1]
            b += work[i + 2]
            a += work[i + 3]
            n++
          }
        }
        if (!n) continue
        const i = p * 4
        work[i] = clampByte(r / n)
        work[i + 1] = clampByte(g / n)
        work[i + 2] = clampByte(b / n)
        work[i + 3] = clampByte(a / n)
        if (pass > 2) mask[p] = 0
        changed++
      }
    }
    if (!changed) break
  }
  data.set(work)
}

function localVarianceLuma(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  radius: number,
) {
  let sum = 0
  let sumSq = 0
  let n = 0
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const i = idx(nx, ny, w)
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      sum += luma
      sumSq += luma * luma
      n++
    }
  }
  if (n < 2) return 0
  const mean = sum / n
  return Math.max(0, sumSq / n - mean * mean)
}

function cornerRects(w: number, h: number) {
  const bw = Math.max(24, Math.round(w * 0.22))
  const bh = Math.max(24, Math.round(h * 0.18))
  return [
    { x0: 0, y0: 0, x1: bw, y1: bh },
    { x0: w - bw, y0: 0, x1: w, y1: bh },
    { x0: 0, y0: h - bh, x1: bw, y1: h },
    { x0: w - bw, y0: h - bh, x1: w, y1: h },
  ]
}

/** Inpaint typical AI generator corner badges / logos (mutates `out`). */
function inpaintCornerAiBadges(out: ImageData) {
  const { width: w, height: h } = out
  const mask = buildMask(w, h)
  const rects = cornerRects(w, h)

  for (const rect of rects) {
    const scores: number[] = []
    for (let y = rect.y0; y < rect.y1; y++) {
      for (let x = rect.x0; x < rect.x1; x++) {
        scores.push(localVarianceLuma(out.data, w, h, x, y, 2))
      }
    }
    if (!scores.length) continue
    const sorted = scores.slice().sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)]!
    const thr = Math.max(80, median * 2.4)

    for (let y = rect.y0; y < rect.y1; y++) {
      for (let x = rect.x0; x < rect.x1; x++) {
        const i = idx(x, y, w)
        if (out.data[i + 3] < 8) continue
        const r = out.data[i]
        const g = out.data[i + 1]
        const b = out.data[i + 2]
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const sat = max === 0 ? 0 : (max - min) / max
        const varL = localVarianceLuma(out.data, w, h, x, y, 2)
        const luma = 0.299 * r + 0.587 * g + 0.114 * b
        const nearEdge =
          x - rect.x0 < 4 ||
          rect.x1 - x < 4 ||
          y - rect.y0 < 4 ||
          rect.y1 - y < 4 ||
          x < 6 ||
          y < 6 ||
          w - 1 - x < 6 ||
          h - 1 - y < 6
        if (varL >= thr && (sat < 0.35 || nearEdge) && (luma > 40 || nearEdge)) {
          mask[y * w + x] = 1
        }
      }
    }
  }

  const grown = dilateMask(mask, w, h, 2)
  let flagged = 0
  for (let i = 0; i < grown.length; i++) if (grown[i]) flagged++
  const maxCornerBudget = Math.round(w * h * 0.06)
  if (flagged > 40 && flagged < maxCornerBudget) {
    inpaintMasked(out.data, grown, w, h, 18)
  } else if (flagged >= maxCornerBudget) {
    const limited = buildMask(w, h)
    for (const rect of rects) {
      for (let y = rect.y0; y < rect.y1; y++) {
        for (let x = rect.x0; x < rect.x1; x++) {
          if (grown[y * w + x]) limited[y * w + x] = 1
        }
      }
    }
    inpaintMasked(out.data, limited, w, h, 10)
  }
}

function lumaOf(p: Rgba) {
  return 0.299 * p.r + 0.587 * p.g + 0.114 * p.b
}

function paperCornerRects(w: number, h: number) {
  // Larger than badge ROIs — AI labels often sit on an inner paper gutter,
  // not on the outermost frame pixels (screenshots / dark letterbox).
  const bw = Math.max(48, Math.round(w * 0.36))
  const bh = Math.max(48, Math.round(h * 0.3))
  return [
    { x0: 0, y0: 0, x1: bw, y1: bh },
    { x0: w - bw, y0: 0, x1: w, y1: bh },
    { x0: 0, y0: h - bh, x1: bw, y1: h },
    { x0: w - bw, y0: h - bh, x1: w, y1: h },
  ]
}

/**
 * Per-corner “paper” ground (bright flat field), then restore soft gray
 * labels on that paper. Works when the true image border is a dark frame.
 */
function inpaintEdgeMarginMarks(out: ImageData) {
  const { width: w, height: h, data } = out
  const mask = buildMask(w, h)
  const grounds: { rect: ReturnType<typeof paperCornerRects>[number]; ground: Rgba; gLuma: number }[] =
    []

  for (const rect of paperCornerRects(w, h)) {
    const paper: Rgba[] = []
    let area = 0
    let brightEnough = 0
    for (let y = rect.y0; y < rect.y1; y++) {
      for (let x = rect.x0; x < rect.x1; x++) {
        const i = idx(x, y, w)
        if (data[i + 3]! < 8) continue
        area++
        const px = readPixel(data, i)
        const L = lumaOf(px)
        if (L >= 200) brightEnough++
        // Ground from near-white only so soft labels don't pull the median down.
        if (L >= 248) paper.push(px)
      }
    }
    // Need a visible paper island in the corner (not only a dark card).
    if (brightEnough < 80 || brightEnough / Math.max(1, area) < 0.06) continue
    if (paper.length < 40) continue
    const rs = paper.map((p) => p.r).sort((a, b) => a - b)
    const gs = paper.map((p) => p.g).sort((a, b) => a - b)
    const bs = paper.map((p) => p.b).sort((a, b) => a - b)
    const m = Math.floor(paper.length * 0.75)
    const ground = { r: rs[m]!, g: gs[m]!, b: bs[m]!, a: 255 }
    grounds.push({ rect, ground, gLuma: lumaOf(ground) })
  }

  if (!grounds.length) return

  for (const { rect, ground, gLuma } of grounds) {
    for (let y = rect.y0; y < rect.y1; y++) {
      for (let x = rect.x0; x < rect.x1; x++) {
        const i = idx(x, y, w)
        if (data[i + 3]! < 8) continue
        const px = readPixel(data, i)
        const L = lumaOf(px)
        const maxC = Math.max(px.r, px.g, px.b)
        const minC = Math.min(px.r, px.g, px.b)
        const sat = maxC === 0 ? 0 : (maxC - minC) / maxC
        // Soft marks are slightly darker than paper, low-sat (incl. very faint AA).
        if (L >= gLuma - 1) continue
        if (gLuma - L > 88) continue
        if (sat > 0.22) continue

        let paperN = 0
        let strongN = 0
        let n = 0
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            if (!dx && !dy) continue
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
            const j = idx(nx, ny, w)
            if (data[j + 3]! < 8) continue
            n++
            const nL = lumaOf(readPixel(data, j))
            if (Math.abs(nL - gLuma) <= 10) paperN++
            else if (gLuma - nL > 90) strongN++
          }
        }
        if (!n) continue
        if (strongN / n > 0.28) continue
        const paperLikelihood = paperN / n
        const drop = gLuma - L
        // Dense soft text can locally outnumber pure paper pixels.
        const denseSoft = strongN / n <= 0.12 && drop < 80
        const need = drop < 12 ? 0.38 : drop < 28 ? 0.28 : 0.22
        if (paperLikelihood >= need || denseSoft) mask[y * w + x] = 1
      }
    }
  }

  const grown = dilateMask(mask, w, h, 2)
  let flagged = 0
  for (let i = 0; i < grown.length; i++) if (grown[i]) flagged++
  if (flagged < 8) return

  // Paint each flagged pixel toward its nearest corner paper ground.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!grown[y * w + x]) continue
      let best = grounds[0]!
      let bestD = Infinity
      for (const g of grounds) {
        const cx = (g.rect.x0 + g.rect.x1) / 2
        const cy = (g.rect.y0 + g.rect.y1) / 2
        const d = (x - cx) * (x - cx) + (y - cy) * (y - cy)
        if (d < bestD) {
          bestD = d
          best = g
        }
      }
      writePixel(data, idx(x, y, w), { ...best.ground, a: 255 })
    }
  }
}

/**
 * Remove watermarks: corner AI badges, edge-margin soft labels, then common
 * semi-transparent overlays via low-sat residual detection + inpaint.
 */
export function removeWatermark(imageData: ImageData): ImageData {
  const { width: w, height: h, data } = imageData
  const out = new ImageData(new Uint8ClampedArray(data), w, h)
  inpaintCornerAiBadges(out)
  inpaintEdgeMarginMarks(out)

  const mask = buildMask(w, h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = idx(x, y, w)
      const r = out.data[i]
      const g = out.data[i + 1]
      const b = out.data[i + 2]
      const a = out.data[i + 3]
      if (a < 8) continue
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      const sat = max === 0 ? 0 : (max - min) / max
      const luma = 0.299 * r + 0.587 * g + 0.114 * b
      let nr = 0
      let ng = 0
      let nb = 0
      let n = 0
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const j = idx(nx, ny, w)
          nr += out.data[j]
          ng += out.data[j + 1]
          nb += out.data[j + 2]
          n++
        }
      }
      if (!n) continue
      nr /= n
      ng /= n
      nb /= n
      const nLuma = 0.299 * nr + 0.587 * ng + 0.114 * nb
      const delta = Math.abs(luma - nLuma)
      const paleOverlay = sat < 0.18 && luma > 150 && delta > 10 && delta < 70
      const darkOverlay = sat < 0.22 && luma < 110 && delta > 10 && delta < 65
      if (paleOverlay || darkOverlay) mask[y * w + x] = 1
    }
  }

  const grown = dilateMask(mask, w, h, 1)
  inpaintMasked(out.data, grown, w, h, 14)
  return out
}

/** Deterministic PRNG — same image → same jam (stable history / re-run). */
function mulberry32(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Overwrite carrier with an unrelated random “cover” mark (LSB + tiny luma
 * dither). Jams fragile / classic detectors; not a real SynthID embed.
 */
function jamDigitalWatermarkCover(out: ImageData) {
  const { width: w, height: h, data } = out
  let seed = (w * 73856093) ^ (h * 19349663) ^ 0x9e3779b9
  const sample = Math.min(data.length, 256)
  for (let i = 0; i < sample; i += 4) {
    seed ^= (data[i]! * (i + 1)) ^ (data[i + 1]! << 5) ^ (data[i + 2]! << 11)
  }
  const rnd = mulberry32(seed >>> 0)

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = idx(x, y, w)
      if (data[i + 3]! < 8) continue
      data[i] = (data[i]! & 0xfe) | (rnd() < 0.5 ? 0 : 1)
      data[i + 1] = (data[i + 1]! & 0xfe) | (rnd() < 0.5 ? 0 : 1)
      data[i + 2] = (data[i + 2]! & 0xfe) | (rnd() < 0.5 ? 0 : 1)
      // Sparse ±1 luma nudge breaks simple correlation detectors.
      if (rnd() < 0.32) {
        const d = Math.sin((x * 12.9898 + y * 78.233) * 0.017) >= 0 ? 1 : -1
        data[i] = clampByte(data[i]! + d)
        data[i + 1] = clampByte(data[i + 1]! + d)
        data[i + 2] = clampByte(data[i + 2]! + d)
      }
    }
  }
}

/**
 * Best-effort scrub of invisible / steganographic watermarks (LSB payloads,
 * fragile high-frequency embeds, mild chroma carriers), then jam leftovers
 * with a random cover mark. Robust AI marks (SynthID-class etc.) may only
 * be weakened, not fully erased.
 */
export function removeDigitalWatermark(imageData: ImageData): ImageData {
  const { width: w, height: h, data } = imageData
  const out = new ImageData(new Uint8ClampedArray(data), w, h)

  // Pass 1: wipe classic LSB stego (2 bits ≈ ±3 levels).
  for (let i = 0; i < out.data.length; i += 4) {
    if (out.data[i + 3]! < 8) continue
    out.data[i] = out.data[i]! & 0xfc
    out.data[i + 1] = out.data[i + 1]! & 0xfc
    out.data[i + 2] = out.data[i + 2]! & 0xfc
  }

  // Pass 2: damp small high-frequency residuals (keep strong edges).
  const spatial = new Uint8ClampedArray(out.data)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = idx(x, y, w)
      if (spatial[i + 3]! < 8) continue
      let r = 0
      let g = 0
      let b = 0
      let n = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const j = idx(nx, ny, w)
          if (spatial[j + 3]! < 8) continue
          r += spatial[j]!
          g += spatial[j + 1]!
          b += spatial[j + 2]!
          n++
        }
      }
      if (!n) continue
      r /= n
      g /= n
      b /= n
      const res =
        Math.abs(spatial[i]! - r) +
        Math.abs(spatial[i + 1]! - g) +
        Math.abs(spatial[i + 2]! - b)
      // Tiny residuals → stego-like; large residuals → structure.
      const t = 0.58 * (1 - Math.min(1, res / 48))
      out.data[i] = clampByte(spatial[i]! * (1 - t) + r * t)
      out.data[i + 1] = clampByte(spatial[i + 1]! * (1 - t) + g * t)
      out.data[i + 2] = clampByte(spatial[i + 2]! * (1 - t) + b * t)
    }
  }

  // Pass 3: mild chroma smooth — many invisible marks ride Cb/Cr more than luma.
  const chromaSrc = new Uint8ClampedArray(out.data)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = idx(x, y, w)
      if (chromaSrc[i + 3]! < 8) continue
      const r0 = chromaSrc[i]!
      const g0 = chromaSrc[i + 1]!
      const b0 = chromaSrc[i + 2]!
      const y0 = 0.299 * r0 + 0.587 * g0 + 0.114 * b0
      let cb = 0
      let cr = 0
      let n = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const j = idx(nx, ny, w)
          if (chromaSrc[j + 3]! < 8) continue
          const r = chromaSrc[j]!
          const g = chromaSrc[j + 1]!
          const b = chromaSrc[j + 2]!
          const yy = 0.299 * r + 0.587 * g + 0.114 * b
          cb += b - yy
          cr += r - yy
          n++
        }
      }
      if (!n) continue
      cb /= n
      cr /= n
      // Keep 35% of original chroma so colors don't go muddy.
      const cb0 = b0 - y0
      const cr0 = r0 - y0
      const cbOut = cb0 * 0.35 + cb * 0.65
      const crOut = cr0 * 0.35 + cr * 0.65
      out.data[i] = clampByte(y0 + crOut)
      out.data[i + 1] = clampByte(y0 - 0.344136 * cbOut - 0.714136 * crOut)
      out.data[i + 2] = clampByte(y0 + cbOut)
    }
  }

  // Pass 4: re-scrub 1 LSB — filtering can reintroduce bit patterns.
  for (let i = 0; i < out.data.length; i += 4) {
    if (out.data[i + 3]! < 8) continue
    out.data[i] = out.data[i]! & 0xfe
    out.data[i + 1] = out.data[i + 1]! & 0xfe
    out.data[i + 2] = out.data[i + 2]! & 0xfe
  }

  // Pass 5: always jam with an unrelated cover mark (no separate option —
  // this action is already a whole-image destructive scrub).
  jamDigitalWatermarkCover(out)

  return out
}

export function applyMattingAction(imageData: ImageData, action: MattingAction): ImageData {
  switch (action) {
    case 'removeBg':
      return removeBackground(imageData)
    case 'removeWatermark':
      return removeWatermark(imageData)
    case 'removeDigitalWatermark':
      return removeDigitalWatermark(imageData)
    default:
      return imageData
  }
}

/** Draw a Fabric/HTML image source to ImageData (natural pixel size). */
export function imageSourceToImageData(source: CanvasImageSource, width: number, height: number): ImageData {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2d context unavailable')
  ctx.drawImage(source, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

export function imageDataToPngDataUrl(imageData: ImageData): string {
  const canvas = document.createElement('canvas')
  canvas.width = imageData.width
  canvas.height = imageData.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2d context unavailable')
  ctx.putImageData(imageData, 0, 0)
  return canvas.toDataURL('image/png')
}
