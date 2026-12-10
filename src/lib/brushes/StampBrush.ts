import { BaseBrush, FabricImage, type Canvas, type Point } from 'fabric'
import {
  createStampTip,
  parseCssRgb,
  stampProfile,
  tipFillColor,
  type StampPreset,
} from './stampTips'
import type { AnnotateBrushParams } from './types'

type BrushPointerEvent = { e?: Event }

/**
 * Paint-like brush: stamp a soft tip along new path segments only (no full redraw, no WebGL).
 * Accumulates on an offscreen 2D layer; commits a cropped FabricImage on mouseup.
 */
export class StampBrush extends BaseBrush {
  preset: StampPreset = 'ink'
  opacity = 100
  hardness = 70

  private params: AnnotateBrushParams
  private rgb: [number, number, number] = [227, 77, 89]
  private layer: HTMLCanvasElement | null = null
  private layerCtx: CanvasRenderingContext2D | null = null
  private tip: HTMLCanvasElement | null = null
  private tipSize = 0
  private last: Point | null = null
  private leftover = 0
  private drawing = false
  private dirty = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }

  constructor(canvas: Canvas, preset: StampPreset, params: AnnotateBrushParams) {
    super(canvas)
    this.preset = preset
    this.params = { ...params }
    this.applyParams(params)
  }

  applyParams(params: AnnotateBrushParams) {
    this.params = { ...params }
    this.width = Math.max(1, params.width)
    this.opacity = params.opacity
    this.hardness = params.hardness
    this.color = params.color
    this.rgb = parseCssRgb(params.color)
    this.tip = null
  }

  private profile() {
    return stampProfile(this.preset, this.hardness)
  }

  private ensureTip(diameter: number) {
    const size = Math.max(2, Math.round(diameter))
    if (this.tip && this.tipSize === size) return this.tip
    const profile = this.profile()
    const opacity =
      this.preset === 'ink' ? 100 : Math.max(20, this.opacity)
    const fill = tipFillColor(this.rgb, profile.flow, opacity)
    this.tip = createStampTip(size, fill, profile)
    this.tipSize = size
    return this.tip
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

  private pressureFromSpeed(speed: number): number {
    if (this.preset === 'oil') {
      return Math.max(0.65, Math.min(1, 0.9 - Math.min(speed / 20, 0.25)))
    }
    if (this.preset === 'water') {
      return Math.max(0.45, Math.min(1, 0.85 - Math.min(speed / 18, 0.3)))
    }
    // ink: more expressive width from speed
    return Math.max(0.25, Math.min(1.15, 1.05 - Math.min(speed / 12, 0.75)))
  }

  private markDirty(x: number, y: number, radius: number) {
    const pad = radius + 2
    this.dirty.minX = Math.min(this.dirty.minX, x - pad)
    this.dirty.minY = Math.min(this.dirty.minY, y - pad)
    this.dirty.maxX = Math.max(this.dirty.maxX, x + pad)
    this.dirty.maxY = Math.max(this.dirty.maxY, y + pad)
  }

  private stampAt(x: number, y: number, pressure: number) {
    const ctx = this.layerCtx
    if (!ctx) return
    const profile = this.profile()
    const diameter = Math.max(2, this.width * profile.sizeScale * pressure)
    const tip = this.ensureTip(diameter)
    const sprays = Math.max(1, profile.sprays)

    for (let i = 0; i < sprays; i++) {
      const scatter = profile.scatter * diameter * 0.5
      const ox = scatter ? (Math.random() * 2 - 1) * scatter : 0
      const oy = scatter ? (Math.random() * 2 - 1) * scatter : 0
      const dx = x + ox
      const dy = y + oy
      ctx.drawImage(tip, dx - tip.width / 2, dy - tip.height / 2)
      this.markDirty(dx, dy, tip.width / 2)

      // Live: stamp onto contextTop in scene space (incremental, no full clear).
      const top = this.canvas.contextTop
      this._saveAndTransform(top)
      top.drawImage(tip, dx - tip.width / 2, dy - tip.height / 2)
      top.restore()
    }
  }

  private stampSegment(from: Point, to: Point, pressure: number) {
    const profile = this.profile()
    const diameter = Math.max(2, this.width * profile.sizeScale * pressure)
    const spacing = Math.max(0.6, diameter * profile.spacing)
    const dx = to.x - from.x
    const dy = to.y - from.y
    const dist = Math.hypot(dx, dy)
    if (dist < 0.01) {
      this.stampAt(to.x, to.y, pressure)
      return
    }

    let d = this.leftover
    while (d <= dist) {
      const t = d / dist
      this.stampAt(from.x + dx * t, from.y + dy * t, pressure)
      d += spacing
    }
    this.leftover = d - dist
  }

  onMouseDown(pointer: Point, _ev: BrushPointerEvent) {
    this.drawing = true
    this.ensureLayer()
    this.layerCtx?.clearRect(0, 0, this.layer!.width, this.layer!.height)
    this.canvas.clearContext(this.canvas.contextTop)
    this.dirty = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
    this.leftover = 0
    this.last = pointer
    this.stampAt(pointer.x, pointer.y, 0.7)
  }

  onMouseMove(pointer: Point, _ev: BrushPointerEvent) {
    if (!this.drawing || !this.last) return
    if (this.limitedToCanvasSize && this._isOutSideCanvas(pointer)) return
    const dist = Math.hypot(pointer.x - this.last.x, pointer.y - this.last.y)
    if (dist < 0.8) return
    // approx speed in px per event; Fabric events are frame-ish
    const pressure = this.pressureFromSpeed(dist)
    this.stampSegment(this.last, pointer, pressure)
    this.last = pointer
  }

  _render() {
    // Incremental path — contextTop already has stamps.
  }

  onMouseUp(_ev: BrushPointerEvent) {
    this.drawing = false
    this.last = null
    this.leftover = 0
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

    // Drop empty strokes (all transparent).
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
