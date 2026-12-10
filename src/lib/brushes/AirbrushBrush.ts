import { BaseBrush, FabricImage, type Canvas, type Point } from 'fabric'
import { airbrushDensity, type AnnotateBrushParams } from './types'
import { parseCssRgb } from './stampTips'

type BrushPointerEvent = { e?: Event }

/**
 * Airbrush with identical preview and commit: soft dots stamped onto an
 * offscreen layer (and contextTop). Avoids Fabric SprayBrush, which paints
 * translucent rects live but commits opaque centered Rects.
 */
export class AirbrushBrush extends BaseBrush {
  density = 50
  private rgb: [number, number, number] = [227, 77, 89]
  private layer: HTMLCanvasElement | null = null
  private layerCtx: CanvasRenderingContext2D | null = null
  private tipCache = new Map<string, HTMLCanvasElement>()
  private drawing = false
  private dirty = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }

  constructor(canvas: Canvas, params: AnnotateBrushParams) {
    super(canvas)
    this.applyParams(params)
  }

  applyParams(params: AnnotateBrushParams) {
    this.width = Math.max(2, params.width)
    this.density = params.density
    this.color = params.color
    this.rgb = parseCssRgb(params.color)
    this.tipCache.clear()
  }

  private ensureLayer() {
    const w = Math.max(1, Math.ceil(this.canvas.getWidth()))
    const h = Math.max(1, Math.ceil(this.canvas.getHeight()))
    if (this.layer && this.layer.width === w && this.layer.height === h) return
    this.layer = document.createElement('canvas')
    this.layer.width = w
    this.layer.height = h
    this.layerCtx = this.layer.getContext('2d', { willReadFrequently: true })
  }

  private tipFor(size: number, alpha: number): HTMLCanvasElement {
    const s = Math.max(1, Math.round(size))
    const a = Math.round(alpha * 100)
    const key = `${s}:${a}`
    const cached = this.tipCache.get(key)
    if (cached) return cached

    const tip = document.createElement('canvas')
    tip.width = s
    tip.height = s
    const ctx = tip.getContext('2d')
    if (ctx) {
      const r = s / 2
      const grad = ctx.createRadialGradient(r, r, 0, r, r, r)
      const { 0: cr, 1: cg, 2: cb } = this.rgb
      const flow = Math.max(0.05, Math.min(1, a / 100))
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},${flow})`)
      grad.addColorStop(0.55, `rgba(${cr},${cg},${cb},${flow * 0.45})`)
      grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(r, r, r, 0, Math.PI * 2)
      ctx.fill()
    }
    this.tipCache.set(key, tip)
    return tip
  }

  private markDirty(x: number, y: number, radius: number) {
    const pad = radius + 1
    this.dirty.minX = Math.min(this.dirty.minX, x - pad)
    this.dirty.minY = Math.min(this.dirty.minY, y - pad)
    this.dirty.maxX = Math.max(this.dirty.maxX, x + pad)
    this.dirty.maxY = Math.max(this.dirty.maxY, y + pad)
  }

  private stampDot(x: number, y: number, size: number, alpha: number) {
    const tip = this.tipFor(size, alpha)
    const dx = x - tip.width / 2
    const dy = y - tip.height / 2
    this.layerCtx?.drawImage(tip, dx, dy)
    this.markDirty(x, y, tip.width / 2)

    const top = this.canvas.contextTop
    this._saveAndTransform(top)
    top.drawImage(tip, dx, dy)
    top.restore()
  }

  private sprayAt(pointer: Point) {
    const radius = this.width / 2
    const dots = airbrushDensity(this.density)
    const baseDot = Math.max(1.2, this.width * 0.14)
    const variance = Math.max(0.6, this.width * 0.1)

    for (let i = 0; i < dots; i++) {
      // Uniform disk sample (not square), matches airbrush feel.
      const ang = Math.random() * Math.PI * 2
      const rad = Math.sqrt(Math.random()) * radius
      const x = pointer.x + Math.cos(ang) * rad
      const y = pointer.y + Math.sin(ang) * rad
      const size = Math.max(1, baseDot + (Math.random() * 2 - 1) * variance)
      // Bias toward lighter mist; still visible when stacked.
      const alpha = 0.12 + Math.random() * 0.35
      this.stampDot(x, y, size, alpha)
    }
  }

  onMouseDown(pointer: Point, _ev: BrushPointerEvent) {
    this.drawing = true
    this.ensureLayer()
    this.layerCtx?.clearRect(0, 0, this.layer!.width, this.layer!.height)
    this.canvas.clearContext(this.canvas.contextTop)
    this.dirty = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
    this.sprayAt(pointer)
  }

  onMouseMove(pointer: Point, _ev: BrushPointerEvent) {
    if (!this.drawing) return
    if (this.limitedToCanvasSize && this._isOutSideCanvas(pointer)) return
    this.sprayAt(pointer)
  }

  _render() {
    // Incremental stamps already on contextTop.
  }

  onMouseUp(_ev: BrushPointerEvent) {
    this.drawing = false
    this.canvas.clearContext(this.canvas.contextTop)

    const layer = this.layer
    const ctx = this.layerCtx
    if (!layer || !ctx || !Number.isFinite(this.dirty.minX)) {
      this.canvas.requestRenderAll()
      return false
    }

    const pad = 2
    const x = Math.max(0, Math.floor(this.dirty.minX - pad))
    const y = Math.max(0, Math.floor(this.dirty.minY - pad))
    const x2 = Math.min(layer.width, Math.ceil(this.dirty.maxX + pad))
    const y2 = Math.min(layer.height, Math.ceil(this.dirty.maxY + pad))
    const w = x2 - x
    const h = y2 - y
    if (w < 2 || h < 2) {
      this.canvas.requestRenderAll()
      return false
    }

    const tile = document.createElement('canvas')
    tile.width = w
    tile.height = h
    const tileCtx = tile.getContext('2d')
    if (!tileCtx) {
      this.canvas.requestRenderAll()
      return false
    }
    tileCtx.drawImage(layer, x, y, w, h, 0, 0, w, h)

    const sample = tileCtx.getImageData(0, 0, w, h).data
    let painted = false
    for (let i = 3; i < sample.length; i += 4) {
      if (sample[i] > 8) {
        painted = true
        break
      }
    }
    if (!painted) {
      this.canvas.requestRenderAll()
      return false
    }

    const img = new FabricImage(tile, {
      left: x,
      top: y,
      originX: 'left',
      originY: 'top',
      objectCaching: true,
      selectable: false,
      evented: false,
    })
    ;(img as FabricImage & { ttBrushColor?: string }).ttBrushColor = this.color

    this.canvas.fire('before:path:created', { path: img })
    this.canvas.add(img)
    this.canvas.fire('path:created', { path: img })
    this.canvas.requestRenderAll()
    return false
  }
}
