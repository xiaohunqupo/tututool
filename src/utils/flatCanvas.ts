import { loadImageElement } from '@/utils/imageCodecs'

export async function blobToFlatCanvas(blob: Blob, maxEdge = 3200) {
  const img = await loadImageElement(blob)
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight, 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function canvasToPngBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('导出失败'))), 'image/png')
  })
}

export function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.92) {
  return new Promise<Uint8Array>((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error('导出失败'))
        return
      }
      resolve(new Uint8Array(await blob.arrayBuffer()))
    }, 'image/jpeg', quality)
  })
}

export function fitBox(boxW: number, boxH: number, imgW: number, imgH: number) {
  const scale = Math.min(boxW / Math.max(1, imgW), boxH / Math.max(1, imgH))
  const w = imgW * scale
  const h = imgH * scale
  return {
    w,
    h,
    x: (boxW - w) / 2,
    y: (boxH - h) / 2,
  }
}
