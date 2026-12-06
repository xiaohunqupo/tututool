import { quantize, applyPalette } from 'gifenc'
import {
  clampIcoSide,
  defaultIcoEncodeOptions,
  normalizeIcoSizes,
  type IcoColorDepth,
  type IcoEncodeOptions,
  type IcoSize,
} from '@/utils/icoOptions'

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('导出失败'))
        return
      }
      void blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject)
    }, 'image/png')
  })
}

/** Center-crop source to target aspect, then scale to exact size. */
function resizeToIcon(source: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
  const w = clampIcoSide(width)
  const h = clampIcoSide(height)
  const srcW = source.width
  const srcH = source.height
  const targetAspect = w / h
  const srcAspect = srcW / srcH

  let sx = 0
  let sy = 0
  let sw = srcW
  let sh = srcH
  if (srcAspect > targetAspect) {
    sw = Math.round(srcH * targetAspect)
    sx = Math.floor((srcW - sw) / 2)
  } else if (srcAspect < targetAspect) {
    sh = Math.round(srcW / targetAspect)
    sy = Math.floor((srcH - sh) / 2)
  }

  const off = document.createElement('canvas')
  off.width = w
  off.height = h
  const ctx = off.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.clearRect(0, 0, w, h)
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h)
  return off
}

function rowBytes(width: number, bpp: number): number {
  return Math.ceil((width * bpp) / 32) * 4
}

function writeBmpInfoHeader(view: DataView, offset: number, width: number, height: number, bpp: number, imageSize: number, colorsUsed: number) {
  view.setUint32(offset + 0, 40, true)
  view.setInt32(offset + 4, width, true)
  // Height is XOR + AND mask stacked.
  view.setInt32(offset + 8, height * 2, true)
  view.setUint16(offset + 12, 1, true)
  view.setUint16(offset + 14, bpp, true)
  view.setUint32(offset + 16, 0, true) // BI_RGB
  view.setUint32(offset + 20, imageSize, true)
  view.setInt32(offset + 24, 0, true)
  view.setInt32(offset + 28, 0, true)
  view.setUint32(offset + 32, colorsUsed, true)
  view.setUint32(offset + 36, 0, true)
}

function buildAndMask(width: number, height: number, isTransparent: (x: number, y: number) => boolean): Uint8Array {
  const stride = rowBytes(width, 1)
  const mask = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const destY = height - 1 - y
    for (let x = 0; x < width; x++) {
      if (!isTransparent(x, y)) continue
      const byteIndex = destY * stride + (x >> 3)
      mask[byteIndex]! |= 0x80 >> (x & 7)
    }
  }
  return mask
}

function encodeIcoBmp32(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const xorStride = width * 4
  const xorSize = xorStride * height
  const andMask = buildAndMask(width, height, (x, y) => rgba[(y * width + x) * 4 + 3]! < 128)
  const total = 40 + xorSize + andMask.byteLength
  const buffer = new ArrayBuffer(total)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  writeBmpInfoHeader(view, 0, width, height, 32, xorSize + andMask.byteLength, 0)

  let offset = 40
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      const i = row + x * 4
      bytes[offset++] = rgba[i + 2]!
      bytes[offset++] = rgba[i + 1]!
      bytes[offset++] = rgba[i]!
      bytes[offset++] = rgba[i + 3]!
    }
  }
  bytes.set(andMask, offset)
  return bytes
}

function encodeIcoBmp24(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const xorStride = rowBytes(width, 24)
  const xorSize = xorStride * height
  const andMask = buildAndMask(width, height, (x, y) => rgba[(y * width + x) * 4 + 3]! < 128)
  const total = 40 + xorSize + andMask.byteLength
  const buffer = new ArrayBuffer(total)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  writeBmpInfoHeader(view, 0, width, height, 24, xorSize + andMask.byteLength, 0)

  let offset = 40
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      const i = row + x * 4
      const a = rgba[i + 3]!
      if (a < 128) {
        // Opaque white under fully transparent pixels (AND marks them).
        bytes[offset++] = 0xff
        bytes[offset++] = 0xff
        bytes[offset++] = 0xff
      } else {
        bytes[offset++] = rgba[i + 2]!
        bytes[offset++] = rgba[i + 1]!
        bytes[offset++] = rgba[i]!
      }
    }
    offset += xorStride - width * 3
  }
  bytes.set(andMask, offset)
  return bytes
}

function paletteColorCount(depth: 1 | 4 | 8): number {
  return 1 << depth
}

