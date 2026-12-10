/**
 * Edit-time margin (document px) so Fabric selection controls can paint past
 * the image edge. Rotation handle offset is 40px; keep headroom beyond that.
 * Crop mode uses bleed 0 — the pasteboard is the canvas.
 *
 * Layout contract (non-crop):
 * - Grid item is `.canvas-host` = (document + 2×bleed)×zoom so top/left bleed
 *   is INSIDE the layout box (centered scrollports clip start-edge overhang).
 * - Document card (`.canvas-scaler`) stays document×zoom for nav/fit measure.
 * - Fabric bitmap is larger by 2×bleed; frame fills the host (transform:none).
 * - Scene (0,0) remains the image origin via viewportTransform (bleed, bleed).
 */
export const SHAPE_CANVAS_BLEED = 120

/**
 * Fabric selection chrome targets in *screen* pixels.
 * Edit zoom stretches the Fabric CSS box, so these are divided by zoom when
 * written into Fabric (document/backstore px) to keep on-screen size stable.
 */
export const SELECTION_CORNER_SIZE_SCREEN = 13
export const SELECTION_TOUCH_CORNER_SIZE_SCREEN = 24
export const SELECTION_BORDER_SCALE_SCREEN = 1
/** Rotation stem length (Fabric mtr.offsetY), screen px. */
export const SELECTION_MTR_OFFSET_Y_SCREEN = -40

/** Corner handle + rotation stem + slack, in screen px. */
export const SELECTION_CONTROL_PADDING = 48

/**
 * Keep Fabric bitmap under common browser canvas side limits (~16k). Past this,
 * CSS/backstore sizing breaks getScenePoint and edit bleed can runaway.
 */
export const FABRIC_BITMAP_SIDE_LIMIT = 16384

/** Document-space padding that yields ~SELECTION_CONTROL_PADDING screen px. */
export function selectionControlPaddingDoc(
  zoom: number,
  screenPad = SELECTION_CONTROL_PADDING,
) {
  return screenPad / Math.max(1e-9, zoom)
}

/** Max symmetric edit bleed that still fits a safe Fabric bitmap. */
export function maxSafeShapeBleed(docWidth: number, docHeight: number) {
  const maxDoc = Math.max(1, Math.ceil(docWidth), Math.ceil(docHeight))
  return Math.max(SHAPE_CANVAS_BLEED, Math.floor((FABRIC_BITMAP_SIDE_LIMIT - maxDoc) / 2))
}

/**
 * Span beyond which an annotation AABB is treated as corrupt runaway geometry
 * (e.g. getScenePoint blow-up after an oversized Fabric CSS box).
 */
export function annotationRunawaySpan(docWidth: number, docHeight: number) {
  return Math.max(docWidth, docHeight, 0) * 20 + 4000
}

export function isRunawayAnnotationRect(
  rect: { left: number; top: number; width: number; height: number },
  docWidth: number,
  docHeight: number,
) {
  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height)
  ) {
    return true
  }
  const maxSpan = annotationRunawaySpan(docWidth, docHeight)
  return (
    Math.abs(rect.width) > maxSpan ||
    Math.abs(rect.height) > maxSpan ||
    Math.abs(rect.left) > maxSpan ||
    Math.abs(rect.top) > maxSpan
  )
}

/**
 * Keep drag-create pointer samples near the document so a bad getScenePoint
 * cannot create multi-million-px annotations.
 */
export function clampDrawScenePoint(
  p: { x: number; y: number },
  docWidth: number,
  docHeight: number,
  maxDetach = ANNOTATION_MAX_DETACH,
) {
  const w = Math.max(0, docWidth)
  const h = Math.max(0, docHeight)
  const margin = Math.max(0, maxDetach) + Math.max(w, h, 1)
  return {
    x: Math.min(w + margin, Math.max(-margin, p.x)),
    y: Math.min(h + margin, Math.max(-margin, p.y)),
  }
}

