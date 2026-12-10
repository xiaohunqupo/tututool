import { Control, type FabricObject, type TPointerEvent, type Transform } from 'fabric'

/** Horizontal gap from rotation handle to pin handle, screen px. */
export const SELECTION_PIN_OFFSET_X_SCREEN = 22

export type AnnotationPinHandlers = {
  /** Called when the user clicks the pin (bake) control. */
  onPin: (target: FabricObject) => void
}

/**
 * Custom Fabric control next to `mtr`: click → bake annotation into the main image.
 * Position mirrors the rotation stem (same y / offsetY), offset to the right.
 * Offsets / sizes are document px (= screen / zoom) so CSS zoom keeps them screen-stable.
 */
export function createAnnotationPinControl(
  handlers: AnnotationPinHandlers,
  layout?: {
    offsetX?: number
    offsetY?: number
    size?: number
    touchSize?: number
  },
): Control {
  const size = layout?.size
  const touchSize = layout?.touchSize
  return new Control({
    x: 0,
    y: -0.5,
    offsetX: layout?.offsetX ?? SELECTION_PIN_OFFSET_X_SCREEN,
    offsetY: layout?.offsetY ?? -40,
    sizeX: size,
    sizeY: size,
    touchSizeX: touchSize,
    touchSizeY: touchSize,
    withConnection: true,
    actionName: 'pin',
    cursorStyle: 'pointer',
    cursorStyleHandler: () => 'pointer',
    // Click-only — do not drag-transform.
    actionHandler: () => false,
    mouseUpHandler: (
      _eventData: TPointerEvent,
      transform: Transform,
      _x: number,
      _y: number,
    ) => {
      const target = transform?.target
      if (target) handlers.onPin(target)
      return true
    },
    render: renderAnnotationPinControl,
  })
}

/**
 * Pushpin glyph. All lengths come from cornerSize (already 1/zoom compensated),
 * so after CSS zoom the pin matches rotation-handle screen size.
 */
export function renderAnnotationPinControl(
  this: Control,
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  _styleOverride: unknown,
  fabricObject: FabricObject,
) {
  ctx.save()
  ctx.translate(left, top)
  // Prefer explicit control size (synced with cornerSize); never floor in doc px
  // — a constant min would undo 1/zoom and make the pin grow with zoom.
  const size = Math.max(
    1e-6,
    this.sizeX || this.sizeY || fabricObject.cornerSize || 12,
  )
  const r = size * 0.32
  const fill = fabricObject.cornerColor || '#2f6fed'
  const stroke = fabricObject.cornerStrokeColor || '#ffffff'

  ctx.beginPath()
  ctx.moveTo(0, r * 0.2)
  ctx.lineTo(0, size * 0.55)
  ctx.strokeStyle = fill
  ctx.lineWidth = Math.max(size * 0.12, size * 0.08)
  ctx.lineCap = 'round'
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, -r * 0.15, r, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = Math.max(size * 0.08, size * 0.05)
  ctx.strokeStyle = stroke
  ctx.stroke()

  ctx.restore()
}

/** Doc-space layout so the pin stays screen-stable under CSS zoom (same as mtr). */
export function pinControlLayoutForZoom(
  zoom: number,
  style: { cornerSize: number; touchCornerSize: number; mtrOffsetY: number },
) {
  const z = Math.max(1e-9, zoom)
  return {
    offsetX: SELECTION_PIN_OFFSET_X_SCREEN / z,
    offsetY: style.mtrOffsetY,
    size: style.cornerSize,
    touchSize: style.touchCornerSize,
  }
}
