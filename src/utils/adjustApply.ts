/** Headless apply of an adjust (crop/rotate/flip/output) recipe onto raw RGBA frames. */

export type AdjustCropShape = 'rect' | 'roundRect' | 'ellipse'

export type AdjustRecipe = {
  boardW: number
  boardH: number
  frame: { left: number; top: number; width: number; height: number }
  outputW: number
  outputH: number
  /** Size preset keeps absolute output px when frames differ in natural size. */
  fixedOutput: boolean
  shape: AdjustCropShape
  cornerRadius: number
  nearest: boolean
  image: {
    left: number
    top: number
    scaleX: number
    scaleY: number
    angle: number
    flipX: boolean
    flipY: boolean
    originX: string
    originY: string
    elementW: number
    elementH: number
  }
}

function paintRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function originOffset(origin: string, size: number): number {
  if (origin === 'center') return -size / 2
  if (origin === 'right' || origin === 'bottom') return -size
  return 0
}

function drawFabricLikeImage(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  pose: AdjustRecipe['image'],
) {
  ctx.save()
  ctx.translate(pose.left, pose.top)
  ctx.rotate((pose.angle * Math.PI) / 180)
  const sx = (pose.flipX ? -1 : 1) * pose.scaleX
  const sy = (pose.flipY ? -1 : 1) * pose.scaleY
  ctx.scale(sx, sy)
  const ox = originOffset(pose.originX, pose.elementW)
  const oy = originOffset(pose.originY, pose.elementH)
  ctx.drawImage(source, ox, oy, pose.elementW, pose.elementH)
  ctx.restore()
}

function maskHoleInPlace(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  shape: AdjustCropShape,
  cornerRadius: number,
) {
  if (shape === 'rect') return
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = '#000'
  if (shape === 'ellipse') {
    ctx.beginPath()
    ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2)
    ctx.closePath()
    ctx.fill()
  } else {
    paintRoundedRect(ctx, 0, 0, width, height, cornerRadius)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
}

function rgbaToPngBlobViaCanvas(rgba: Uint8ClampedArray, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new Error('2d context unavailable'))
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('toBlob failed'))), 'image/png')
  })
}

/**
 * Apply a captured adjust recipe to one RGBA buffer.
 * Draws only into the crop hole (no full pasteboard allocation).
 */
export function applyAdjustRecipeToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  recipe: AdjustRecipe,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const refW = Math.max(1, recipe.image.elementW)
  const refH = Math.max(1, recipe.image.elementH)
  const kx = width / refW
  const ky = height / refH

  const frameLeft = recipe.frame.left * kx
  const frameTop = recipe.frame.top * ky
  const frameW = Math.max(1, Math.round(recipe.frame.width * kx))
  const frameH = Math.max(1, Math.round(recipe.frame.height * ky))
  const finalOutW = recipe.fixedOutput
    ? Math.max(1, Math.round(recipe.outputW))
    : Math.max(1, Math.round(recipe.outputW * kx))
  const finalOutH = recipe.fixedOutput
    ? Math.max(1, Math.round(recipe.outputH))
    : Math.max(1, Math.round(recipe.outputH * ky))

  const pose: AdjustRecipe['image'] = {
    ...recipe.image,
    left: recipe.image.left * kx,
    top: recipe.image.top * ky,
    elementW: width,
    elementH: height,
  }

  const src = document.createElement('canvas')
  src.width = Math.max(1, width)
  src.height = Math.max(1, height)
  const srcCtx = src.getContext('2d')
  if (!srcCtx) throw new Error('2d context unavailable')
  srcCtx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0)

  const hole = document.createElement('canvas')
  hole.width = frameW
  hole.height = frameH
  const holeCtx = hole.getContext('2d')
  if (!holeCtx) throw new Error('2d context unavailable')
  holeCtx.imageSmoothingEnabled = !recipe.nearest
  // Crop by shifting the world so the hole's top-left is the canvas origin.
  holeCtx.translate(-frameLeft, -frameTop)
  drawFabricLikeImage(holeCtx, src, pose)
  holeCtx.setTransform(1, 0, 0, 1, 0, 0)
  maskHoleInPlace(holeCtx, frameW, frameH, recipe.shape, recipe.cornerRadius * Math.min(kx, ky))

  if (hole.width === finalOutW && hole.height === finalOutH) {
    const data = holeCtx.getImageData(0, 0, hole.width, hole.height)
    return { rgba: data.data, width: hole.width, height: hole.height }
  }

  const out = document.createElement('canvas')
  out.width = finalOutW
  out.height = finalOutH
  const outCtx = out.getContext('2d')
  if (!outCtx) throw new Error('2d context unavailable')
  outCtx.imageSmoothingEnabled = !recipe.nearest
  outCtx.drawImage(hole, 0, 0, finalOutW, finalOutH)
  const data = outCtx.getImageData(0, 0, finalOutW, finalOutH)
  return { rgba: data.data, width: finalOutW, height: finalOutH }
}

export type AdjustFrameInput = {
  id: string
  rgba: Uint8ClampedArray
  width: number
  height: number
  delayMs: number
}

export type AdjustFrameOutput = {
  id: string
  rgba: Uint8ClampedArray
  width: number
  height: number
  delayMs: number
  blob: Blob
}

/**
 * Apply recipe to many frames; encodes preview PNGs with the browser encoder.
 * Calls `onProgress(done, total)` sparingly (not every frame).
 */
export async function applyAdjustRecipeToFrames(
  frames: AdjustFrameInput[],
  recipe: AdjustRecipe,
  onProgress?: (done: number, total: number) => void | Promise<void>,
): Promise<AdjustFrameOutput[]> {
  const total = frames.length
  const out: AdjustFrameOutput[] = []
  const progressEvery = Math.max(1, Math.ceil(total / 12))

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i]!
    const next = applyAdjustRecipeToRgba(frame.rgba, frame.width, frame.height, recipe)
    const copy = new Uint8ClampedArray(next.rgba)
    const blob = await rgbaToPngBlobViaCanvas(copy, next.width, next.height)
    out.push({
      id: frame.id,
      rgba: copy,
      width: next.width,
      height: next.height,
      delayMs: frame.delayMs,
      blob,
    })
    const done = i + 1
    if (onProgress && (done === total || done % progressEvery === 0)) {
      await onProgress(done, total)
    }
  }
  return out
}