/** Fabric control style values in document px for the current CSS zoom. */
export function selectionControlStyleForZoom(zoom: number) {
  const z = Math.max(1e-9, zoom)
  return {
    cornerSize: SELECTION_CORNER_SIZE_SCREEN / z,
    touchCornerSize: SELECTION_TOUCH_CORNER_SIZE_SCREEN / z,
    borderScaleFactor: SELECTION_BORDER_SCALE_SCREEN / z,
    mtrOffsetY: SELECTION_MTR_OFFSET_Y_SCREEN / z,
  }
}

/**
 * Edit-mode Fabric backstore multiplier (via getRetinaScaling).
 * CSS zoom enlarges a document-sized bitmap; without this, inverse-sized
 * selection chrome is painted with fewer pixels then upscaled → blurry.
 * Cap so fabric×scale stays under FABRIC_BITMAP_SIDE_LIMIT.
 * Crop must keep scale 1 (pasteboard CSS stays 1:1 with the backstore).
 */
export function editCanvasPaintScale(
  zoom: number,
  fabricWidth: number,
  fabricHeight: number,
  devicePixelRatio = 1,
) {
  const z = Math.max(0.05, Number.isFinite(zoom) ? zoom : 1)
  const dpr = Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1)
  const desired = z * dpr
  if (desired <= 1) return 1
  const maxSide = Math.max(1, fabricWidth, fabricHeight)
  const cap = FABRIC_BITMAP_SIDE_LIMIT / maxSide
  return Math.min(desired, Math.max(1, cap))
}

/**
 * How far an annotation may fully leave the document (gap past the nearest
 * edge). Detach is allowed; drifting into the far void is not.
 */
export const ANNOTATION_MAX_DETACH = SHAPE_CANVAS_BLEED

export type EditCanvasBleedInput = {
  /** Document / pasteboard width in document pixels. */
  width: number
  /** Document / pasteboard height in document pixels. */
  height: number
  /** Stage CSS zoom (1 = 100%). */
  zoom: number
  /** While cropping, bleed is forced to 0. */
  cropping?: boolean
  /** Override default bleed (tests / special hosts). */
  bleed?: number
}

export type EditCanvasBleedLayout = {
  bleed: number
  zoom: number
  cropping: boolean
  fabricWidth: number
  fabricHeight: number
  viewportX: number
  viewportY: number
  /**
   * Grid item (`.canvas-host`) in screen px — includes control bleed so a
   * centered overflow:auto viewport cannot clip the start-edge overhang.
   */
  host: {
    width: number
    height: number
  }
  /** Document card / `.canvas-scaler` in screen px (never includes bleed). */
  scaler: {
    width: number
    height: number
  }
  /** Card position inside the host (bleed×zoom on each start edge). */
  card: {
    left: number
    top: number
  }
  /**
   * `.canvas-frame` inside the host.
   * Edit: fills host, transform none.
   * Crop: doc-px + scale(zoom) (pasteboard path; host === pasteboard).
   */
  frame: {
    width: number
    height: number
    left: number
    top: number
    transform: string
  }
  /** Crop rect for export / navigator thumbs (canvas px). */
  exportCrop: {
    left: number
    top: number
    width: number
    height: number
  }
}

/**
 * Map a screen point relative to the scaler (card) origin → Fabric scene.
 */
export function screenOffsetToScene(
  screenXInScaler: number,
  screenYInScaler: number,
  layout: EditCanvasBleedLayout,
) {
  const z = Math.max(1e-9, layout.zoom)
  // Scaler origin is at host (card.left, card.top). Frame fills host at (0,0)
  // in edit mode → frame origin relative to scaler is (-card.left, -card.top).
  const frameLeftInScaler = layout.frame.left - layout.card.left
  const frameTopInScaler = layout.frame.top - layout.card.top
  const fabricX = (screenXInScaler - frameLeftInScaler) / z
  const fabricY = (screenYInScaler - frameTopInScaler) / z
  return {
    x: fabricX - layout.viewportX,
    y: fabricY - layout.viewportY,
  }
}

