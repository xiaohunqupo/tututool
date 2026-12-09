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

const { removeBackground, removeWatermark, removeAiWatermark } = await import('./imageMatting.ts')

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

  it('removeAiWatermark keeps most of the image when corners are quiet', () => {
    const src = makeImage(48, 48, () => [90, 120, 150, 255])
    const out = removeAiWatermark(src)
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
})
