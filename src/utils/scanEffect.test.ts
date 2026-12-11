import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { scanRaster } from './scanEffect.ts'

function fill(width: number, height: number, paint: (x: number, y: number) => number) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = paint(x, y)
      const offset = (y * width + x) * 4
      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }
  return { width, height, data }
}

describe('scanRaster', () => {
  it('keeps a blank page white and solid ink black', () => {
    const white = scanRaster(fill(12, 12, () => 255))
    const black = scanRaster(fill(12, 12, () => 0))
    assert.equal(white.data[0], 255)
    assert.equal(black.data[0], 0)
    assert.equal(white.data[3], 255)
  })

  it('separates a dark block from a light page', () => {
    const out = scanRaster(fill(24, 24, (x) => (x < 8 ? 20 : 240)))
    assert.equal(out.data[0], 0)
    const right = (0 * 24 + 20) * 4
    assert.equal(out.data[right], 255)
  })
})