/**
 * Map a pointer on the edit Fabric canvas element (CSS px from its top-left)
 * → document scene coords.
 *
 * Fabric's getScenePoint applies viewportTranslate before CSS/retina unscale,
 * which shifts points by `bleed*(1 - 1/zoom)` whenever zoom ≠ 1. Use this
 * instead for annotate hit-testing / drag-create / cutout marquee.
 */
export function cssPointerToDocumentScene(
  cssX: number,
  cssY: number,
  zoom: number,
  bleed: number,
) {
  const z = Math.max(1e-9, Number.isFinite(zoom) ? zoom : 1)
  const b = Math.max(0, Number.isFinite(bleed) ? bleed : 0)
  return {
    x: cssX / z - b,
    y: cssY / z - b,
  }
}

/**
 * CSS `transform` other than none makes overflow:visible compute as auto,
 * which clips descendants that paint past the border box (selection controls).
 */
export function cssTransformForcesOverflowClip(transform: string) {
  const t = (transform || 'none').trim().toLowerCase()
  return t !== 'none' && t !== ''
}

/**
 * Absolute frame overhang past the grid item's start edges is unreachable in a
 * centered overflow:auto viewport (scroll only reveals end-edge overflow).
 */
export function frameOverhangsHostStartEdge(layout: EditCanvasBleedLayout) {
  return layout.frame.left < -0.5 || layout.frame.top < -0.5
}

/** Fabric bitmap must cover scene controls that overhang the document. */
export function sceneRectControlBounds(
  scene: { left: number; top: number; width: number; height: number },
  padding = SELECTION_CONTROL_PADDING,
) {
  return {
    left: scene.left - padding,
    top: scene.top - padding,
    right: scene.left + scene.width + padding,
    bottom: scene.top + scene.height + padding,
  }
}

/**
 * Symmetric edit bleed needed so every scene rect's selection controls stay
 * inside the Fabric bitmap. Always ≥ `minBleed`. Position limits (max detach)
 * keep shapes from running away; this helper does not crop them.
 */
export function requiredShapeBleedForRects(
  docWidth: number,
  docHeight: number,
  rects: Array<{ left: number; top: number; width: number; height: number }>,
  padding = SELECTION_CONTROL_PADDING,
  minBleed = SHAPE_CANVAS_BLEED,
) {
  const w = Math.max(0, docWidth)
  const h = Math.max(0, docHeight)
  const cap = maxSafeShapeBleed(w, h)
  let need = Math.max(0, Math.round(minBleed))
  for (const rect of rects) {
    // Skip corrupt runaway AABBs (e.g. mid-drag coordinate blow-ups).
    if (isRunawayAnnotationRect(rect, w, h)) continue
    const b = sceneRectControlBounds(rect, padding)
    need = Math.max(
      need,
      Math.ceil(-b.left),
      Math.ceil(-b.top),
      Math.ceil(b.right - w),
      Math.ceil(b.bottom - h),
    )
  }
  return Math.min(need, cap)
}

/**
 * Axis-aligned gap from the scene AABB to the document (0 if they intersect).
 */
export function sceneRectDetachDistance(
  scene: { left: number; top: number; width: number; height: number },
  docWidth: number,
  docHeight: number,
) {
  const w = Math.max(0, docWidth)
  const h = Math.max(0, docHeight)
  const right = scene.left + Math.max(0, scene.width)
  const bottom = scene.top + Math.max(0, scene.height)
  const dx = Math.max(0, scene.left - w, 0 - right)
  const dy = Math.max(0, scene.top - h, 0 - bottom)
  return Math.max(dx, dy)
}

/** True when the shape is on/near the document (gap ≤ maxDetach). */
export function sceneRectNearDocument(
  scene: { left: number; top: number; width: number; height: number },
  docWidth: number,
  docHeight: number,
  maxDetach = ANNOTATION_MAX_DETACH,
) {
  return sceneRectDetachDistance(scene, docWidth, docHeight) <= Math.max(0, maxDetach)
}

/**
 * Nudge a scene AABB so it may leave the document, but not farther than
 * `maxDetach` past the nearest edge. Does not shrink/crop the shape size.
 */
