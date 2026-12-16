import type { PdfWatermarkRecipe } from '@/utils/pdfLayouts'

/** Map size 1–100 → fraction of the short paper edge (≈ old S…L range). */
const SIZE_SCALE_MIN = 0.02
const SIZE_SCALE_MAX = 0.07

function fontPx(recipe: PdfWatermarkRecipe, width: number, height: number) {
  const edge = Math.min(width, height)
  const t = Math.max(1, Math.min(100, recipe.size)) / 100
  const scale = SIZE_SCALE_MIN + t * (SIZE_SCALE_MAX - SIZE_SCALE_MIN)
  return Math.max(12, Math.round(edge * scale))
}

/** Map spacing 0–100 → gap multiplier on font size between tiled marks. */
function tileGapFactor(spacing: number) {
  const t = Math.max(0, Math.min(100, spacing)) / 100
  return 0.15 + t * 2.5
}

function parseColor(color: string, alpha: number) {
  const raw = (color || '#000000').trim()
  if (raw.startsWith('rgba(') || raw.startsWith('rgb(')) return raw
  const hex = raw.replace('#', '')
  if (hex.length === 3) {
    const r = parseInt(hex[0] + hex[0], 16)
    const g = parseInt(hex[1] + hex[1], 16)
    const b = parseInt(hex[2] + hex[2], 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  if (hex.length >= 6) {
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  return `rgba(0,0,0,${alpha})`
}

function watermarkLines(text: string) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line, i, arr) => line.length > 0 || (i > 0 && i < arr.length - 1))
}

function measureLines(ctx: CanvasRenderingContext2D, lines: string[], fontSize: number, weight = '600') {
  ctx.font = `${weight} ${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`
  let maxW = 0
  for (const line of lines) maxW = Math.max(maxW, ctx.measureText(line).width)
  const lineHeight = fontSize * 1.25
  return { maxW, lineHeight, totalH: lineHeight * Math.max(1, lines.length) }
}

function drawMultilineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  fill: string,
  fontWeight = '600',
) {
  const lines = watermarkLines(text)
  if (!lines.length) return { width: 0, height: 0 }
  const { maxW, lineHeight, totalH } = measureLines(ctx, lines, fontSize, fontWeight)
  ctx.fillStyle = fill
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], 0, -totalH / 2 + lineHeight * (i + 0.5))
  }
  return { width: maxW, height: totalH }
}

function drawTextMark(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  fill: string,
) {
  drawMultilineText(ctx, text, fontSize, fill)
}

/** Reference 1: serrated ring + double circles + horizontal bars + center text. */
function drawSealMark(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  fill: string,
) {
  const lines = watermarkLines(text)
  const { maxW, totalH } = measureLines(ctx, lines, fontSize, '700')
  const contentR = Math.max(fontSize * 2.2, Math.hypot(maxW * 0.55, totalH * 0.7) + fontSize * 0.55)
  const innerR = contentR
  const midR = contentR * 1.12
  const outerR = contentR * 1.28
  const tooth = contentR * 0.1
  const teeth = 48

  ctx.strokeStyle = fill
  ctx.fillStyle = fill
  ctx.lineWidth = Math.max(1.2, fontSize * 0.06)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  // Serrated outer edge
  ctx.beginPath()
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2
    const a1 = ((i + 0.5) / teeth) * Math.PI * 2
    const a2 = ((i + 1) / teeth) * Math.PI * 2
    const x0 = Math.cos(a0) * outerR
    const y0 = Math.sin(a0) * outerR
    const xt = Math.cos(a1) * (outerR + tooth)
    const yt = Math.sin(a1) * (outerR + tooth)
    const x2 = Math.cos(a2) * outerR
    const y2 = Math.sin(a2) * outerR
    if (i === 0) ctx.moveTo(x0, y0)
    ctx.lineTo(xt, yt)
    ctx.lineTo(x2, y2)
  }
  ctx.closePath()
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, 0, midR, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, 0, innerR, 0, Math.PI * 2)
  ctx.stroke()

  // Horizontal dividers through the middle band
  const band = Math.max(totalH * 0.55, fontSize * 0.85)
  const y1 = -band
  const y2 = band
  const halfChord = (r: number, y: number) => Math.sqrt(Math.max(0, r * r - y * y))
  const xOuter = halfChord(midR * 0.98, y1) 
  ctx.beginPath()
  ctx.moveTo(-xOuter, y1)
  ctx.lineTo(xOuter, y1)
  ctx.moveTo(-xOuter, y2)
  ctx.lineTo(xOuter, y2)
  ctx.stroke()

  drawMultilineText(ctx, text, fontSize, fill, '700')
}

