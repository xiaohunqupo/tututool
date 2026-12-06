import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import * as UTIF from 'utif2'
import type { ExportFormat } from '@/types'
import {
  formatNeedsOpaqueBackground,
  isHeicMime,
  isTiffMime,
  resolveInputMime,
} from '@/utils/imageFormats'

export async function loadImageElement(src: string | Blob | File): Promise<HTMLImageElement> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.crossOrigin = 'anonymous'
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('图片加载失败'))
      img.src = url
    })
    return img
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url)
  }
}

function canvasFromImageData(data: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = data.width
  canvas.height = data.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.putImageData(data, 0, 0)
  return canvas
}

async function decodeTiffBlob(blob: Blob): Promise<HTMLCanvasElement> {
  const buffer = await blob.arrayBuffer()
  const ifds = UTIF.decode(buffer)
  if (!ifds.length) throw new Error('无法解析 TIFF')
  const ifd = ifds[0]!
  UTIF.decodeImage(buffer, ifd)
  const rgba = UTIF.toRGBA8(ifd)
  const width = ifd.width
  const height = ifd.height
  return canvasFromImageData(new ImageData(new Uint8ClampedArray(rgba), width, height))
}

async function decodeHeicBlob(blob: Blob): Promise<HTMLCanvasElement> {
  const heic2any = (await import('heic2any')).default
  const converted = await heic2any({ blob, toType: 'image/png', quality: 1 })
  const png = Array.isArray(converted) ? converted[0] : converted
  if (!png) throw new Error('HEIC 转换失败')
  const img = await loadImageElement(png)
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.drawImage(img, 0, 0)
  return canvas
}

async function decodeViaBrowser(blob: Blob): Promise<HTMLCanvasElement> {
  try {
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      throw new Error('Canvas 不可用')
    }
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return canvas
  } catch {
    const img = await loadImageElement(blob)
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.drawImage(img, 0, 0)
    return canvas
  }
}

/** Decode any supported open format into a canvas (RGBA). */
export async function decodeImageToCanvas(input: Blob | File): Promise<HTMLCanvasElement> {
  const mime = resolveInputMime(input)
  if (isHeicMime(mime)) return decodeHeicBlob(input)
  if (isTiffMime(mime)) return decodeTiffBlob(input)
  return decodeViaBrowser(input)
}

/**
 * Normalize an input file into a browser-displayable blob (PNG for HEIC/TIFF),
 * suitable for object URLs and Fabric loading.
 */
export async function decodeToDisplayBlob(input: Blob | File): Promise<{
  blob: Blob
  mime: string
  width: number
  height: number
}> {
  const mime = resolveInputMime(input)
  if (!isHeicMime(mime) && !isTiffMime(mime)) {
    const canvas = await decodeViaBrowser(input)
    return {
      blob: input,
      mime: mime.startsWith('image/') ? mime : input.type || 'image/png',
      width: canvas.width,
      height: canvas.height,
    }
  }
  const canvas = await decodeImageToCanvas(input)
  const blob = await canvasToPngBlob(canvas)
  return { blob, mime: 'image/png', width: canvas.width, height: canvas.height }
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('导出失败'))), 'image/png')
  })
}

function getRgba(canvas: HTMLCanvasElement, opaqueBackground: boolean): ImageData {
  if (!opaqueBackground) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    return ctx.getImageData(0, 0, canvas.width, canvas.height)
  }
  const off = document.createElement('canvas')
  off.width = canvas.width
  off.height = canvas.height
  const ctx = off.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, off.width, off.height)
  ctx.drawImage(canvas, 0, 0)
  return ctx.getImageData(0, 0, off.width, off.height)
}

function encodeBmp(rgba: Uint8ClampedArray, width: number, height: number): Blob {
  const rowSize = (width * 3 + 3) & ~3
  const pixelSize = rowSize * height
  const fileSize = 54 + pixelSize
  const buffer = new ArrayBuffer(fileSize)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)

  view.setUint8(0, 0x42) // B
  view.setUint8(1, 0x4d) // M
  view.setUint32(2, fileSize, true)
  view.setUint32(10, 54, true)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 24, true)
  view.setUint32(34, pixelSize, true)

  let offset = 54
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      const i = row + x * 4
      bytes[offset++] = rgba[i + 2]! // B
      bytes[offset++] = rgba[i + 1]! // G
      bytes[offset++] = rgba[i]! // R
    }
    offset += rowSize - width * 3
  }

  return new Blob([buffer], { type: 'image/bmp' })
}

