import type { ExportFormat } from '@/types'
import { decodeImageToCanvas, encodeCanvas } from '@/utils/imageCodecs'
import { formatSupportsQuality, resolveInputMime } from '@/utils/imageFormats'

export type CompressMethod = 'standard' | 'highQuality' | 'targetSize'
export type TargetSizeUnit = 'KB' | 'MB'

export interface CompressOptions {
  input: Blob | File | HTMLCanvasElement
  mime: ExportFormat
  method: CompressMethod
  /** Used by standard compression (0–1). */
  quality?: number
  /** Absolute byte budget for targetSize. */
  targetBytes?: number
  /** Optional output size cap (pixels). */
  maxWidth?: number
  maxHeight?: number
}

export interface CompressResult {
  blob: Blob
  quality: number
  width: number
  height: number
}

/** Lossy quality formats that support the compress-method UI. */
export function formatSupportsCompress(mime: ExportFormat): boolean {
  return formatSupportsQuality(mime)
}

/** Source types the reference UI marks as unsupported for compress. */
export function isCompressUnsupportedSource(input: Blob | File): boolean {
  const mime = resolveInputMime(input)
  return mime === 'image/gif' || mime === 'image/apng' || mime === 'image/svg+xml'
}

export function targetBytesFromValue(value: number, unit: TargetSizeUnit): number {
  const n = Math.max(0.01, value)
  return unit === 'MB' ? Math.round(n * 1024 * 1024) : Math.round(n * 1024)
}

function resizeCanvas(
  source: HTMLCanvasElement,
  width: number,
  height: number,
): HTMLCanvasElement {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  if (w === source.width && h === source.height) return source
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, w, h)
  return out
}

function fitWithin(
  srcW: number,
  srcH: number,
  maxWidth?: number,
  maxHeight?: number,
): { width: number; height: number } {
  let width = srcW
  let height = srcH
  if (maxWidth && maxWidth > 0 && width > maxWidth) {
    height = (height * maxWidth) / width
    width = maxWidth
  }
  if (maxHeight && maxHeight > 0 && height > maxHeight) {
    width = (width * maxHeight) / height
    height = maxHeight
  }
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
}

async function encodeAt(
  canvas: HTMLCanvasElement,
  mime: ExportFormat,
  quality: number,
): Promise<Blob> {
  return encodeCanvas(canvas, mime, quality)
}

/** Binary-search the highest quality whose blob fits under `targetBytes`. */
async function searchQualityUnderBudget(
  canvas: HTMLCanvasElement,
  mime: ExportFormat,
  targetBytes: number,
  minQ = 0.1,
  maxQ = 0.95,
  rounds = 8,
): Promise<{ blob: Blob; quality: number } | null> {
  let lo = minQ
  let hi = maxQ
  let best: { blob: Blob; quality: number } | null = null

  const high = await encodeAt(canvas, mime, hi)
  if (high.size <= targetBytes) return { blob: high, quality: hi }

  for (let i = 0; i < rounds; i++) {
    const mid = (lo + hi) / 2
    const blob = await encodeAt(canvas, mime, mid)
    if (blob.size <= targetBytes) {
      best = { blob, quality: mid }
      lo = mid
    } else {
      hi = mid
    }
  }
  return best
}

/**
 * High-quality mode: keep clarity (quality floor) while pushing size down.
 * Picks the lowest quality in [floor, ceiling] that still sits near the
 * diminishing-returns knee versus encoding at the floor.
 */
async function compressHighQuality(
  canvas: HTMLCanvasElement,
  mime: ExportFormat,
): Promise<{ blob: Blob; quality: number }> {
  const floor = 0.72
  const ceiling = 0.92
  const atFloor = await encodeAt(canvas, mime, floor)
  const atCeil = await encodeAt(canvas, mime, ceiling)

  // Already tiny / poorly compressible — keep clarity.
  if (atCeil.size <= atFloor.size * 1.05) {
    return { blob: atCeil, quality: ceiling }
  }

  // Target ~ halfway between floor and ceiling sizes (aggressive but clear).
  const target = Math.round(atFloor.size + (atCeil.size - atFloor.size) * 0.15)
  const found = await searchQualityUnderBudget(canvas, mime, target, floor, ceiling, 7)
  if (found) return found
  return { blob: atFloor, quality: floor }
}

async function compressToTargetSize(
  source: HTMLCanvasElement,
  mime: ExportFormat,
  targetBytes: number,
  maxWidth?: number,
  maxHeight?: number,
): Promise<{ blob: Blob; quality: number; width: number; height: number }> {
  let { width, height } = fitWithin(source.width, source.height, maxWidth, maxHeight)
  let canvas = resizeCanvas(source, width, height)

  for (let scalePass = 0; scalePass < 8; scalePass++) {
    const found = await searchQualityUnderBudget(canvas, mime, targetBytes)
    if (found) {
      return { blob: found.blob, quality: found.quality, width, height }
    }
    // Still too large even at low quality — shrink resolution and retry.
    width = Math.max(1, Math.round(width * 0.85))
    height = Math.max(1, Math.round(height * 0.85))
    if (width <= 16 || height <= 16) break
    canvas = resizeCanvas(source, width, height)
  }

  const fallbackQ = 0.1
  const blob = await encodeAt(canvas, mime, fallbackQ)
  return { blob, quality: fallbackQ, width, height }
}

export async function compressImage(options: CompressOptions): Promise<CompressResult> {
  const { input, mime, method } = options
  if (!formatSupportsCompress(mime)) {
    throw new Error('当前导出格式不支持有损压缩')
  }

  const source =
    input instanceof HTMLCanvasElement ? input : await decodeImageToCanvas(input)

  if (method === 'standard') {
    const quality = Math.min(1, Math.max(0.1, options.quality ?? 0.85))
    const dims = fitWithin(source.width, source.height, options.maxWidth, options.maxHeight)
    const canvas = resizeCanvas(source, dims.width, dims.height)
    const blob = await encodeAt(canvas, mime, quality)
    return { blob, quality, width: canvas.width, height: canvas.height }
  }

  if (method === 'highQuality') {
    const dims = fitWithin(source.width, source.height, options.maxWidth, options.maxHeight)
    const canvas = resizeCanvas(source, dims.width, dims.height)
    const { blob, quality } = await compressHighQuality(canvas, mime)
    return { blob, quality, width: canvas.width, height: canvas.height }
  }

  const targetBytes = options.targetBytes ?? 200 * 1024
  return compressToTargetSize(
    source,
    mime,
    targetBytes,
    options.maxWidth,
    options.maxHeight,
  )
}