function encodeIcoBmpIndexed(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  depth: 1 | 4 | 8,
): Uint8Array {
  const maxColors = paletteColorCount(depth)
  // Composite translucent pixels onto white before quantize so palette stays opaque.
  const solid = new Uint8ClampedArray(rgba.length)
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3]! / 255
    solid[i] = Math.round(rgba[i]! * a + 255 * (1 - a))
    solid[i + 1] = Math.round(rgba[i + 1]! * a + 255 * (1 - a))
    solid[i + 2] = Math.round(rgba[i + 2]! * a + 255 * (1 - a))
    solid[i + 3] = 255
  }

  const palette = quantize(solid, maxColors)
  const index = applyPalette(solid, palette)

  const colorsUsed = palette.length
  const xorStride = rowBytes(width, depth)
  const xorSize = xorStride * height
  const andMask = buildAndMask(width, height, (x, y) => rgba[(y * width + x) * 4 + 3]! < 128)
  const paletteBytes = colorsUsed * 4
  const total = 40 + paletteBytes + xorSize + andMask.byteLength
  const buffer = new ArrayBuffer(total)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  writeBmpInfoHeader(view, 0, width, height, depth, xorSize + andMask.byteLength, colorsUsed)

  let offset = 40
  for (let c = 0; c < colorsUsed; c++) {
    const color = palette[c]!
    bytes[offset++] = color[2]! // B
    bytes[offset++] = color[1]! // G
    bytes[offset++] = color[0]! // R
    bytes[offset++] = 0
  }

  const xorStart = offset
  for (let y = height - 1; y >= 0; y--) {
    const rowStart = xorStart + (height - 1 - y) * xorStride
    if (depth === 8) {
      for (let x = 0; x < width; x++) {
        bytes[rowStart + x] = index[y * width + x]!
      }
    } else if (depth === 4) {
      for (let x = 0; x < width; x += 2) {
        const hi = index[y * width + x]! & 0x0f
        const lo = x + 1 < width ? index[y * width + x + 1]! & 0x0f : 0
        bytes[rowStart + (x >> 1)] = (hi << 4) | lo
      }
    } else {
      for (let x = 0; x < width; x++) {
        const bit = index[y * width + x]! & 0x01
        if (bit) bytes[rowStart + (x >> 3)]! |= 0x80 >> (x & 7)
      }
    }
  }
  bytes.set(andMask, xorStart + xorSize)
  return bytes
}

async function encodeOneImage(
  source: HTMLCanvasElement,
  size: IcoSize,
  colorDepth: IcoColorDepth,
): Promise<{ width: number; height: number; bitCount: number; data: Uint8Array }> {
  const canvas = resizeToIcon(source, size.width, size.height)
  const width = canvas.width
  const height = canvas.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')

  if (colorDepth === 32) {
    // PNG-in-ICO preserves alpha and is the modern default.
    const data = await canvasToPngBytes(canvas)
    return { width, height, bitCount: 32, data }
  }

  const { data: rgba } = ctx.getImageData(0, 0, width, height)
  if (colorDepth === 24) {
    return { width, height, bitCount: 24, data: encodeIcoBmp24(rgba, width, height) }
  }
  return {
    width,
    height,
    bitCount: colorDepth,
    data: encodeIcoBmpIndexed(rgba, width, height, colorDepth),
  }
}

function packIco(
  images: Array<{ width: number; height: number; bitCount: number; data: Uint8Array }>,
): Blob {
  const count = images.length
  const headerSize = 6 + 16 * count
  let dataSize = 0
  for (const img of images) dataSize += img.data.byteLength

  const buffer = new ArrayBuffer(headerSize + dataSize)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)

  view.setUint16(0, 0, true)
  view.setUint16(2, 1, true)
  view.setUint16(4, count, true)

  let dataOffset = headerSize
  for (let i = 0; i < count; i++) {
    const img = images[i]!
    const entry = 6 + i * 16
    view.setUint8(entry + 0, img.width >= 256 ? 0 : img.width)
    view.setUint8(entry + 1, img.height >= 256 ? 0 : img.height)
    view.setUint8(entry + 2, img.bitCount >= 8 ? 0 : 1 << img.bitCount)
    view.setUint8(entry + 3, 0)
    view.setUint16(entry + 4, 1, true)
    view.setUint16(entry + 6, img.bitCount, true)
    view.setUint32(entry + 8, img.data.byteLength, true)
    view.setUint32(entry + 12, dataOffset, true)
    bytes.set(img.data, dataOffset)
    dataOffset += img.data.byteLength
  }

  return new Blob([buffer], { type: 'image/x-icon' })
}

/** Encode a canvas into a multi-resolution ICO. */
export async function encodeIco(
  source: HTMLCanvasElement,
  options?: Partial<IcoEncodeOptions>,
): Promise<Blob> {
  const base = defaultIcoEncodeOptions()
  const rawDepth = Number(options?.colorDepth ?? base.colorDepth)
  const colorDepth = (
    rawDepth === 1 || rawDepth === 4 || rawDepth === 8 || rawDepth === 24 || rawDepth === 32
      ? rawDepth
      : 32
  ) as IcoColorDepth
  const sizes = normalizeIcoSizes(options?.sizes?.length ? options.sizes : base.sizes)
  if (!sizes.length) {
    throw new Error('请至少选择一个输出尺寸')
  }

  const images = []
  for (const size of sizes) {
    images.push(await encodeOneImage(source, size, colorDepth))
  }
  return packIco(images)
}
