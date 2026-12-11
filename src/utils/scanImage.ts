import { blobToFlatCanvas, canvasToPngBlob } from '@/utils/flatCanvas'
import { scanRaster } from '@/utils/scanEffect'

export async function scanImageBlob(blob: Blob) {
  const canvas = await blobToFlatCanvas(blob, 2000)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas 不可用')
  const raster = scanRaster({
    width: canvas.width,
    height: canvas.height,
    data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
  })
  const pixels = new Uint8ClampedArray(raster.data)
  ctx.putImageData(new ImageData(pixels, raster.width, raster.height), 0, 0)
  return canvasToPngBlob(canvas)
}