/** Reference 2: double arcs interrupted by a jagged-side banner. */
function drawBadgeMark(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  fill: string,
) {
  const lines = watermarkLines(text)
  const { maxW, totalH } = measureLines(ctx, lines, fontSize, '700')
  const padX = fontSize * 0.55
  const padY = fontSize * 0.38
  const bannerW = maxW + padX * 2
  const bannerH = totalH + padY * 2
  const rOuter = Math.max(bannerW * 0.55, bannerH * 1.55, fontSize * 2.4)
  const rInner = rOuter * 0.82
  const halfH = bannerH / 2
  // Gap where arcs meet the banner (slightly larger than half height)
  const gap = halfH + fontSize * 0.08

  ctx.strokeStyle = fill
  ctx.fillStyle = fill
  ctx.lineWidth = Math.max(1.4, fontSize * 0.07)
  ctx.lineCap = 'round'

  // Top and bottom double arcs (broken by banner)
  for (const r of [rOuter, rInner]) {
    const a = Math.asin(Math.min(0.95, gap / r))
    ctx.beginPath()
    ctx.arc(0, 0, r, -Math.PI + a, -a)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, r, a, Math.PI - a)
    ctx.stroke()
  }

  // Jagged (deckle) vertical sides of the banner
  const zig = Math.max(2.2, fontSize * 0.18)
  const steps = Math.max(5, Math.round(bannerH / (zig * 1.1)))
  ctx.beginPath()
  ctx.moveTo(-bannerW / 2, -halfH)
  ctx.lineTo(bannerW / 2, -halfH)
  for (let i = 1; i <= steps; i++) {
    const y = -halfH + (bannerH * i) / steps
    const x = bannerW / 2 + (i % 2 === 1 ? zig : 0)
    ctx.lineTo(x, y)
  }
  ctx.lineTo(-bannerW / 2, halfH)
  for (let i = 1; i <= steps; i++) {
    const y = halfH - (bannerH * i) / steps
    const x = -bannerW / 2 - (i % 2 === 1 ? zig : 0)
    ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.stroke()

  drawMultilineText(ctx, text, fontSize, fill, '700')
}

/** Reference 3: solid outer frame + dashed inner rectangle (equal padding). */
function drawStampMark(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  fill: string,
) {
  const lines = watermarkLines(text)
  const { maxW, totalH } = measureLines(ctx, lines, fontSize, '700')
  const padX = fontSize * 0.55
  const padY = fontSize * 0.42
  const innerW = maxW + padX * 2
  const innerH = totalH + padY * 2
  const gap = Math.max(3, fontSize * 0.18)
  const outerW = innerW + gap * 2
  const outerH = innerH + gap * 2
  const lw = Math.max(1.6, fontSize * 0.08)

  ctx.strokeStyle = fill
  ctx.fillStyle = fill
  ctx.lineWidth = lw
  ctx.lineCap = 'square'
  ctx.lineJoin = 'miter'
  ctx.setLineDash([])

  // Outer solid rectangle — same inset on all sides around the dashed inner frame
  ctx.strokeRect(-outerW / 2, -outerH / 2, outerW, outerH)

  // Inner dashed rectangle
  ctx.setLineDash([Math.max(2, fontSize * 0.14), Math.max(2, fontSize * 0.12)])
  ctx.strokeRect(-innerW / 2, -innerH / 2, innerW, innerH)
  ctx.setLineDash([])

  drawMultilineText(ctx, text, fontSize, fill, '700')
}

function paintMark(
  ctx: CanvasRenderingContext2D,
  recipe: PdfWatermarkRecipe,
  text: string,
  fontSize: number,
  fill: string,
) {
  if (recipe.style === 'seal') drawSealMark(ctx, text, fontSize, fill)
  else if (recipe.style === 'badge') drawBadgeMark(ctx, text, fontSize, fill)
  else if (recipe.style === 'stamp') drawStampMark(ctx, text, fontSize, fill)
  else drawTextMark(ctx, text, fontSize, fill)
}

