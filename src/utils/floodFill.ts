export type FloodFillResult = {
  imageData: ImageData
  /** Inclusive pixel bounds of painted area (may equal full canvas). */
  bounds: { left: number; top: number; width: number; height: number }
  painted: number
}

/** Real ImageData in browsers; plain buffer shape in Node tests. */
export function createImageDataBuffer(
  width: number,
  height: number,
  data?: Uint8ClampedArray,
): ImageData {
  const w = Math.max(1, Math.floor(width))
  const h = Math.max(1, Math.floor(height))
  const buf = data ?? new Uint8ClampedArray(w * h * 4)
  if (typeof ImageData !== 'undefined') {
    try {
      return new ImageData(buf as ImageDataArray, w, h)
    } catch {
      // Some test/DOM shims reject the constructor — fall through.
    }
  }
  return { width: w, height: h, data: buf } as ImageData
}

function colorDistance(
  data: Uint8ClampedArray,
  idx: number,
  r: number,
  g: number,
  b: number,
  a: number,
): number {
  const dr = data[idx] - r
  const dg = data[idx + 1] - g
  const db = data[idx + 2] - b
  const da = data[idx + 3] - a
  return Math.sqrt(dr * dr + dg * dg + db * db + da * da * 0.25)
}

/**
 * Map UI tolerance 0–100 to max RGB(+A) Euclidean distance.
 * 0 ≈ exact match; 100 ≈ very loose (~220).
 */
export function toleranceToMaxDistance(tolerance: number): number {
  const t = Math.max(0, Math.min(100, tolerance))
  return (t / 100) * 220
}

export type FloodSelectResult = {
  /** 1 = in region; length = width * height. */
  mask: Uint8Array
  bounds: { left: number; top: number; width: number; height: number }
  selected: number
}

/**
 * Collect a 4-connected same-color region from (sx, sy) using the paint-bucket
 * distance metric. Used by fill (paint) and magic-wand cut (punch).
 */
export function floodSelectRegion(
  source: ImageData,
  sx: number,
  sy: number,
  maxDistance: number,
): FloodSelectResult | null {
  const { width, height, data } = source
  const x0 = Math.floor(sx)
  const y0 = Math.floor(sy)
  if (x0 < 0 || y0 < 0 || x0 >= width || y0 >= height) return null

  const startIdx = (y0 * width + x0) * 4
  const tr = data[startIdx]
  const tg = data[startIdx + 1]
  const tb = data[startIdx + 2]
  const ta = data[startIdx + 3]

  const mask = new Uint8Array(width * height)
  const stack: number[] = [x0, y0]
  let selected = 0
  let minX = x0
  let minY = y0
  let maxX = x0
  let maxY = y0

  const matches = (idx: number) => colorDistance(data, idx, tr, tg, tb, ta) <= maxDistance

  while (stack.length) {
    const y = stack.pop()!
    const x = stack.pop()!
    const i = y * width + x
    if (mask[i]) continue
    const idx = i * 4
    if (!matches(idx)) continue
    mask[i] = 1
    selected++
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
    if (x > 0) stack.push(x - 1, y)
    if (x + 1 < width) stack.push(x + 1, y)
    if (y > 0) stack.push(x, y - 1)
    if (y + 1 < height) stack.push(x, y + 1)
  }

  if (selected < 4) return null

  return {
    mask,
    bounds: {
      left: minX,
      top: minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    },
    selected,
  }
}

/**
 * Flood-fill a copy of `source` from (sx, sy) with `fillRgba`.
 * Returns null when the start pixel is out of bounds or nothing useful is painted.
 */
export function floodFill(
  source: ImageData,
  sx: number,
  sy: number,
  fillRgba: [number, number, number, number],
  maxDistance: number,
): FloodFillResult | null {
  const { width, height, data } = source
  const x0 = Math.floor(sx)
  const y0 = Math.floor(sy)
  if (x0 < 0 || y0 < 0 || x0 >= width || y0 >= height) return null

  const startIdx = (y0 * width + x0) * 4
  const tr = data[startIdx]
  const tg = data[startIdx + 1]
  const tb = data[startIdx + 2]
  const ta = data[startIdx + 3]

  const [fr, fg, fb, fa] = fillRgba
  // Already the fill color — skip (nothing visible changes), at any tolerance.
  if (Math.abs(tr - fr) + Math.abs(tg - fg) + Math.abs(tb - fb) + Math.abs(ta - fa) < 2) {
    return null
  }

  const region = floodSelectRegion(source, x0, y0, maxDistance)
  if (!region) return null

  const out = createImageDataBuffer(width, height)
  const { mask, bounds, selected } = region
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    const idx = i * 4
    out.data[idx] = fr
    out.data[idx + 1] = fg
    out.data[idx + 2] = fb
    out.data[idx + 3] = fa
  }

  return {
    imageData: out,
    bounds,
    painted: selected,
  }
}

/** Crop a flood-fill result to its non-transparent bounds (tight ImageData). */
export function cropFloodFillResult(result: FloodFillResult): {
  imageData: ImageData
  left: number
  top: number
} {
  const { imageData, bounds } = result
  const { left, top, width, height } = bounds
  const cropped = createImageDataBuffer(width, height)
  for (let y = 0; y < height; y++) {
    const srcRow = ((top + y) * imageData.width + left) * 4
    const dstRow = y * width * 4
    cropped.data.set(imageData.data.subarray(srcRow, srcRow + width * 4), dstRow)
  }
  return { imageData: cropped, left, top }
}

export function parseCssColorToRgba(color: string): [number, number, number, number] {
  const c = document.createElement('canvas')
  c.width = c.height = 1
  const ctx = c.getContext('2d')
  if (!ctx) return [227, 77, 89, 255]
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = '#000'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const d = ctx.getImageData(0, 0, 1, 1).data
  return [d[0], d[1], d[2], d[3]]
}