function encodeGif(rgba: Uint8ClampedArray, width: number, height: number): Blob {
  const palette = quantize(rgba, 256)
  const index = applyPalette(rgba, palette)
  const gif = GIFEncoder()
  gif.writeFrame(index, width, height, { palette })
  gif.finish()
  const bytes = gif.bytes()
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy], { type: 'image/gif' })
}

function encodeTiff(rgba: Uint8ClampedArray, width: number, height: number): Blob {
  const buffer = UTIF.encodeImage(new Uint8Array(rgba), width, height)
  return new Blob([buffer], { type: 'image/tiff' })
}

async function encodeIco(canvas: HTMLCanvasElement): Promise<Blob> {
  const size = Math.min(256, Math.max(1, Math.min(canvas.width, canvas.height)))
  const side = Math.min(canvas.width, canvas.height)
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const ctx = off.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  const sx = Math.floor((canvas.width - side) / 2)
  const sy = Math.floor((canvas.height - side) / 2)
  ctx.drawImage(canvas, sx, sy, side, side, 0, 0, size, size)

  const pngBlob = await canvasToPngBlob(off)
  const png = new Uint8Array(await pngBlob.arrayBuffer())
  const header = new ArrayBuffer(6 + 16)
  const view = new DataView(header)
  view.setUint16(0, 0, true) // reserved
  view.setUint16(2, 1, true) // type icon
  view.setUint16(4, 1, true) // count
  view.setUint8(6, size >= 256 ? 0 : size)
  view.setUint8(7, size >= 256 ? 0 : size)
  view.setUint8(8, 0)
  view.setUint8(9, 0)
  view.setUint16(10, 1, true)
  view.setUint16(12, 32, true)
  view.setUint32(14, png.byteLength, true)
  view.setUint32(18, 6 + 16, true)
  return new Blob([header, png], { type: 'image/x-icon' })
}

function nativeCanvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.size === 0) {
          reject(new Error(`浏览器不支持导出 ${mime}`))
          return
        }
        resolve(blob)
      },
      mime,
      quality,
    )
  })
}

/** Encode a canvas into the requested export format. */
export async function encodeCanvas(
  source: HTMLCanvasElement,
  mime: ExportFormat,
  quality = 0.92,
): Promise<Blob> {
  const opaque = formatNeedsOpaqueBackground(mime)
  let canvas = source
  if (opaque) {
    const off = document.createElement('canvas')
    off.width = source.width
    off.height = source.height
    const ctx = off.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, off.width, off.height)
    ctx.drawImage(source, 0, 0)
    canvas = off
  }

  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    mime === 'image/avif'
  ) {
    return nativeCanvasToBlob(canvas, mime, quality)
  }

  if (mime === 'image/x-icon') return encodeIco(canvas)

  const { data, width, height } = getRgba(canvas, false)
  if (mime === 'image/bmp') return encodeBmp(data, width, height)
  if (mime === 'image/gif') return encodeGif(data, width, height)
  if (mime === 'image/tiff') return encodeTiff(data, width, height)

  throw new Error(`不支持的导出格式：${mime}`)
}

export async function encodeImageSource(
  input: Blob | File | HTMLImageElement | HTMLCanvasElement,
  mime: ExportFormat,
  quality = 0.92,
): Promise<Blob> {
  if (input instanceof HTMLCanvasElement) {
    return encodeCanvas(input, mime, quality)
  }
  if (input instanceof HTMLImageElement) {
    const canvas = document.createElement('canvas')
    canvas.width = input.naturalWidth
    canvas.height = input.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.drawImage(input, 0, 0)
    return encodeCanvas(canvas, mime, quality)
  }
  const canvas = await decodeImageToCanvas(input)
  return encodeCanvas(canvas, mime, quality)
}