function estimateMarkSpan(
  ctx: CanvasRenderingContext2D,
  recipe: PdfWatermarkRecipe,
  text: string,
  fontSize: number,
) {
  const lines = watermarkLines(text)
  const { maxW, totalH } = measureLines(ctx, lines, fontSize, '700')
  if (recipe.style === 'seal') {
    const contentR = Math.max(fontSize * 2.2, Math.hypot(maxW * 0.55, totalH * 0.7) + fontSize * 0.55)
    const span = contentR * 1.28 * 2 + fontSize * 0.4
    return { w: span, h: span }
  }
  if (recipe.style === 'badge') {
    const bannerW = maxW + fontSize * 1.1
    const bannerH = totalH + fontSize * 0.76
    const r = Math.max(bannerW * 0.55, bannerH * 1.55, fontSize * 2.4)
    return { w: r * 2.1, h: r * 2.1 }
  }
  if (recipe.style === 'stamp') {
    const innerW = maxW + fontSize * 1.1
    const innerH = totalH + fontSize * 0.84
    const gap = Math.max(3, fontSize * 0.18)
    return { w: innerW + gap * 4, h: innerH + gap * 4 }
  }
  return { w: maxW + fontSize, h: totalH + fontSize }
}

/** Draw watermark into an existing 2D context (paper coordinates). */
export function paintPdfWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  recipe: PdfWatermarkRecipe,
) {
  if (recipe.style === 'none') return
  const text = recipe.text.trim()
  if (!text) return

  const alpha = Math.min(1, Math.max(0.05, recipe.opacity / 100))
  const fill = parseColor(recipe.color, alpha)
  const fontSize = fontPx(recipe, width, height)
  const angle = (recipe.angle * Math.PI) / 180

  ctx.save()
  if (recipe.pattern === 'single') {
    ctx.translate(width / 2, height / 2)
    ctx.rotate(angle)
    paintMark(ctx, recipe, text, fontSize, fill)
    ctx.restore()
    return
  }

  const span = estimateMarkSpan(ctx, recipe, text, fontSize)
  const gap = fontSize * tileGapFactor(recipe.spacing)
  const stepX = span.w + gap
  const stepY = span.h + gap * 0.85
  const diag = Math.hypot(width, height)
  const cols = Math.ceil(diag / stepX) + 2
  const rows = Math.ceil(diag / stepY) + 2

  ctx.translate(width / 2, height / 2)
  ctx.rotate(angle)
  for (let row = -rows; row <= rows; row++) {
    for (let col = -cols; col <= cols; col++) {
      const x = col * stepX + (row % 2 === 0 ? 0 : stepX * 0.5)
      const y = row * stepY
      ctx.save()
      ctx.translate(x, y)
      paintMark(ctx, recipe, text, fontSize, fill)
      ctx.restore()
    }
  }
  ctx.restore()
}

/** Rasterize watermark to a PNG data URL sized to the paper. */
export function renderPdfWatermarkDataUrl(
  width: number,
  height: number,
  recipe: PdfWatermarkRecipe,
): string | null {
  if (recipe.style === 'none' || !recipe.text.trim()) return null
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  paintPdfWatermark(ctx, w, h, recipe)
  return canvas.toDataURL('image/png')
}

/**
 * Crop a page-sized watermark into an image-sized PNG.
 * Glyph scale stays page-based so image marks match the page underlay.
 */
export function renderPdfWatermarkCropDataUrl(
  pageWidth: number,
  pageHeight: number,
  crop: { left: number; top: number; width: number; height: number },
  recipe: PdfWatermarkRecipe,
): string | null {
  if (recipe.style === 'none' || !recipe.text.trim()) return null
  const pageW = Math.max(1, Math.round(pageWidth))
  const pageH = Math.max(1, Math.round(pageHeight))
  const tileW = Math.max(1, Math.round(crop.width))
  const tileH = Math.max(1, Math.round(crop.height))
  const page = document.createElement('canvas')
  page.width = pageW
  page.height = pageH
  const pageCtx = page.getContext('2d')
  if (!pageCtx) return null
  paintPdfWatermark(pageCtx, pageW, pageH, recipe)

  const cropCanvas = document.createElement('canvas')
  cropCanvas.width = tileW
  cropCanvas.height = tileH
  const cropCtx = cropCanvas.getContext('2d')
  if (!cropCtx) return null
  cropCtx.drawImage(
    page,
    crop.left,
    crop.top,
    tileW,
    tileH,
    0,
    0,
    tileW,
    tileH,
  )
  return cropCanvas.toDataURL('image/png')
}
