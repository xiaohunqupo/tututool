import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AnnotateLayout } from '../types/index.ts'
import {
  BRUSH_GROUP_LAYOUTS,
  brushDetailControls,
  isBrushLayout,
  isFillLayout,
} from './brushLayouts.ts'

describe('brushLayouts', () => {
  it('recognizes every brush-group drag layout', () => {
    for (const key of BRUSH_GROUP_LAYOUTS) {
      if (key === 'fill') {
        assert.equal(isBrushLayout(key), false)
        assert.equal(isFillLayout(key), true)
      } else {
        assert.equal(isBrushLayout(key), true)
        assert.equal(isFillLayout(key), false)
      }
    }
  })

  it('rejects non-brush layouts', () => {
    const others: AnnotateLayout[] = [
      'select',
      'selectRect',
      'text',
      'rect',
      'line',
      'sticker',
    ]
    for (const key of others) {
      assert.equal(isBrushLayout(key), false)
      assert.equal(isFillLayout(key), false)
    }
  })
})

describe('brushDetailControls', () => {
  it('hides detail for select / shapes', () => {
    assert.equal(brushDetailControls(null).showDetail, false)
    assert.equal(brushDetailControls('select').showDetail, false)
    assert.equal(brushDetailControls('rect').showDetail, false)
  })

  it('画笔 / 书写笔: 线宽 + 颜色', () => {
    for (const key of ['free', 'brushPen'] as const) {
      const c = brushDetailControls(key)
      assert.equal(c.showDetail, true)
      assert.equal(c.width, true)
      assert.equal(c.color, true)
      assert.equal(c.hardness, false)
      assert.equal(c.opacity, false)
      assert.equal(c.density, false)
    }
  })

  it('铅笔 / 毛笔: +硬度', () => {
    assert.equal(brushDetailControls('brushPencil').hardness, true)
    assert.equal(brushDetailControls('brushInk').hardness, true)
  })

  it('记号笔 / 油画 / 水彩: +不透明度', () => {
    assert.equal(brushDetailControls('brushMarker').opacity, true)
    assert.equal(brushDetailControls('brushOil').opacity, true)
    assert.equal(brushDetailControls('brushWater').opacity, true)
  })

  it('喷枪: +密度', () => {
    assert.equal(brushDetailControls('brushAir').density, true)
  })

  it('填充: 颜色 + 容差，无线宽', () => {
    const c = brushDetailControls('fill')
    assert.deepEqual(
      {
        showDetail: c.showDetail,
        width: c.width,
        color: c.color,
        tolerance: c.tolerance,
      },
      {
        showDetail: true,
        width: false,
        color: true,
        tolerance: true,
      },
    )
  })

  it('covers every brush-group layout with showDetail', () => {
    for (const key of BRUSH_GROUP_LAYOUTS) {
      assert.equal(brushDetailControls(key).showDetail, true, key)
      assert.equal(brushDetailControls(key).color, true, key)
    }
  })
})
