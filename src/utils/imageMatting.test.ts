import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

class ImageDataPolyfill {
  data: Uint8ClampedArray
  width: number
  height: number
  colorSpace = 'srgb'
  constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight?: number, height?: number) {
    if (typeof dataOrWidth === 'number') {
      this.width = dataOrWidth
      this.height = widthOrHeight ?? 0
      this.data = new Uint8ClampedArray(this.width * this.height * 4)
      return
    }
    this.data = dataOrWidth
    this.width = widthOrHeight ?? 0
    this.height = height ?? this.data.length / 4 / Math.max(1, this.width)
  }
}

;(globalThis as unknown as { ImageData: typeof ImageDataPolyfill }).ImageData = ImageDataPolyfill

const { removeBackground, removeWatermark, removeDigitalWatermark } =
  await import('./imageMatting.ts')

function makeImage(w: number, h: number, fill: (x: number, y: number) => [number, number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const [r, g, b, a] = fill(x, y)
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = a
    }
  }
  return new ImageData(data, w, h)
}

describe('imageMatting', () => {
  it('removeBackground clears solid edge background and keeps center subject', () => {
    const src = makeImage(40, 40, (x, y) => {
      const inSubject = x >= 12 && x < 28 && y >= 12 && y < 28
      return inSubject ? [20, 180, 40, 255] : [240, 240, 240, 255]
    })
    const out = removeBackground(src, 36)
    const centerA = out.data[(20 * 40 + 20) * 4 + 3]!
    const cornerA = out.data[3]!
    assert.ok(centerA > 200, 'subject alpha kept')
    assert.equal(cornerA, 0, 'corner background cleared')
  })

  it('removeWatermark mutates pale overlay pixels toward neighbors', () => {
    const src = makeImage(32, 32, (_x, y) => {
      if (y >= 14 && y <= 17) return [220, 220, 220, 255]
      return [110, 110, 110, 255]
    })
    const out = removeWatermark(src)
    const band = out.data[(15 * 32 + 16) * 4]!
    assert.ok(band < 200, `watermark lightened down, got ${band}`)
  })

  it('removeWatermark keeps most of a quiet image (no false corner wipe)', () => {
    const src = makeImage(48, 48, () => [90, 120, 150, 255])
    const out = removeWatermark(src)
    let same = 0
    for (let i = 0; i < src.data.length; i += 4) {
      if (
        src.data[i] === out.data[i] &&
        src.data[i + 1] === out.data[i + 1] &&
        src.data[i + 2] === out.data[i + 2]
      ) {
        same++
      }
    }
    assert.ok(same / (48 * 48) > 0.9, 'quiet image mostly unchanged')
  })

  it('removeWatermark clears soft gray label on white edge margin', () => {
    // White canvas + black card inset; soft gray “百度AI” style marks in BR gutter.
    const src = makeImage(80, 80, (x, y) => {
      if (x >= 8 && x < 58 && y >= 8 && y < 58) return [12, 12, 12, 255]
      if (x >= 62 && y >= 68 && x <= 76 && y <= 76) {
        const onStroke = (x + y) % 3 !== 0
        return onStroke ? [210, 210, 210, 255] : [255, 255, 255, 255]
      }
      return [255, 255, 255, 255]
    })
    const out = removeWatermark(src)
    const mark = (72 * 80 + 70) * 4
    const card = (30 * 80 + 30) * 4
    assert.ok(out.data[mark]! > 245, `margin mark should be whitened, got ${out.data[mark]}`)
    assert.ok(out.data[card]! < 30, 'black card must stay')
  })

  it('removeDigitalWatermark breaks LSB checker and stays near original luma', () => {
    const src = makeImage(24, 24, (x, y) => {
      const bit = (x + y) & 1
      return [100 + bit, 140 + bit, 180 + bit, 255]
    })
    const out = removeDigitalWatermark(src)
    let match = 0
    let total = 0
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 24; x++) {
        const i = (y * 24 + x) * 4
        const expected = (x + y) & 1
        if ((out.data[i]! & 1) === expected) match++
        total++
      }
    }
    // Cover jam should destroy the original checker correlation (~50% match).
    assert.ok(match / total < 0.7, `LSB checker still correlated: ${match}/${total}`)
    const center = (12 * 24 + 12) * 4
    assert.ok(Math.abs(out.data[center]! - 100) <= 8, 'luma roughly preserved')
  })

  it('removeDigitalWatermark jam is deterministic for the same input', () => {
    const src = makeImage(16, 16, (x, y) => [80 + (x % 5), 90 + (y % 7), 100, 255])
    const a = removeDigitalWatermark(src)
    const b = removeDigitalWatermark(src)
    assert.deepEqual(a.data, b.data)
  })
})
