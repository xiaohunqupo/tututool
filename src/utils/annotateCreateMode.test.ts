import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AnnotateLayout } from '../types/index.ts'
import {
  isContinuousAnnotateCreate,
  isCutoutAnnotateLayout,
} from './annotateCreateMode.ts'

describe('isCutoutAnnotateLayout', () => {
  it('recognizes rect / free / wand cut tools', () => {
    assert.equal(isCutoutAnnotateLayout('selectRect'), true)
    assert.equal(isCutoutAnnotateLayout('selectFree'), true)
    assert.equal(isCutoutAnnotateLayout('selectWand'), true)
    assert.equal(isCutoutAnnotateLayout('select'), false)
    assert.equal(isCutoutAnnotateLayout('sticker'), false)
  })
})

describe('isContinuousAnnotateCreate', () => {
  it('excludes select and cut tools', () => {
    assert.equal(isContinuousAnnotateCreate('select'), false)
    assert.equal(isContinuousAnnotateCreate('selectRect'), false)
    assert.equal(isContinuousAnnotateCreate('selectFree'), false)
    assert.equal(isContinuousAnnotateCreate('selectWand'), false)
  })

  it('keeps brush / shape / stamp / fill in continuous mode', () => {
    const createLayouts: AnnotateLayout[] = [
      'free',
      'brushPen',
      'brushInk',
      'brushAir',
      'brushMarker',
      'brushOil',
      'brushPencil',
      'brushWater',
      'fill',
      'text',
      'rect',
      'circle',
      'triangle',
      'line',
      'arrow',
      'star',
      'heart',
      'location',
      'polygon',
      'sticker',
    ]
    for (const layout of createLayouts) {
      assert.equal(isContinuousAnnotateCreate(layout), true, layout)
    }
  })
})