export function clampSceneRectNearDocument(
  scene: { left: number; top: number; width: number; height: number },
  docWidth: number,
  docHeight: number,
  maxDetach = ANNOTATION_MAX_DETACH,
) {
  const w = Math.max(0, docWidth)
  const h = Math.max(0, docHeight)
  const maxOut = Math.max(0, Math.round(maxDetach))
  const width = Math.max(0, scene.width)
  const height = Math.max(0, scene.height)
  let left = scene.left
  let top = scene.top
  // Fully past left/right by more than maxOut → pin so the near edge is maxOut away.
  if (left + width < -maxOut) left = -maxOut - width
  else if (left > w + maxOut) left = w + maxOut
  if (top + height < -maxOut) top = -maxOut - height
  else if (top > h + maxOut) top = h + maxOut
  return { left, top, width, height }
}

export function fabricBitmapCoversSceneControls(
  layout: EditCanvasBleedLayout,
  scene: { left: number; top: number; width: number; height: number },
  padding = SELECTION_CONTROL_PADDING,
) {
  const b = sceneRectControlBounds(scene, padding)
  const fl = b.left + layout.viewportX
  const ft = b.top + layout.viewportY
  const fr = b.right + layout.viewportX
  const fb = b.bottom + layout.viewportY
  return fl >= 0 && ft >= 0 && fr <= layout.fabricWidth && fb <= layout.fabricHeight
}

/** Host screen box must equal card + bleed on every side. */
export function hostIncludesControlBleed(layout: EditCanvasBleedLayout) {
  const bleedScreen = layout.bleed * layout.zoom
  return (
    Math.abs(layout.host.width - (layout.scaler.width + 2 * bleedScreen)) < 1.5 &&
    Math.abs(layout.host.height - (layout.scaler.height + 2 * bleedScreen)) < 1.5 &&
    Math.abs(layout.card.left - bleedScreen) < 1.5 &&
    Math.abs(layout.card.top - bleedScreen) < 1.5
  )
}

export function frameScreenRect(layout: EditCanvasBleedLayout) {
  const z = Math.max(1e-9, layout.zoom)
  if (layout.cropping || cssTransformForcesOverflowClip(layout.frame.transform)) {
    return {
      left: layout.frame.left,
      top: layout.frame.top,
      width: layout.frame.width * z,
      height: layout.frame.height * z,
      right: layout.frame.left + layout.frame.width * z,
      bottom: layout.frame.top + layout.frame.height * z,
    }
  }
  return {
    left: layout.frame.left,
    top: layout.frame.top,
    width: layout.frame.width,
    height: layout.frame.height,
    right: layout.frame.left + layout.frame.width,
    bottom: layout.frame.top + layout.frame.height,
  }
}

export function frameCoversControlBleed(layout: EditCanvasBleedLayout) {
  // Relative to host: frame fills host; card is inset by bleed.
  const rect = frameScreenRect(layout)
  const bleedScreen = layout.bleed * layout.zoom
  return (
    rect.left <= 0.5 &&
    rect.top <= 0.5 &&
    rect.right >= layout.host.width - 0.5 &&
    rect.bottom >= layout.host.height - 0.5 &&
    layout.card.left >= bleedScreen - 0.5 &&
    layout.card.top >= bleedScreen - 0.5
  )
}

