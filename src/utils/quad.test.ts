import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { orderQuad, quadSize } from './quad.ts'

describe('orderQuad', () => {
  it('starts at the top-left and walks clockwise', () => {
    const ordered = orderQuad([
      { x: 100, y: 80 },
      { x: 10, y: 10 },
      { x: 20, y: 70 },
      { x: 110, y: 20 },
    ])
    assert.deepEqual(ordered[0], { x: 10, y: 10 })
    assert.deepEqual(ordered[1], { x: 110, y: 20 })
    assert.deepEqual(ordered[2], { x: 100, y: 80 })
    assert.deepEqual(ordered[3], { x: 20, y: 70 })
  })

  it('measures the edge lengths of an ordered quad', () => {
    const size = quadSize([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ])
    assert.deepEqual(size, { width: 100, height: 50 })
  })
})
