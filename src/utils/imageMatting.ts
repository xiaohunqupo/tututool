/** Classical in-browser matting helpers for the 抠图 tool. */

export type MattingAction = 'removeBg' | 'removeWatermark' | 'removeAiWatermark'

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

/**
 * Remove common semi-transparent overlays (pale logos / tiled marks) by
 * detecting low-saturation bright/dark residuals and inpainting them.
 */
export function removeWatermark(imageData: ImageData): ImageData {
  const { width: w, height: h, data } = imageData
  const out = new ImageData(new Uint8ClampedArray(data), w, h)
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
      // Neighborhood mean (excluding center).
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

/**
 * Target typical AI generator corner badges / logos and inpaint them.
 */
export function removeAiWatermark(imageData: ImageData): ImageData {
  const { width: w, height: h, data } = imageData
  const out = new ImageData(new Uint8ClampedArray(data), w, h)
  const mask = buildMask(w, h)
  const rects = cornerRects(w, h)

  for (const rect of rects) {
    // Build a rough anomaly map inside the corner.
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
        // Logos: sharp local contrast, often low-sat light/dark marks near edges.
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

  // Drop tiny speckles: keep components with enough mass in a corner.
  const grown = dilateMask(mask, w, h, 2)
  // Only keep if enough pixels flagged (avoid nuking busy corner content).
  let flagged = 0
  for (let i = 0; i < grown.length; i++) if (grown[i]) flagged++
  const maxCornerBudget = Math.round(w * h * 0.06)
  if (flagged > 40 && flagged < maxCornerBudget) {
    inpaintMasked(out.data, grown, w, h, 18)
  } else if (flagged >= maxCornerBudget) {
    // Too aggressive — fall back to watermark pass on corners only.
    const limited = buildMask(w, h)
    for (const rect of rects) {
      for (let y = rect.y0; y < rect.y1; y++) {
        for (let x = rect.x0; x < rect.x1; x++) {
          if (grown[y * w + x]) limited[y * w + x] = 1
        }
      }
    }
    // Thin: only keep high-variance subset already marked.
    inpaintMasked(out.data, limited, w, h, 10)
  }

  // Also run a light general watermark pass for translucent AI text overlays.
  return removeWatermark(out)
}

export function applyMattingAction(imageData: ImageData, action: MattingAction): ImageData {
  switch (action) {
    case 'removeBg':
      return removeBackground(imageData)
    case 'removeWatermark':
      return removeWatermark(imageData)
    case 'removeAiWatermark':
      return removeAiWatermark(imageData)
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
