/** Pixel cutout helpers for annotate rect / free-form selection (Paint-like). */

export type CutoutPoint = { x: number; y: number }

export type CutoutRegion =
  | { kind: 'rect'; left: number; top: number; width: number; height: number }
  | { kind: 'free'; points: CutoutPoint[] }

export type CutoutBounds = { left: number; top: number; width: number; height: number }

const MIN_SIDE = 3

export function cutoutBounds(region: CutoutRegion): CutoutBounds | null {
  if (region.kind === 'rect') {
    // Integerize by corners so the cut matches the dragged box (not floor+ceil width).
    const left = Math.floor(region.left)
    const top = Math.floor(region.top)
    const right = Math.ceil(region.left + region.width)
    const bottom = Math.ceil(region.top + region.height)
    const width = right - left
    const height = bottom - top
    if (width < MIN_SIDE || height < MIN_SIDE) return null
    return { left, top, width, height }
  }
  const pts = region.points
  if (pts.length < 3) return null
  let minX = pts[0].x
  let minY = pts[0].y
  let maxX = pts[0].x
  let maxY = pts[0].y
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  const left = Math.floor(minX)
  const top = Math.floor(minY)
  const width = Math.ceil(maxX) - left
  const height = Math.ceil(maxY) - top
  if (width < MIN_SIDE || height < MIN_SIDE) return null
  return { left, top, width, height }
}

function clipRectToImage(
  bounds: CutoutBounds,
  srcW: number,
  srcH: number,
): CutoutBounds | null {
  const left = Math.max(0, Math.min(srcW - 1, bounds.left))
  const top = Math.max(0, Math.min(srcH - 1, bounds.top))
  const right = Math.max(left + 1, Math.min(srcW, bounds.left + bounds.width))
  const bottom = Math.max(top + 1, Math.min(srcH, bounds.top + bounds.height))
  const width = right - left
  const height = bottom - top
  if (width < MIN_SIDE || height < MIN_SIDE) return null
  return { left, top, width, height }
}

function strokeFreePath(
  ctx: CanvasRenderingContext2D,
  points: CutoutPoint[],
  offsetX: number,
  offsetY: number,
) {
  if (points.length < 2) return
  ctx.beginPath()
  ctx.moveTo(points[0].x - offsetX, points[0].y - offsetY)
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x - offsetX, points[i].y - offsetY)
  }
  ctx.closePath()
}

/**
 * Copy the selection into a transparent PNG canvas and punch the same region
 * out of a full-size copy of the source (destination-out).
 */
export function extractAndPunchCutout(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  region: CutoutRegion,
): { cutout: HTMLCanvasElement; punched: HTMLCanvasElement; bounds: CutoutBounds } | null {
  const raw = cutoutBounds(region)
  if (!raw) return null
  const bounds = clipRectToImage(raw, srcW, srcH)
  if (!bounds) return null

  const punched = document.createElement('canvas')
  punched.width = srcW
  punched.height = srcH
  const punchCtx = punched.getContext('2d')
  if (!punchCtx) return null
  punchCtx.drawImage(source, 0, 0)

  const cutout = document.createElement('canvas')
  cutout.width = bounds.width
  cutout.height = bounds.height
  const cutCtx = cutout.getContext('2d')
  if (!cutCtx) return null
  cutCtx.drawImage(
    source,
    bounds.left,
    bounds.top,
    bounds.width,
    bounds.height,
    0,
    0,
    bounds.width,
    bounds.height,
  )

  if (region.kind === 'free') {
    cutCtx.globalCompositeOperation = 'destination-in'
    cutCtx.fillStyle = '#000'
    strokeFreePath(cutCtx, region.points, bounds.left, bounds.top)
    cutCtx.fill()

    punchCtx.globalCompositeOperation = 'destination-out'
    punchCtx.fillStyle = '#000'
    strokeFreePath(punchCtx, region.points, 0, 0)
    punchCtx.fill()
  } else {
    punchCtx.globalCompositeOperation = 'destination-out'
    punchCtx.fillStyle = '#000'
    punchCtx.fillRect(bounds.left, bounds.top, bounds.width, bounds.height)
  }

  return { cutout, punched, bounds }
}

/**
 * Magic-wand cut: keep only mask==1 pixels in the cutout tile, punch those
 * pixels out of a full-size copy. `mask` is row-major srcW*srcH (1 = selected).
 */
export function extractAndPunchMaskCutout(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  mask: Uint8Array,
  rawBounds: CutoutBounds,
): { cutout: HTMLCanvasElement; punched: HTMLCanvasElement; bounds: CutoutBounds } | null {
  if (mask.length !== srcW * srcH) return null
  const bounds = clipRectToImage(rawBounds, srcW, srcH)
  if (!bounds) return null

  const punched = document.createElement('canvas')
  punched.width = srcW
  punched.height = srcH
  const punchCtx = punched.getContext('2d')
  if (!punchCtx) return null
  punchCtx.drawImage(source, 0, 0)
  const punchedData = punchCtx.getImageData(0, 0, srcW, srcH)

  const cutout = document.createElement('canvas')
  cutout.width = bounds.width
  cutout.height = bounds.height
  const cutCtx = cutout.getContext('2d')
  if (!cutCtx) return null
  const cutData = cutCtx.createImageData(bounds.width, bounds.height)

  let kept = 0
  for (let y = 0; y < bounds.height; y++) {
    for (let x = 0; x < bounds.width; x++) {
      const sx = bounds.left + x
      const sy = bounds.top + y
      const mi = sy * srcW + sx
      if (!mask[mi]) continue
      const srcIdx = mi * 4
      const dstIdx = (y * bounds.width + x) * 4
      cutData.data[dstIdx] = punchedData.data[srcIdx]!
      cutData.data[dstIdx + 1] = punchedData.data[srcIdx + 1]!
      cutData.data[dstIdx + 2] = punchedData.data[srcIdx + 2]!
      cutData.data[dstIdx + 3] = punchedData.data[srcIdx + 3]!
      punchedData.data[srcIdx + 3] = 0
      kept++
    }
  }
  if (kept < 4) return null

  cutCtx.putImageData(cutData, 0, 0)
  punchCtx.putImageData(punchedData, 0, 0)
  return { cutout, punched, bounds }
}

export function canvasToPngDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png')
}
