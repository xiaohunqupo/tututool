import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getStroke } from 'perfect-freehand'
import { freehandStrokeOptions } from './freehandOptions.ts'
import { parseCssRgb, stampProfile } from './stampTips.ts'
import {
  airbrushDensity,
  brushEngine,
  brushParamsFromEditor,
  clamp01,
  colorWithOpacity,
  pct,
} from './types.ts'
import type { BrushLayout } from '../../types/index.ts'

describe('brush param helpers', () => {
  it('clamp01 / pct', () => {
    assert.equal(clamp01(-1), 0)
    assert.equal(clamp01(2), 1)
    assert.equal(pct(50), 0.5)
    assert.equal(pct(150), 1)
  })

  it('colorWithOpacity parses hex without DOM', () => {
    assert.equal(colorWithOpacity('#e34d59', 50), 'rgba(227,77,89,0.5)')
    assert.equal(colorWithOpacity('#abc', 100), 'rgba(170,187,204,1)')
    assert.equal(colorWithOpacity('rgb(10, 20, 30)', 25), 'rgba(10,20,30,0.25)')
  })

  it('airbrushDensity formula', () => {
    assert.equal(airbrushDensity(0), 6)
    assert.equal(airbrushDensity(100), 42)
  })

  it('brushParamsFromEditor copies store fields', () => {
    const params = brushParamsFromEditor({
      brushColor: '#112233',
      brushWidth: 12,
      brushOpacity: 40,
      brushHardness: 10,
      brushDensity: 30,
    })
    assert.equal(params.color, '#112233')
    assert.equal(params.width, 12)
    assert.equal(params.opacity, 40)
    assert.equal(params.hardness, 10)
    assert.equal(params.density, 30)
  })
})

describe('brushEngine map', () => {
  const expected: Record<
    BrushLayout,
    'pencil' | 'airbrush' | 'perfect-freehand' | 'stamp'
  > = {
    free: 'pencil',
    brushPen: 'perfect-freehand',
    brushPencil: 'perfect-freehand',
    brushMarker: 'perfect-freehand',
    brushAir: 'airbrush',
    brushInk: 'stamp',
    brushOil: 'stamp',
    brushWater: 'stamp',
  }

  for (const [kind, engine] of Object.entries(expected) as Array<
    [BrushLayout, 'pencil' | 'airbrush' | 'perfect-freehand' | 'stamp']
  >) {
    it(`${kind} → ${engine}`, () => {
      assert.equal(brushEngine(kind), engine)
    })
  }
})

describe('perfect-freehand stroke', () => {
  it('builds a closed outline from a short stroke', () => {
    const outline = getStroke(
      [
        [10, 10, 0.5],
        [20, 12, 0.7],
        [40, 18, 0.4],
        [60, 22, 0.6],
      ],
      { size: 8, thinning: 0.5, smoothing: 0.5, streamline: 0.5, last: true },
    )
    assert.ok(outline.length >= 8)
    assert.ok(Number.isFinite(outline[0][0]))
    assert.ok(Number.isFinite(outline[0][1]))
  })

  it('keeps pencil thinner / less tapered than pen', () => {
    const pen = freehandStrokeOptions('pen', 10, 70)
    const pencil = freehandStrokeOptions('pencil', 10, 70)
    assert.ok((pencil.size as number) < (pen.size as number) * 0.7)
    assert.ok((pencil.thinning as number) < (pen.thinning as number) * 0.35)
    assert.ok((pencil.smoothing as number) < (pen.smoothing as number))
    assert.ok((pencil.streamline as number) < (pen.streamline as number))
  })

  it('keeps marker wider / flatter than pen', () => {
    const pen = freehandStrokeOptions('pen', 10, 70)
    const marker = freehandStrokeOptions('marker', 10, 70)
    assert.ok((marker.size as number) > (pen.size as number))
    assert.ok((marker.thinning as number) < (pen.thinning as number) * 0.3)
    assert.equal(marker.start?.taper, 0)
    assert.equal(marker.end?.taper, 0)
  })
})

describe('stamp profiles', () => {
  it('water is softer / more scattered than ink', () => {
    const ink = stampProfile('ink', 70)
    const water = stampProfile('water', 70)
    const oil = stampProfile('oil', 70)
    assert.ok(water.softness > ink.softness)
    assert.ok(water.scatter > ink.scatter)
    assert.ok(water.flow < ink.flow)
    assert.ok(oil.spacing > ink.spacing)
    assert.ok(oil.aspect < 1)
  })

  it('ink hardness tightens tip softness and scatter', () => {
    const soft = stampProfile('ink', 10)
    const hard = stampProfile('ink', 90)
    assert.ok(soft.softness > hard.softness)
    assert.ok(soft.scatter > hard.scatter)
    assert.ok(hard.aspect > soft.aspect)
  })
})

describe('parseCssRgb', () => {
  it('parses hex and rgb without DOM', () => {
    assert.deepEqual(parseCssRgb('#e34d59'), [227, 77, 89])
    assert.deepEqual(parseCssRgb('#abc'), [170, 187, 204])
    assert.deepEqual(parseCssRgb('rgb(10, 20, 30)'), [10, 20, 30])
  })
})