export function editCanvasBleedLayout(input: EditCanvasBleedInput): EditCanvasBleedLayout {
  const width = Math.max(0, Math.round(input.width))
  const height = Math.max(0, Math.round(input.height))
  const zoom = Number.isFinite(input.zoom) ? input.zoom : 1
  const cropping = Boolean(input.cropping)
  const bleed = cropping ? 0 : Math.max(0, Math.round(input.bleed ?? SHAPE_CANVAS_BLEED))
  const fabricWidth = width + bleed * 2
  const fabricHeight = height + bleed * 2
  const scaler = {
    width: Math.max(1, Math.round(width * zoom)),
    height: Math.max(1, Math.round(height * zoom)),
  }
  const card = {
    left: bleed === 0 ? 0 : Math.round(bleed * zoom),
    top: bleed === 0 ? 0 : Math.round(bleed * zoom),
  }

  if (cropping) {
    // Pasteboard host; frame uses legacy doc-px + scale(zoom) for crop chrome.
    return {
      bleed,
      zoom,
      cropping,
      fabricWidth,
      fabricHeight,
      viewportX: 0,
      viewportY: 0,
      host: { ...scaler },
      scaler,
      card: { left: 0, top: 0 },
      frame: {
        width: fabricWidth,
        height: fabricHeight,
        left: 0,
        top: 0,
        transform: `scale(${zoom})`,
      },
      exportCrop: { left: 0, top: 0, width, height },
    }
  }

  const host = {
    width: Math.max(1, Math.round(fabricWidth * zoom)),
    height: Math.max(1, Math.round(fabricHeight * zoom)),
  }

  return {
    bleed,
    zoom,
    cropping,
    fabricWidth,
    fabricHeight,
    viewportX: bleed,
    viewportY: bleed,
    host,
    scaler,
    card,
    // Frame fills the host — no negative left/top (avoids start-edge clip).
    frame: {
      width: host.width,
      height: host.height,
      left: 0,
      top: 0,
      transform: 'none',
    },
    exportCrop: {
      left: bleed,
      top: bleed,
      width,
      height,
    },
  }
}

/** Resolve export crop from live Fabric size vs document size. */
export function exportCropFromCanvasSize(
  canvasWidth: number,
  canvasHeight: number,
  docWidth: number,
  docHeight: number,
) {
  const width = Math.max(1, Math.round(docWidth))
  const height = Math.max(1, Math.round(docHeight))
  return {
    left: Math.max(0, Math.round((canvasWidth - width) / 2)),
    top: Math.max(0, Math.round((canvasHeight - height) / 2)),
    width,
    height,
  }
}

/**
 * Navigator click: normalized point on the document thumb → scroll delta so that
 * point moves to the viewport top-left (same contract as the minimap emit).
 */
export function navigatorScrollTarget(input: {
  viewX: number
  viewY: number
  docLeft: number
  docTop: number
  docWidth: number
  docHeight: number
  viewportLeft: number
  viewportTop: number
  scrollLeft: number
  scrollTop: number
}) {
  const targetLeft = input.docLeft + input.viewX * input.docWidth
  const targetTop = input.docTop + input.viewY * input.docHeight
  return {
    scrollLeft: input.scrollLeft + (targetLeft - input.viewportLeft),
    scrollTop: input.scrollTop + (targetTop - input.viewportTop),
  }
}

/**
 * Whether the document card overflows the viewport.
 * Must NOT use scrollWidth — control bleed overhang inflates scroll metrics
 * and would falsely show the navigator at 100% fit.
 */
export function documentCardOverflowsViewport(input: {
  cardWidth: number
  cardHeight: number
  viewportWidth: number
  viewportHeight: number
  slack?: number
}) {
  const slack = input.slack ?? 1
  return (
    input.cardWidth > input.viewportWidth + slack ||
    input.cardHeight > input.viewportHeight + slack
  )
}

/**
 * Whether the edit host (document + 2×bleed) overflows the viewport.
 * Tall/far overhang annotations grow bleed until the host no longer fits even
 * when the document card still does — scroll snap must follow the host, or
 * centering the card clips the overhang.
 */
export function editHostOverflowsViewport(input: {
  hostWidth: number
  hostHeight: number
  viewportWidth: number
  viewportHeight: number
  slack?: number
}) {
  return documentCardOverflowsViewport({
    cardWidth: input.hostWidth,
    cardHeight: input.hostHeight,
    viewportWidth: input.viewportWidth,
    viewportHeight: input.viewportHeight,
    slack: input.slack,
  })
}

/**
 * Scroll delta that moves the document card to the viewport center.
 * Uses the card box, not scrollWidth/scrollHeight (bleed overhang).
 */
export function scrollDeltaToCenterCard(input: {
  cardLeft: number
  cardTop: number
  cardWidth: number
  cardHeight: number
  viewportLeft: number
  viewportTop: number
  viewportWidth: number
  viewportHeight: number
}) {
  return {
    dx: input.cardLeft - (input.viewportLeft + (input.viewportWidth - input.cardWidth) / 2),
    dy: input.cardTop - (input.viewportTop + (input.viewportHeight - input.cardHeight) / 2),
  }
}

