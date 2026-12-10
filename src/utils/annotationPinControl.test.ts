import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  SELECTION_PIN_OFFSET_X_SCREEN,
  createAnnotationPinControl,
  pinControlLayoutForZoom,
} from './annotationPinControl.ts'

describe('pinControlLayoutForZoom', () => {
  it('keeps screen spacing and handle size under zoom', () => {
    const style1 = { cornerSize: 13, touchCornerSize: 24, mtrOffsetY: -40 }
    const at1 = pinControlLayoutForZoom(1, style1)
    assert.equal(at1.offsetX, SELECTION_PIN_OFFSET_X_SCREEN)
    assert.equal(at1.offsetY, -40)
    assert.equal(at1.size, 13)

    const style2 = { cornerSize: 6.5, touchCornerSize: 12, mtrOffsetY: -20 }
    const at2 = pinControlLayoutForZoom(2, style2)
    assert.equal(at2.offsetX, SELECTION_PIN_OFFSET_X_SCREEN / 2)
    assert.equal(at2.offsetY, -20)
    assert.equal(at2.size, 6.5)
  })

  it('does not floor doc-space size (would undo 1/zoom at high zoom)', () => {
    const style = { cornerSize: 13 / 4, touchCornerSize: 24 / 4, mtrOffsetY: -10 }
    const at4 = pinControlLayoutForZoom(4, style)
    assert.equal(at4.offsetX, SELECTION_PIN_OFFSET_X_SCREEN / 4)
    assert.ok(at4.size < 8)
    assert.equal(at4.size, 13 / 4)
  })
})

describe('createAnnotationPinControl', () => {
  it('is click-only with pointer cursor beside mtr', () => {
    let pinned = 0
    const control = createAnnotationPinControl(
      { onPin: () => {
        pinned += 1
      } },
      { offsetX: 11, offsetY: -20, size: 6.5, touchSize: 12 },
    )
    assert.equal(control.actionName, 'pin')
    assert.equal(control.cursorStyle, 'pointer')
    assert.equal(control.cursorStyleHandler?.(null as never, null as never, null as never), 'pointer')
    assert.equal(control.offsetX, 11)
    assert.equal(control.offsetY, -20)
    assert.equal(control.sizeX, 6.5)
    assert.equal(control.withConnection, true)
    assert.equal(control.actionHandler?.(null as never, null as never, 0, 0), false)

    const target = { id: 'anno' }
    control.mouseUpHandler?.(null as never, { target } as never, 0, 0)
    assert.equal(pinned, 1)
  })
})
