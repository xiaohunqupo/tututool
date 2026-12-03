import type { ExportFormat } from '@/types'

export function formatBytes(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} K`
  return `${(size / (1024 * 1024)).toFixed(2)} M`
}

export function extForMime(mime: ExportFormat) {
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  return 'jpg'
}

export function renameWithExt(name: string, mime: ExportFormat) {
  const base = name.replace(/\.[^.]+$/, '') || 'image'
  return `${base}.${extForMime(mime)}`
}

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

export async function fileToBitmapMeta(file: File) {
  const url = URL.createObjectURL(file)
  const img = await loadImageElement(url)
  return {
    url,
    width: img.naturalWidth,
    height: img.naturalHeight,
    img,
  }
}

export async function canvasToBlob(
  source: HTMLCanvasElement | OffscreenCanvas,
  mime: ExportFormat,
  quality = 0.92,
): Promise<Blob> {
  if (source instanceof HTMLCanvasElement) {
    return new Promise((resolve, reject) => {
      source.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('导出失败'))),
        mime,
        quality,
      )
    })
  }
  const blob = await (source as OffscreenCanvas).convertToBlob({ type: mime, quality })
  return blob
}

export async function convertImageBlob(
  input: Blob | File | HTMLImageElement | HTMLCanvasElement,
  mime: ExportFormat,
  quality = 0.92,
): Promise<Blob> {
  let width: number
  let height: number
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')

  if (input instanceof HTMLCanvasElement) {
    width = input.width
    height = input.height
    canvas.width = width
    canvas.height = height
    ctx.drawImage(input, 0, 0)
  } else if (input instanceof HTMLImageElement) {
    width = input.naturalWidth
    height = input.naturalHeight
    canvas.width = width
    canvas.height = height
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.drawImage(input, 0, 0)
  } else {
    const img = await loadImageElement(input)
    width = img.naturalWidth
    height = img.naturalHeight
    canvas.width = width
    canvas.height = height
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.drawImage(img, 0, 0)
  }

  return canvasToBlob(canvas, mime, quality)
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
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
}