/**
 * Symmetric bleed growth insets the document card by the same extra margin on
 * every start edge. Without compensating scroll, the image only appears to
 * "follow" left/up drags (scroll pinned at 0) and right/down feels broken.
 */
export function scrollCompensationForBleedDelta(
  prevBleed: number,
  nextBleed: number,
  zoom: number,
) {
  const z = Number.isFinite(zoom) ? Math.max(0, zoom) : 1
  const delta = (Math.round(nextBleed) - Math.round(prevBleed)) * z
  return { dx: delta, dy: delta }
}

/**
 * Keep a scene-space rect (annotation + controls) inside the viewport by
 * scrolling the host. Works equally for left/right/top/bottom edges.
 */
export function scrollDeltaToRevealSceneRect(input: {
  sceneLeft: number
  sceneTop: number
  sceneRight: number
  sceneBottom: number
  bleed: number
  zoom: number
  scrollLeft: number
  scrollTop: number
  viewportWidth: number
  viewportHeight: number
  margin?: number
}) {
  const z = Math.max(1e-9, input.zoom)
  const margin = input.margin ?? 24
  const left = (input.sceneLeft + input.bleed) * z
  const right = (input.sceneRight + input.bleed) * z
  const top = (input.sceneTop + input.bleed) * z
  const bottom = (input.sceneBottom + input.bleed) * z
  const viewL = input.scrollLeft + margin
  const viewR = input.scrollLeft + input.viewportWidth - margin
  const viewT = input.scrollTop + margin
  const viewB = input.scrollTop + input.viewportHeight - margin

  let dx = 0
  let dy = 0
  if (left < viewL) dx = left - viewL
  else if (right > viewR) dx = right - viewR
  if (top < viewT) dy = top - viewT
  else if (bottom > viewB) dy = bottom - viewB
  return { dx, dy }
}

/** Screen px of control bleed beyond each edge of the document card. */
export function controlBleedScreenPx(zoom: number, bleed = SHAPE_CANVAS_BLEED) {
  const z = Number.isFinite(zoom) ? Math.max(0, zoom) : 1
  return Math.max(0, bleed) * z
}

/**
 * Initial edit chrome for a loaded document at the current zoom.
 * Encodes the regression: 100% fit must not show the navigator.
 */
export function initialEditChromeState(input: {
  docWidth: number
  docHeight: number
  zoom: number
  viewportWidth: number
  viewportHeight: number
  cropping?: boolean
}) {
  const layout = editCanvasBleedLayout({
    width: input.docWidth,
    height: input.docHeight,
    zoom: input.zoom,
    cropping: input.cropping,
  })
  const overflows = documentCardOverflowsViewport({
    cardWidth: layout.scaler.width,
    cardHeight: layout.scaler.height,
    viewportWidth: input.viewportWidth,
    viewportHeight: input.viewportHeight,
  })
  const bleedScreen = controlBleedScreenPx(input.zoom, layout.bleed)
  const marginX = Math.max(0, (input.viewportWidth - layout.scaler.width) / 2)
  const marginY = Math.max(0, (input.viewportHeight - layout.scaler.height) / 2)
  return {
    showNavigator: overflows && !input.cropping,
    cardFits: !overflows && !input.cropping,
    controlBleedScreen: bleedScreen,
    marginX,
    marginY,
    overflowHiddenWouldClipControls:
      !overflows && (bleedScreen > marginX + 1 || bleedScreen > marginY + 1),
    frameTransformWouldClipControls: cssTransformForcesOverflowClip(layout.frame.transform),
    /** Negative frame offset on the grid item → top/left controls clipped when centered. */
    startEdgeOverhangWouldClipControls: frameOverhangsHostStartEdge(layout),
    hostIncludesBleed: hostIncludesControlBleed(layout),
    frameCoversBleed: frameCoversControlBleed(layout),
  }
}
