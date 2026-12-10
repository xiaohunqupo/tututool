import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cutoutBounds } from './selectionCutout.ts'

describe('selectionCutout', () => {
  it('rejects tiny rect selections', () => {
    assert.equal(cutoutBounds({ kind: 'rect', left: 0, top: 0, width: 2, height: 10 }), null)
  })

  it('returns integer rect bounds from corners', () => {
    // left=1.2..11.4 → floor 1, ceil 12 → width 11
    // top=3.8..12.9 → floor 3, ceil 13 → height 10
    assert.deepEqual(cutoutBounds({ kind: 'rect', left: 1.2, top: 3.8, width: 10.2, height: 9.1 }), {
      left: 1,
      top: 3,
      width: 11,
      height: 10,
    })
  })

  it('rejects free-form with fewer than 3 points', () => {
    assert.equal(
      cutoutBounds({
        kind: 'free',
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ],
      }),
      null,
    )
  })

  it('builds AABB for free-form paths', () => {
    assert.deepEqual(
      cutoutBounds({
        kind: 'free',
        points: [
          { x: 10, y: 5 },
          { x: 20, y: 5 },
          { x: 15, y: 20 },
        ],
      }),
      { left: 10, top: 5, width: 10, height: 15 },
    )
  })
})
