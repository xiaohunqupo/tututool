import type { AnnotateLayout, BrushLayout } from '../types'

const BRUSH_LAYOUTS = new Set<AnnotateLayout>([
  'free',
  'brushPen',
  'brushInk',
  'brushAir',
  'brushMarker',
  'brushOil',
  'brushPencil',
  'brushWater',
])

export function isBrushLayout(layout: AnnotateLayout): layout is BrushLayout {
  return BRUSH_LAYOUTS.has(layout)
}

export function isFillLayout(layout: AnnotateLayout): layout is 'fill' {
  return layout === 'fill'
}

export type BrushDetailControls = {
  /** Show the brush/fill detail group at all. */
  showDetail: boolean
  width: boolean
  color: boolean
  hardness: boolean
  opacity: boolean
  density: boolean
  tolerance: boolean
}

const NONE: BrushDetailControls = {
  showDetail: false,
  width: false,
  color: false,
  hardness: false,
  opacity: false,
  density: false,
  tolerance: false,
}

/**
 * Which detail sliders/controls a brush/fill layout should show.
 * Mirrors AnnotatePanel brush detail matrix (需求 §E.6).
 */
export function brushDetailControls(
  layout: AnnotateLayout | null | undefined,
): BrushDetailControls {
  if (!layout) return { ...NONE }
  if (isFillLayout(layout)) {
    return {
      ...NONE,
      showDetail: true,
      color: true,
      tolerance: true,
    }
  }
  if (!isBrushLayout(layout)) return { ...NONE }

  return {
    showDetail: true,
    width: true,
    color: true,
    hardness: layout === 'brushPencil' || layout === 'brushInk',
    opacity:
      layout === 'brushMarker' || layout === 'brushOil' || layout === 'brushWater',
    density: layout === 'brushAir',
    tolerance: false,
  }
}

/** Brush + fill layout keys in the annotate brush group. */
export const BRUSH_GROUP_LAYOUTS = [
  'free',
  'brushPen',
  'brushInk',
  'brushPencil',
  'brushMarker',
  'brushOil',
  'brushWater',
  'brushAir',
  'fill',
] as const satisfies readonly AnnotateLayout[]
