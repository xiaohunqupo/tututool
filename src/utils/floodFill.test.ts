import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  createImageDataBuffer,
  cropFloodFillResult,
  floodFill,
  floodSelectRegion,
  toleranceToMaxDistance,
} from './floodFill.ts'

function solidImage(w: number, h: number, rgba: [number, number, number, number]) {
  const data = {
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h * 4),
  } as ImageData
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    data.data[o] = rgba[0]
    data.data[o + 1] = rgba[1]
    data.data[o + 2] = rgba[2]
    data.data[o + 3] = rgba[3]
  }
  return data
}

function setPixel(
  img: ImageData,
  x: number,
  y: number,
  rgba: [number, number, number, number],
) {
  const i = (y * img.width + x) * 4
  img.data[i] = rgba[0]
  img.data[i + 1] = rgba[1]
  img.data[i + 2] = rgba[2]
  img.data[i + 3] = rgba[3]
}

describe('toleranceToMaxDistance', () => {
  it('maps UI 0–100 into RGB distance', () => {
    assert.equal(toleranceToMaxDistance(0), 0)
    assert.equal(toleranceToMaxDistance(100), 220)
    assert.ok(Math.abs(toleranceToMaxDistance(24) - 52.8) < 1e-9)
    assert.equal(toleranceToMaxDistance(-5), 0)
    assert.equal(toleranceToMaxDistance(140), 220)
  })
})

describe('floodFill', () => {
  it('fills a solid region', () => {
    const src = solidImage(8, 8, [255, 255, 255, 255])
    const result = floodFill(src, 2, 2, [255, 0, 0, 255], 10)
    assert.ok(result)
    assert.equal(result!.painted, 64)
    assert.equal(result!.imageData.data[0], 255)
    assert.equal(result!.imageData.data[1], 0)
  })

  it('stops at a hard color boundary', () => {
    const src = solidImage(6, 2, [0, 0, 0, 255])
    for (let x = 3; x < 6; x++) {
      for (let y = 0; y < 2; y++) {
        setPixel(src, x, y, [255, 255, 255, 255])
      }
    }
    const result = floodFill(src, 0, 0, [0, 128, 0, 255], 8)
    assert.ok(result)
    assert.equal(result!.painted, 6)
    assert.deepEqual(result!.bounds, { left: 0, top: 0, width: 3, height: 2 })
  })

  it('returns null for out-of-bounds start', () => {
    const src = solidImage(4, 4, [10, 10, 10, 255])
    assert.equal(floodFill(src, -1, 0, [1, 2, 3, 255], 10), null)
    assert.equal(floodFill(src, 0, 99, [1, 2, 3, 255], 10), null)
  })

  it('returns null when painted area is tiny', () => {
    const src = solidImage(4, 4, [0, 0, 0, 255])
    setPixel(src, 1, 1, [200, 200, 200, 255])
    const result = floodFill(src, 1, 1, [255, 0, 0, 255], 2)
    assert.equal(result, null)
  })

  it('skips when start is already the fill color (any tolerance)', () => {
    const src = solidImage(6, 6, [255, 0, 0, 255])
    assert.equal(floodFill(src, 2, 2, [255, 0, 0, 255], 2), null)
    assert.equal(floodFill(src, 2, 2, [255, 0, 0, 255], 80), null)
  })

  it('wider tolerance crosses near colors', () => {
    const src = solidImage(5, 5, [100, 100, 100, 255])
    setPixel(src, 2, 2, [110, 100, 100, 255])
    const tight = floodFill(src, 0, 0, [0, 255, 0, 255], 5)
    assert.ok(tight)
    assert.ok(tight!.painted < 25)

    const loose = floodFill(src, 0, 0, [0, 255, 0, 255], 40)
    assert.ok(loose)
    assert.equal(loose!.painted, 25)
  })

  it('does not leak through a one-pixel wall', () => {
    const src = solidImage(7, 3, [255, 255, 255, 255])
    for (let y = 0; y < 3; y++) setPixel(src, 3, y, [0, 0, 0, 255])
    const result = floodFill(src, 0, 1, [0, 0, 255, 255], 5)
    assert.ok(result)
    assert.equal(result!.painted, 9)
    assert.equal(result!.bounds.width, 3)
  })
})

describe('floodSelectRegion', () => {
  it('selects a solid region without painting', () => {
    const src = solidImage(8, 8, [255, 255, 255, 255])
    const region = floodSelectRegion(src, 2, 2, 10)
    assert.ok(region)
    assert.equal(region!.selected, 64)
    assert.equal(region!.mask[0], 1)
    assert.equal(src.data[0], 255)
    assert.equal(src.data[1], 255)
  })

  it('stops at a hard color boundary', () => {
    const src = solidImage(6, 2, [0, 0, 0, 255])
    for (let x = 3; x < 6; x++) {
      for (let y = 0; y < 2; y++) {
        setPixel(src, x, y, [255, 255, 255, 255])
      }
    }
    const region = floodSelectRegion(src, 0, 0, 8)
    assert.ok(region)
    assert.equal(region!.selected, 6)
    assert.deepEqual(region!.bounds, { left: 0, top: 0, width: 3, height: 2 })
    assert.equal(region!.mask[0], 1)
    assert.equal(region!.mask[3], 0)
  })

  it('still selects when the region matches a paint color (no fill skip)', () => {
    const src = solidImage(6, 6, [255, 0, 0, 255])
    const region = floodSelectRegion(src, 2, 2, 2)
    assert.ok(region)
    assert.equal(region!.selected, 36)
  })
})

describe('cropFloodFillResult', () => {
  it('crops to painted bounds', () => {
    const src = solidImage(10, 10, [0, 0, 0, 0])
    for (let y = 2; y < 5; y++) {
      for (let x = 3; x < 7; x++) setPixel(src, x, y, [20, 20, 20, 255])
    }
    const filled = floodFill(src, 4, 3, [9, 8, 7, 255], 5)
    assert.ok(filled)
    const cropped = cropFloodFillResult(filled!)
    assert.equal(cropped.left, 3)
    assert.equal(cropped.top, 2)
    assert.equal(cropped.imageData.width, 4)
    assert.equal(cropped.imageData.height, 3)
    assert.equal(cropped.imageData.data[0], 9)
    assert.equal(cropped.imageData.data[1], 8)
    assert.equal(cropped.imageData.data[2], 7)
  })
})

describe('createImageDataBuffer', () => {
  it('returns a buffer large enough for putImageData copies', () => {
    const img = createImageDataBuffer(3, 2)
    assert.equal(img.width, 3)
    assert.equal(img.height, 2)
    assert.equal(img.data.length, 3 * 2 * 4)
  })
})
