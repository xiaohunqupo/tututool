import { PencilBrush, type BaseBrush, type Canvas } from 'fabric'
import type { BrushLayout } from '../../types'
import { AirbrushBrush } from './AirbrushBrush'
import { PerfectFreehandBrush } from './PerfectFreehandBrush'
import { StampBrush } from './StampBrush'
import {
  brushParamsFromEditor,
  type AnnotateBrushParams,
} from './types'

export type { AnnotateBrushParams } from './types'
export { brushParamsFromEditor }

function applyCommon(brush: BaseBrush, params: AnnotateBrushParams) {
  brush.color = params.color
  brush.width = Math.max(1, params.width)
}

/**
 * Build / refresh the Fabric free-drawing brush for an annotate brush layout.
 */
export function createAnnotateBrush(
  canvas: Canvas,
  kind: BrushLayout,
  params: AnnotateBrushParams,
): BaseBrush {
  if (kind === 'free') {
    const brush = new PencilBrush(canvas)
    applyCommon(brush, params)
    brush.strokeLineCap = 'round'
    brush.strokeLineJoin = 'round'
    return brush
  }

  if (kind === 'brushPen') {
    return new PerfectFreehandBrush(canvas, 'pen', params)
  }

  if (kind === 'brushPencil') {
    return new PerfectFreehandBrush(canvas, 'pencil', params)
  }

  if (kind === 'brushMarker') {
    return new PerfectFreehandBrush(canvas, 'marker', params)
  }

  if (kind === 'brushInk') {
    return new StampBrush(canvas, 'ink', params)
  }

  if (kind === 'brushOil') {
    return new StampBrush(canvas, 'oil', params)
  }

  if (kind === 'brushWater') {
    return new StampBrush(canvas, 'water', params)
  }

  if (kind === 'brushAir') {
    return new AirbrushBrush(canvas, params)
  }

  const fallback = new PencilBrush(canvas)
  applyCommon(fallback, params)
  return fallback
}
