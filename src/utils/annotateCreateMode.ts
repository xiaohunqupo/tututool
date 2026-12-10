import type { AnnotateLayout } from '../types'

/** Rect / free cutout tools — pick & move overlays while staying on the cut tool. */
export function isCutoutAnnotateLayout(layout: AnnotateLayout): boolean {
  return layout === 'selectRect' || layout === 'selectFree'
}

/**
 * Brush / shape / sticker / fill prioritize continuous create:
 * new objects stay unselected, hover/click on existing annotations is ignored,
 * and pick/transform only resumes after Esc / right-click / switching to select.
 *
 * Cutout (`selectRect` / `selectFree`) is excluded — those keep hit-testing so
 * users can move existing overlays without leaving the cut tool.
 */
export function isContinuousAnnotateCreate(layout: AnnotateLayout): boolean {
  return layout !== 'select' && !isCutoutAnnotateLayout(layout)
}
