import type { ExportFormat } from '@/types'
import {
  decodeToDisplayBlob,
  encodeCanvas,
  encodeImageSource,
  loadImageElement,
  type EncodeCanvasOptions,
} from '@/utils/imageCodecs'
import { extForMime as extForExportMime, isExportFormat } from '@/utils/imageFormats'

export { loadImageElement }
export { OPEN_ACCEPT, EXPORT_FORMAT_OPTIONS, formatSupportsQuality, isExportFormat } from '@/utils/imageFormats'
export {
  encodeCanvas,
  encodeImageSource,
  decodeImageToCanvas,
  decodeToDisplayBlob,
  type EncodeCanvasOptions,
} from '@/utils/imageCodecs'

export function formatBytes(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} K`
  return `${(size / (1024 * 1024)).toFixed(2)} M`
}

export function extForMime(mime: ExportFormat) {
  return extForExportMime(mime)
}

export function renameWithExt(name: string, mime: ExportFormat) {
  const base = name.replace(/\.[^.]+$/, '') || 'image'
  return `${base}.${extForMime(mime)}`
}

export async function fileToBitmapMeta(file: File) {
  const decoded = await decodeToDisplayBlob(file)
  const url = URL.createObjectURL(decoded.blob)
  try {
    const img = await loadImageElement(url)
    return {
      url,
      width: decoded.width || img.naturalWidth,
      height: decoded.height || img.naturalHeight,
      img,
      mime: decoded.mime,
      displayBlob: decoded.blob,
    }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

export async function canvasToBlob(
  source: HTMLCanvasElement | OffscreenCanvas,
  mime: ExportFormat,
  quality = 0.92,
  options?: EncodeCanvasOptions,
): Promise<Blob> {
  if (source instanceof HTMLCanvasElement) {
    return encodeCanvas(source, mime, quality, options)
  }
  // OffscreenCanvas: prefer convertToBlob for native types, else bridge via 2d canvas.
  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    mime === 'image/avif'
  ) {
    try {
      return await (source as OffscreenCanvas).convertToBlob({
        type: mime,
        quality: options?.quality ?? quality,
      })
    } catch {
      // fall through
    }
  }
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.drawImage(source as OffscreenCanvas, 0, 0)
  return encodeCanvas(canvas, mime, quality, options)
}

export async function convertImageBlob(
  input: Blob | File | HTMLImageElement | HTMLCanvasElement,
  mime: ExportFormat,
  quality = 0.92,
  options?: EncodeCanvasOptions,
): Promise<Blob> {
  if (!isExportFormat(mime)) throw new Error(`不支持的导出格式：${mime}`)
  return encodeImageSource(input, mime, quality, options)
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export async function copyImageBlob(blob: Blob) {
  if (!navigator.clipboard || !window.ClipboardItem) {
    throw new Error('当前浏览器不支持复制图片')
  }
  // Clipboard often only accepts PNG; re-encode when needed.
  let payload = blob
  if (blob.type && blob.type !== 'image/png') {
    payload = await convertImageBlob(blob, 'image/png', 1)
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': payload })])
}
