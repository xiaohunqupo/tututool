import type { BrushLayout } from '../../types'

export type AnnotateBrushParams = {
  color: string
  width: number
  opacity: number
  hardness: number
  density: number
}

export type AnnotateBrushKind = BrushLayout

export function clamp01(n: number) {
  return Math.max(0, Math.min(1, n))
}

export function pct(n: number) {
  return clamp01(n / 100)
}

/** Parse CSS color to RGB channels (shared by opacity helpers). */
export function parseRgbChannels(color: string): [number, number, number] | null {
  const hex = color.trim().match(/^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i)
  if (hex) {
    let h = hex[1].toLowerCase()
    if (h.length === 3) h = [...h].map((c) => c + c).join('')
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const rgb = color
    .trim()
    .match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*[\d.]+)?\s*\)$/i)
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  }
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 1
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#000'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}

/** Apply brushOpacity (0–100) onto a CSS color, preserving hue. */
export function colorWithOpacity(color: string, opacityPct: number): string {
  const alpha = pct(opacityPct)
  const rgb = parseRgbChannels(color)
  if (!rgb) return color
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`
}

/** Spray density from UI 0–100 (matches createAnnotateBrush). */
export function airbrushDensity(densityPct: number): number {
  return Math.max(4, Math.round(6 + (densityPct / 100) * 36))
}

export function brushParamsFromEditor(editor: {
  brushColor: string
  brushWidth: number
  brushOpacity: number
  brushHardness: number
  brushDensity: number
}): AnnotateBrushParams {
  return {
    color: editor.brushColor,
    width: editor.brushWidth,
    opacity: editor.brushOpacity,
    hardness: editor.brushHardness,
    density: editor.brushDensity,
  }
}

/** Engine used by each brush layout (for tests / docs). */
export function brushEngine(
  kind: import('../../types').BrushLayout,
): 'pencil' | 'airbrush' | 'perfect-freehand' | 'stamp' {
  if (kind === 'brushAir') return 'airbrush'
  if (kind === 'brushPen' || kind === 'brushPencil' || kind === 'brushMarker') {
    return 'perfect-freehand'
  }
  if (kind === 'brushInk' || kind === 'brushOil' || kind === 'brushWater') {
    return 'stamp'
  }
  return 'pencil'
}
