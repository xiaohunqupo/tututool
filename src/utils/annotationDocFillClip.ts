import { util, type FabricObject } from 'fabric'

export type DocumentSize = { width: number; height: number }

/** Fabric 2D affine matrix: [a, b, c, d, tx, ty]. */
export type ObjectMatrix2D = [number, number, number, number, number, number]

type PaintClipTarget = FabricObject & {
  ttMain?: boolean
  __ttDocPaintClip?: boolean
  _render: (ctx: CanvasRenderingContext2D) => void
}

/**
 * Document rectangle corners in the object's local paint space
 * (where Fabric builds the shape path before fill/stroke).
 */
export function documentCornersInObjectLocal(
  objectMatrix: ObjectMatrix2D,
  doc: DocumentSize,
): Array<{ x: number; y: number }> {
  const inv = util.invertTransform(objectMatrix)
  return [
    util.transformPoint({ x: 0, y: 0 }, inv),
    util.transformPoint({ x: doc.width, y: 0 }, inv),
    util.transformPoint({ x: doc.width, y: doc.height }, inv),
    util.transformPoint({ x: 0, y: doc.height }, inv),
  ]
}

export function sceneRectFullyInsideDocument(
  rect: { left: number; top: number; width: number; height: number },
  doc: DocumentSize,
  eps = 1e-6,
): boolean {
  return (
    rect.left >= -eps &&
    rect.top >= -eps &&
    rect.left + rect.width <= doc.width + eps &&
    rect.top + rect.height <= doc.height + eps
  )
}

/**
 * Clip annotation *content* (fill + stroke / text / path) to the document.
 * Fabric selection chrome — the annotation box, handles, and rotation stem —
 * is drawn later via controls and stays visible in the edit bleed.
 */
export function patchAnnotationFillClipToDocument(
  obj: FabricObject,
  getDocumentSize: () => DocumentSize | null,
): void {
  const target = obj as PaintClipTarget
  if (target.ttMain || target.__ttDocPaintClip) return
  target.__ttDocPaintClip = true
  // Clip depends on pose vs document; object cache would go stale on move.
  target.set({ objectCaching: false })

  const original = target._render.bind(target)
  target._render = function (this: PaintClipTarget, ctx: CanvasRenderingContext2D) {
    // Main image can be tagged after object:added (bake / matting). Never clip it
    // to the document — crop moves it onto the pasteboard, outside 0..doc.
    if (this.ttMain) {
      original(ctx)
      return
    }
    const doc = getDocumentSize()
    if (!doc || doc.width <= 0 || doc.height <= 0) {
      original(ctx)
      return
    }

    const br = this.getBoundingRect()
    if (sceneRectFullyInsideDocument(br, doc)) {
      original(ctx)
      return
    }

    const corners = documentCornersInObjectLocal(
      this.calcTransformMatrix() as ObjectMatrix2D,
      doc,
    )
    const clip = new Path2D()
    clip.moveTo(corners[0].x, corners[0].y)
    clip.lineTo(corners[1].x, corners[1].y)
    clip.lineTo(corners[2].x, corners[2].y)
    clip.lineTo(corners[3].x, corners[3].y)
    clip.closePath()

    ctx.save()
    ctx.clip(clip)
    original(ctx)
    ctx.restore()
  }
}

export function patchCanvasAnnotationFillClips(
  objects: FabricObject[],
  getDocumentSize: () => DocumentSize | null,
): void {
  for (const obj of objects) {
    patchAnnotationFillClipToDocument(obj, getDocumentSize)
  }
}
