import { BaseBrush, Path, type Canvas, type Point } from 'fabric'
import { getStroke } from 'perfect-freehand'
import {
  freehandStrokeOptions,
  type FreehandPreset,
} from './freehandOptions'
import type { AnnotateBrushParams } from './types'
import { colorWithOpacity, pct } from './types'

export type { FreehandPreset } from './freehandOptions'
export { freehandStrokeOptions } from './freehandOptions'

type StrokeInput = [number, number, number]

type BrushPointerEvent = { e?: Event }

function outlineToSvgPath(points: number[][]): string {
  if (points.length < 2) return ''
  const [first, ...rest] = points
  let d = `M ${first[0]} ${first[1]}`
  for (const [x, y] of rest) d += ` L ${x} ${y}`
  d += ' Z'
  return d
}

/**
 * Fabric free-drawing brush backed by perfect-freehand.
 * Live preview draws the filled outline on contextTop; finalize → Path.
 */
export class PerfectFreehandBrush extends BaseBrush {
  preset: FreehandPreset = 'pen'
  opacity = 100
  hardness = 70

  private inputs: StrokeInput[] = []
  private lastTime = 0

  constructor(canvas: Canvas, preset: FreehandPreset, params: AnnotateBrushParams) {
    super(canvas)
    this.preset = preset
    this.applyParams(params)
  }

  applyParams(params: AnnotateBrushParams) {
    this.width = Math.max(1, params.width)
    this.opacity = params.opacity
    this.hardness = params.hardness
    this.color =
      this.preset === 'marker'
        ? colorWithOpacity(params.color, params.opacity)
        : this.preset === 'pencil'
          ? colorWithOpacity(params.color, Math.round(78 + pct(params.hardness) * 18))
          : params.color
  }

  private strokeOptions() {
    return freehandStrokeOptions(this.preset, this.width, this.hardness)
  }

  private pressureFromSpeed(speed: number): number {
    if (this.preset === 'pencil') {
      // Graphite barely swells — keep pressure in a narrow band.
      return Math.max(0.58, Math.min(0.88, 0.78 - Math.min(speed / 22, 0.18)))
    }
    if (this.preset === 'marker') {
      return Math.max(0.7, Math.min(1, 0.92 - Math.min(speed / 18, 0.2)))
    }
    // Pen: slow → heavier; fast → hairline.
    return Math.max(0.12, Math.min(1, 1.08 - Math.min(speed / 12, 0.9)))
  }

  private minMoveDist() {
    return this.preset === 'pencil' ? 0.85 : 0.5
  }

  private paintPreview() {
    const ctx = this.canvas.contextTop
    this.canvas.clearContext(ctx)
    if (this.inputs.length < 1) return
    const outline = getStroke(this.inputs, this.strokeOptions())
    if (outline.length < 2) return
    this._saveAndTransform(ctx)
    ctx.fillStyle = this.color
    ctx.beginPath()
    ctx.moveTo(outline[0][0], outline[0][1])
    for (let i = 1; i < outline.length; i++) {
      ctx.lineTo(outline[i][0], outline[i][1])
    }
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  onMouseDown(pointer: Point, _ev: BrushPointerEvent) {
    this.inputs = []
    this.lastTime = performance.now()
    this.canvas.clearContext(this.canvas.contextTop)
    const p0 = this.preset === 'pencil' ? 0.72 : 0.5
    this.inputs.push([pointer.x, pointer.y, p0])
    this.paintPreview()
  }

  onMouseMove(pointer: Point, _ev: BrushPointerEvent) {
    if (this.limitedToCanvasSize && this._isOutSideCanvas(pointer)) return
    const now = performance.now()
    const last = this.inputs[this.inputs.length - 1]
    if (!last) return
    const dist = Math.hypot(pointer.x - last[0], pointer.y - last[1])
    if (dist < this.minMoveDist()) return
    const dt = Math.max(1, now - this.lastTime)
    this.lastTime = now
    const pressure = this.pressureFromSpeed(dist / dt)
    this.inputs.push([pointer.x, pointer.y, pressure])
    this.paintPreview()
  }

  _render() {
    this.paintPreview()
  }

  onMouseUp(_ev: BrushPointerEvent) {
    const outline = getStroke(this.inputs, { ...this.strokeOptions(), last: true })
    this.inputs = []
    this.canvas.clearContext(this.canvas.contextTop)
    if (outline.length < 3) {
      this.canvas.requestRenderAll()
      return false
    }
    const pathData = outlineToSvgPath(outline)
    if (!pathData) return false

    const path = new Path(pathData, {
      fill: this.color,
      stroke: undefined,
      strokeWidth: 0,
      objectCaching: true,
      selectable: false,
      evented: false,
    })

    this.canvas.fire('before:path:created', { path })
    this.canvas.add(path)
    this.canvas.fire('path:created', { path })
    this.canvas.requestRenderAll()
    return false
  }
}
