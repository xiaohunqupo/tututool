import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  documentCornersInObjectLocal,
  patchAnnotationFillClipToDocument,
  sceneRectFullyInsideDocument,
} from './annotationDocFillClip.ts'

function assertPoint(
  actual: { x: number; y: number },
  expected: { x: number; y: number },
  eps = 1e-9,
) {
  assert.ok(Math.abs(actual.x - expected.x) < eps, `x: ${actual.x} !== ${expected.x}`)
  assert.ok(Math.abs(actual.y - expected.y) < eps, `y: ${actual.y} !== ${expected.y}`)
}

describe('annotationDocFillClip', () => {
  it('maps document corners into identity object space', () => {
    const corners = documentCornersInObjectLocal([1, 0, 0, 1, 0, 0], {
      width: 200,
      height: 100,
    })
    assertPoint(corners[0], { x: 0, y: 0 })
    assertPoint(corners[1], { x: 200, y: 0 })
    assertPoint(corners[2], { x: 200, y: 100 })
    assertPoint(corners[3], { x: 0, y: 100 })
  })

  it('accounts for object translation when mapping document corners', () => {
    // Object centered at (100, 50): local (0,0) is scene (100, 50).
    const corners = documentCornersInObjectLocal([1, 0, 0, 1, 100, 50], {
      width: 200,
      height: 100,
    })
    assertPoint(corners[0], { x: -100, y: -50 })
    assertPoint(corners[2], { x: 100, y: 50 })
  })

  it('accounts for object scale when mapping document corners', () => {
    // scaleX=2, scaleY=2 about origin.
    const corners = documentCornersInObjectLocal([2, 0, 0, 2, 0, 0], {
      width: 200,
      height: 100,
    })
    assertPoint(corners[1], { x: 100, y: 0 })
    assertPoint(corners[2], { x: 100, y: 50 })
  })

  it('accounts for 90° rotation when mapping document corners', () => {
    // Fabric 90° CCW matrix [cos, sin, -sin, cos] = [0, 1, -1, 0].
    const corners = documentCornersInObjectLocal([0, 1, -1, 0, 0, 0], {
      width: 100,
      height: 50,
    })
    assertPoint(corners[0], { x: 0, y: 0 })
    // Inverse maps scene (100,0) → local (0, -100).
    assertPoint(corners[1], { x: 0, y: -100 })
  })

  it('detects scene rects fully inside the document', () => {
    const doc = { width: 100, height: 80 }
    assert.equal(
      sceneRectFullyInsideDocument({ left: 0, top: 0, width: 100, height: 80 }, doc),
      true,
    )
    assert.equal(
      sceneRectFullyInsideDocument({ left: 1, top: 1, width: 10, height: 10 }, doc),
      true,
    )
    assert.equal(
      sceneRectFullyInsideDocument({ left: -1, top: 0, width: 50, height: 40 }, doc),
      false,
    )
    assert.equal(
      sceneRectFullyInsideDocument({ left: 10, top: 10, width: 100, height: 20 }, doc),
      false,
    )
    assert.equal(
      sceneRectFullyInsideDocument({ left: 0, top: -0.5, width: 20, height: 20 }, doc),
      false,
    )
  })

  it('treats tiny overhang beyond eps as outside', () => {
    const doc = { width: 100, height: 80 }
    assert.equal(
      sceneRectFullyInsideDocument({ left: -1e-3, top: 0, width: 10, height: 10 }, doc),
      false,
    )
  })
})

describe('patchAnnotationFillClipToDocument', () => {
  it('does not clip the main image even if it was tagged after the patch', () => {
    let clipped = 0
    let painted = 0
    const ctx = {
      save() {},
      restore() {},
      clip() {
        clipped += 1
      },
    } as unknown as CanvasRenderingContext2D
    const obj = {
      ttMain: false,
      _render() {
        painted += 1
      },
      set() {},
      getBoundingRect() {
        return { left: 200, top: 200, width: 80, height: 60 }
      },
      calcTransformMatrix() {
        return [1, 0, 0, 1, 240, 230]
      },
    }
    patchAnnotationFillClipToDocument(obj as never, () => ({ width: 100, height: 80 }))
    obj.ttMain = true
    obj._render(ctx)
    assert.equal(painted, 1)
    assert.equal(clipped, 0)
  })
})
