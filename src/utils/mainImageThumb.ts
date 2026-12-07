import type { FabricImage } from 'fabric'

/** Capture a small JPEG data URL from the main image's original pixels. */
export function captureMainImageThumb(img: FabricImage | null | undefined, size = 160): string {
  if (!img) return ''
  try {
    const original = (img as FabricImage & { _originalElement?: CanvasImageSource })._originalElement
    const el = (original || img.getElement()) as CanvasImageSource | null
    if (!el) return ''

    let srcW = 0
    let srcH = 0
    if (el instanceof HTMLImageElement) {
      srcW = el.naturalWidth || el.width
      srcH = el.naturalHeight || el.height
    } else if (el instanceof HTMLCanvasElement || el instanceof ImageBitmap) {
      srcW = el.width
      srcH = el.height
    } else if (el instanceof HTMLVideoElement) {
      srcW = el.videoWidth || el.width
      srcH = el.videoHeight || el.height
    } else {
      const anyEl = el as { width?: number; height?: number }
      srcW = Number(anyEl.width) || 0
      srcH = Number(anyEl.height) || 0
    }
    if (!srcW || !srcH) return ''

    const scale = Math.min(1, size / Math.max(srcW, srcH))
    const w = Math.max(1, Math.round(srcW * scale))
    const h = Math.max(1, Math.round(srcH * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    ctx.drawImage(el, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch {
    return ''
  }
}
