import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ANNOTATION_MAX_DETACH,
  SELECTION_CONTROL_PADDING,
  SELECTION_CORNER_SIZE_SCREEN,
  SELECTION_TOUCH_CORNER_SIZE_SCREEN,
  SELECTION_MTR_OFFSET_Y_SCREEN,
  selectionControlPaddingDoc,
  selectionControlStyleForZoom,
  editCanvasPaintScale,
  maxSafeShapeBleed,
  FABRIC_BITMAP_SIDE_LIMIT,
  annotationRunawaySpan,
  isRunawayAnnotationRect,
  clampDrawScenePoint,
  SHAPE_CANVAS_BLEED,
  clampSceneRectNearDocument,
  controlBleedScreenPx,
  cssTransformForcesOverflowClip,
  documentCardOverflowsViewport,
  editCanvasBleedLayout,
  editHostOverflowsViewport,
  exportCropFromCanvasSize,
  fabricBitmapCoversSceneControls,
  frameCoversControlBleed,
  frameOverhangsHostStartEdge,
  hostIncludesControlBleed,
  initialEditChromeState,
  navigatorScrollTarget,
  requiredShapeBleedForRects,
  sceneRectDetachDistance,
  sceneRectNearDocument,
  screenOffsetToScene,
  cssPointerToDocumentScene,
  scrollCompensationForBleedDelta,
  scrollDeltaToCenterCard,
  scrollDeltaToRevealSceneRect,
} from './editCanvasBleed.ts'

describe('editCanvasBleedLayout', () => {
  it('keeps the document card sized to the image (no bleed gutter in the card)', () => {
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 0.5 })
    assert.equal(layout.scaler.width, 400)
    assert.equal(layout.scaler.height, 300)
    assert.ok(layout.host.width > layout.scaler.width)
  })

  it('locks scene (0,0) to the document-card origin at every zoom', () => {
    for (const zoom of [0.25, 0.5, 1, 1.5, 2, 3.2]) {
      const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom })
      const scene = screenOffsetToScene(0, 0, layout)
      assert.ok(Math.abs(scene.x) < 1e-6, `x at zoom=${zoom}: ${scene.x}`)
      assert.ok(Math.abs(scene.y) < 1e-6, `y at zoom=${zoom}: ${scene.y}`)
    }
  })

  it('places the card inside the host with control bleed around it', () => {
    const zoom = 1
    const layout = editCanvasBleedLayout({ width: 200, height: 100, zoom })
    assert.equal(layout.card.left, SHAPE_CANVAS_BLEED)
    assert.equal(layout.card.top, SHAPE_CANVAS_BLEED)
    assert.equal(layout.frame.left, 0)
    assert.equal(layout.frame.top, 0)
    const outside = screenOffsetToScene(-SHAPE_CANVAS_BLEED, -SHAPE_CANVAS_BLEED, layout)
    assert.ok(Math.abs(outside.x + SHAPE_CANVAS_BLEED) < 1e-6)
    assert.ok(Math.abs(outside.y + SHAPE_CANVAS_BLEED) < 1e-6)
  })

  it('keeps the document bottom-right on the card bottom-right', () => {
    const zoom = 1.25
    const width = 640
    const height = 480
    const layout = editCanvasBleedLayout({ width, height, zoom })
    const scene = screenOffsetToScene(width * zoom, height * zoom, layout)
    assert.ok(Math.abs(scene.x - width) < 1e-6)
    assert.ok(Math.abs(scene.y - height) < 1e-6)
  })

  it('maps fabric-canvas CSS pointers to document scene at every zoom', () => {
    const bleed = SHAPE_CANVAS_BLEED
    for (const zoom of [0.5, 1, 1.5, 2]) {
      // Document origin sits at fabric CSS (bleed×zoom, bleed×zoom).
      const origin = cssPointerToDocumentScene(bleed * zoom, bleed * zoom, zoom, bleed)
      assert.ok(Math.abs(origin.x) < 1e-9, `origin x at zoom=${zoom}`)
      assert.ok(Math.abs(origin.y) < 1e-9, `origin y at zoom=${zoom}`)
      // Fabric getScenePoint wrongly yields bleed*(1/zoom - 1) here when zoom≠1.
      const buggy = (bleed * zoom - bleed) / zoom
      if (zoom !== 1) {
        assert.notEqual(Math.round(buggy * 1e6), 0)
      }
    }
  })

  it('forces bleed 0 while cropping', () => {
    const layout = editCanvasBleedLayout({
      width: 1200,
      height: 900,
      zoom: 0.6,
      cropping: true,
    })
    assert.equal(layout.bleed, 0)
    assert.equal(layout.fabricWidth, 1200)
    assert.equal(layout.frame.left, 0)
    assert.equal(layout.frame.top, 0)
    assert.deepEqual(layout.exportCrop, { left: 0, top: 0, width: 1200, height: 900 })
  })

  it('sizes the edit host/frame in screen px without CSS transform', () => {
    const zoom = 1.5
    const layout = editCanvasBleedLayout({ width: 400, height: 300, zoom })
    assert.equal(layout.frame.transform, 'none')
    assert.equal(cssTransformForcesOverflowClip(layout.frame.transform), false)
    assert.equal(layout.host.width, Math.round((400 + SHAPE_CANVAS_BLEED * 2) * zoom))
    assert.equal(layout.host.height, Math.round((300 + SHAPE_CANVAS_BLEED * 2) * zoom))
    assert.equal(layout.frame.width, layout.host.width)
    assert.equal(layout.frame.height, layout.host.height)
    assert.equal(layout.card.left, Math.round(SHAPE_CANVAS_BLEED * zoom))
  })

  it('keeps crop frame on the legacy scale(zoom) path', () => {
    const layout = editCanvasBleedLayout({
      width: 400,
      height: 300,
      zoom: 1.5,
      cropping: true,
    })
    assert.equal(layout.frame.transform, 'scale(1.5)')
    assert.equal(layout.frame.width, 400)
    assert.equal(layout.frame.height, 300)
  })
})

describe('selection control screen sizing', () => {
  it('keeps Fabric control metrics inverse to CSS zoom', () => {
    for (const zoom of [0.5, 1, 1.25, 2, 4]) {
      const style = selectionControlStyleForZoom(zoom)
      assert.ok(Math.abs(style.cornerSize * zoom - SELECTION_CORNER_SIZE_SCREEN) < 1e-9)
      assert.ok(Math.abs(style.touchCornerSize * zoom - SELECTION_TOUCH_CORNER_SIZE_SCREEN) < 1e-9)
      assert.ok(Math.abs(style.mtrOffsetY * zoom - SELECTION_MTR_OFFSET_Y_SCREEN) < 1e-9)
      assert.ok(Math.abs(style.borderScaleFactor * zoom - 1) < 1e-9)
      assert.ok(
        Math.abs(selectionControlPaddingDoc(zoom) * zoom - SELECTION_CONTROL_PADDING) < 1e-9,
      )
    }
  })

  it('floors near-zero zoom so control sizes stay finite', () => {
    const style = selectionControlStyleForZoom(0)
    assert.ok(Number.isFinite(style.cornerSize))
    assert.ok(Number.isFinite(style.mtrOffsetY))
    assert.ok(style.cornerSize > SELECTION_CORNER_SIZE_SCREEN)
    assert.ok(
      Number.isFinite(selectionControlPaddingDoc(0)) && selectionControlPaddingDoc(0) > 0,
    )
  })

  it('shrinks document-space controls when zoomed in', () => {
    const at1 = selectionControlStyleForZoom(1)
    const at2 = selectionControlStyleForZoom(2)
    assert.ok(at2.cornerSize < at1.cornerSize)
    assert.ok(Math.abs(at2.mtrOffsetY) < Math.abs(at1.mtrOffsetY))
    assert.ok(selectionControlPaddingDoc(2) < selectionControlPaddingDoc(1))
  })
})

describe('edit canvas paint scale', () => {
  it('tracks zoom×DPR so CSS-zoomed chrome keeps backing pixels', () => {
    assert.equal(editCanvasPaintScale(1, 800, 600, 1), 1)
    assert.equal(editCanvasPaintScale(2, 800, 600, 1), 2)
    assert.equal(editCanvasPaintScale(2, 800, 600, 2), 4)
    assert.equal(editCanvasPaintScale(0.5, 800, 600, 1), 1)
  })

  it('caps scale so fabric×scale stays under the bitmap side limit', () => {
    const side = 8192
    const scale = editCanvasPaintScale(8, side, side, 2)
    assert.ok(scale <= FABRIC_BITMAP_SIDE_LIMIT / side)
    assert.ok(side * scale <= FABRIC_BITMAP_SIDE_LIMIT + 1e-6)
  })
})

describe('shape bleed safety', () => {
  it('caps bleed so the Fabric bitmap stays under the side limit', () => {
    const cap = maxSafeShapeBleed(1184, 529)
    assert.ok(cap >= SHAPE_CANVAS_BLEED)
    assert.ok(1184 + cap * 2 <= FABRIC_BITMAP_SIDE_LIMIT)
    // Large but finite overhang (still passes the runaway AABB filter).
    const need = requiredShapeBleedForRects(
      1184,
      529,
      [{ left: -8000, top: 0, width: 100, height: 100 }],
    )
    assert.equal(need, cap)
  })

  it('keeps host layout finite after a capped bleed', () => {
    const docW = 1184
    const docH = 529
    const zoom = 2
    const bleed = requiredShapeBleedForRects(
      docW,
      docH,
      [{ left: -8000, top: -8000, width: 100, height: 100 }],
    )
    const layout = editCanvasBleedLayout({ width: docW, height: docH, zoom, bleed })
    assert.ok(layout.host.width < 1e7)
    assert.ok(layout.host.height < 1e7)
    assert.ok(Number.isFinite(layout.host.width))
    assert.ok(Number.isFinite(layout.card.left))
  })

  it('ignores runaway annotation AABBs when computing bleed', () => {
    const need = requiredShapeBleedForRects(
      1184,
      529,
      [{ left: -1e10, top: -1e10, width: 2e10, height: 2e10 }],
    )
    assert.equal(need, SHAPE_CANVAS_BLEED)
  })

  it('ignores non-finite annotation rects when computing bleed', () => {
    const need = requiredShapeBleedForRects(800, 600, [
      { left: Number.NaN, top: 0, width: 10, height: 10 },
      { left: 0, top: Number.POSITIVE_INFINITY, width: 10, height: 10 },
      { left: 0, top: 0, width: 10, height: 10 },
    ])
    assert.equal(need, SHAPE_CANVAS_BLEED)
  })

  it('still grows bleed for valid overhangs mixed with runaway rects', () => {
    const need = requiredShapeBleedForRects(800, 600, [
      { left: -1e10, top: -1e10, width: 2e10, height: 2e10 },
      { left: -200, top: 0, width: 80, height: 40 },
    ])
    assert.ok(need >= 200)
    assert.ok(need <= maxSafeShapeBleed(800, 600))
  })

  it('classifies the observed multi-million line AABB as runaway', () => {
    const docW = 1184
    const docH = 529
    const bad = {
      left: -16990818086,
      top: -16990807527,
      width: 16990818924,
      height: 16990807880,
    }
    assert.equal(isRunawayAnnotationRect(bad, docW, docH), true)
    assert.ok(annotationRunawaySpan(docW, docH) < Math.abs(bad.width))
  })
})

describe('clampDrawScenePoint', () => {
  it('leaves normal document points unchanged', () => {
    assert.deepEqual(clampDrawScenePoint({ x: 100, y: 50 }, 800, 600), {
      x: 100,
      y: 50,
    })
    assert.deepEqual(clampDrawScenePoint({ x: 0, y: 0 }, 800, 600), { x: 0, y: 0 })
    assert.deepEqual(clampDrawScenePoint({ x: 800, y: 600 }, 800, 600), {
      x: 800,
      y: 600,
    })
  })

  it('allows a modest detach past the document edge', () => {
    const p = clampDrawScenePoint({ x: 800 + ANNOTATION_MAX_DETACH, y: -10 }, 800, 600)
    assert.equal(p.x, 800 + ANNOTATION_MAX_DETACH)
    assert.equal(p.y, -10)
  })

  it('clamps the multi-million getScenePoint blow-up back near the document', () => {
    const p = clampDrawScenePoint(
      { x: -16990818084, y: -16990807525 },
      1184,
      529,
    )
    const margin = ANNOTATION_MAX_DETACH + Math.max(1184, 529)
    assert.equal(p.x, -margin)
    assert.equal(p.y, -margin)
    assert.ok(Math.abs(p.x) < 5000)
    assert.ok(Math.abs(p.y) < 5000)
  })

  it('clamps far positive coordinates as well', () => {
    const p = clampDrawScenePoint({ x: 1e9, y: 1e9 }, 1184, 529)
    const margin = ANNOTATION_MAX_DETACH + Math.max(1184, 529)
    assert.equal(p.x, 1184 + margin)
    assert.equal(p.y, 529 + margin)
  })
})

describe('selection control bleed coverage', () => {
  it('flags CSS transform as forced overflow clip', () => {
    assert.equal(cssTransformForcesOverflowClip('none'), false)
    assert.equal(cssTransformForcesOverflowClip('scale(1)'), true)
    assert.equal(cssTransformForcesOverflowClip('scale(1.5)'), true)
  })

  it('does not overhang the host start edge (centered scrollport clip)', () => {
    // Regression: absolute frame at left/top < 0 is clipped on the start edge
    // of a place-items:center overflow:auto viewport — top handles look cut off.
    for (const zoom of [0.5, 1, 1.25, 2]) {
      const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom })
      assert.equal(frameOverhangsHostStartEdge(layout), false)
      assert.equal(layout.frame.left, 0)
      assert.equal(layout.frame.top, 0)
      assert.equal(hostIncludesControlBleed(layout), true)
    }
  })

  it('covers controls for a shape sitting on the document top edge', () => {
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 1 })
    // User screenshot: shape flush with image top — handles stick into top bleed.
    assert.equal(
      fabricBitmapCoversSceneControls(layout, {
        left: 100,
        top: 0,
        width: 140,
        height: 80,
      }),
      true,
    )
  })

  it('covers controls for a shape sitting on the document bottom edge', () => {
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 1 })
    assert.equal(
      fabricBitmapCoversSceneControls(layout, {
        left: 100,
        top: 600 - 80,
        width: 140,
        height: 80,
      }),
      true,
    )
  })

  it('covers controls for a shape overhanging past every document edge', () => {
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 1 })
    assert.equal(
      fabricBitmapCoversSceneControls(layout, {
        left: -20,
        top: 560,
        width: 200,
        height: 100,
      }),
      true,
    )
    assert.equal(
      fabricBitmapCoversSceneControls(layout, {
        left: 750,
        top: -30,
        width: 80,
        height: 80,
      }),
      true,
    )
  })

  it('does not claim coverage when padding exceeds the bleed', () => {
    const layout = editCanvasBleedLayout({
      width: 200,
      height: 100,
      zoom: 1,
      bleed: 10,
    })
    assert.ok(SELECTION_CONTROL_PADDING > 10)
    assert.equal(
      fabricBitmapCoversSceneControls(layout, {
        left: 0,
        top: 0,
        width: 50,
        height: 50,
      }),
      false,
    )
  })

  it('default bleed cannot cover a tall annotation far above the image', () => {
    // Still intersecting the document; needs more than the default bleed.
    const fixtureLeftHeight = 251
    const tall = {
      left: 420,
      top: -280,
      width: 160,
      height: fixtureLeftHeight * 2,
    }
    assert.equal(sceneRectNearDocument(tall, 800, 600), true)
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 1 })
    assert.equal(layout.bleed, SHAPE_CANVAS_BLEED)
    assert.equal(fabricBitmapCoversSceneControls(layout, tall), false)
  })

  it('grows bleed for an overhang that still touches the document', () => {
    const fixtureLeftHeight = 251
    const tall = {
      left: 420,
      top: -280,
      width: 160,
      height: fixtureLeftHeight * 2,
    }
    const bleed = requiredShapeBleedForRects(800, 600, [tall])
    assert.ok(bleed > SHAPE_CANVAS_BLEED)
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 1, bleed })
    assert.equal(fabricBitmapCoversSceneControls(layout, tall), true)
  })

  it('allows leaving the document but clamps farther than max detach', () => {
    const mild = { left: -(ANNOTATION_MAX_DETACH + 80), top: 100, width: 160, height: 80 }
    // right = -40 → gap 40 ≤ 120
    assert.equal(sceneRectNearDocument(mild, 800, 600), true)
    assert.equal(sceneRectDetachDistance(mild, 800, 600), 40)

    const far = { left: -400, top: 100, width: 160, height: 80 }
    // right = -240 → gap 240 > 120 — live drag clamps to the soft edge + re-bases grab.
    assert.equal(sceneRectNearDocument(far, 800, 600), false)
    const atLimit = clampSceneRectNearDocument(far, 800, 600)
    assert.equal(sceneRectNearDocument(atLimit, 800, 600), true)
    assert.equal(atLimit.width, 160)
    assert.equal(sceneRectDetachDistance(atLimit, 800, 600), ANNOTATION_MAX_DETACH)
  })

  it('requiredShapeBleedForRects stays at the default when shapes are on-document', () => {
    assert.equal(
      requiredShapeBleedForRects(800, 600, [{ left: 100, top: 0, width: 140, height: 80 }]),
      SHAPE_CANVAS_BLEED,
    )
  })

  it('host includes bleed and frame fills the host', () => {
    for (const zoom of [0.5, 1, 1.25, 2]) {
      const layout = editCanvasBleedLayout({ width: 640, height: 360, zoom })
      assert.equal(layout.frame.transform, 'none')
      assert.equal(hostIncludesControlBleed(layout), true)
      assert.equal(frameCoversControlBleed(layout), true)
    }
  })
})

describe('exportCropFromCanvasSize', () => {
  it('crops the centered document out of a bled Fabric canvas', () => {
    assert.deepEqual(exportCropFromCanvasSize(340, 280, 100, 80), {
      left: 120,
      top: 100,
      width: 100,
      height: 80,
    })
  })

  it('returns a zero origin crop when canvas equals the document', () => {
    assert.deepEqual(exportCropFromCanvasSize(200, 150, 200, 150), {
      left: 0,
      top: 0,
      width: 200,
      height: 150,
    })
  })
})

describe('navigatorScrollTarget', () => {
  it('scrolls so the clicked document point moves to the viewport origin', () => {
    const next = navigatorScrollTarget({
      viewX: 0.25,
      viewY: 0.5,
      docLeft: 100,
      docTop: 50,
      docWidth: 400,
      docHeight: 200,
      viewportLeft: 0,
      viewportTop: 0,
      scrollLeft: 10,
      scrollTop: 20,
    })
    assert.equal(next.scrollLeft, 10 + 200)
    assert.equal(next.scrollTop, 20 + 150)
  })

  it('does not use the bled Fabric box — only the document card rect', () => {
    const doc = navigatorScrollTarget({
      viewX: 0,
      viewY: 0,
      docLeft: 40,
      docTop: 40,
      docWidth: 200,
      docHeight: 100,
      viewportLeft: 0,
      viewportTop: 0,
      scrollLeft: 0,
      scrollTop: 0,
    })
    assert.equal(doc.scrollLeft, 40)
    assert.equal(doc.scrollTop, 40)
  })
})

describe('scrollCompensationForBleedDelta', () => {
  it('shifts scroll by bleed growth so the document card stays screen-fixed', () => {
    assert.deepEqual(scrollCompensationForBleedDelta(120, 220, 1), { dx: 100, dy: 100 })
    assert.deepEqual(scrollCompensationForBleedDelta(120, 220, 0.5), { dx: 50, dy: 50 })
  })

  it('is zero when bleed is unchanged', () => {
    assert.deepEqual(scrollCompensationForBleedDelta(160, 160, 1), { dx: 0, dy: 0 })
  })
})

describe('scrollDeltaToRevealSceneRect', () => {
  it('scrolls right when the annotation crosses the right viewport edge', () => {
    const delta = scrollDeltaToRevealSceneRect({
      sceneLeft: 700,
      sceneTop: 100,
      sceneRight: 860,
      sceneBottom: 200,
      bleed: 120,
      zoom: 1,
      scrollLeft: 0,
      scrollTop: 0,
      viewportWidth: 800,
      viewportHeight: 600,
      margin: 24,
    })
    // host x of right edge = 860+120 = 980; view right = 800-24 = 776 → need +204
    assert.equal(delta.dx, 204)
    assert.equal(delta.dy, 0)
  })

  it('scrolls left when the annotation crosses the left viewport edge', () => {
    const delta = scrollDeltaToRevealSceneRect({
      sceneLeft: -40,
      sceneTop: 100,
      sceneRight: 80,
      sceneBottom: 200,
      bleed: 120,
      zoom: 1,
      scrollLeft: 100,
      scrollTop: 0,
      viewportWidth: 800,
      viewportHeight: 600,
      margin: 24,
    })
    // host x of left = -40+120 = 80; view left = 100+24 = 124 → need -44
    assert.equal(delta.dx, -44)
    assert.equal(delta.dy, 0)
  })
})

describe('editHostOverflowsViewport', () => {
  it('detects host overflow while the document card still fits (tall overhang)', () => {
    const tall = {
      left: 420,
      top: -280,
      width: 160,
      height: 502,
    }
    const bleed = requiredShapeBleedForRects(800, 600, [tall])
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 1, bleed })
    const viewport = { width: 1100, height: 900 }
    assert.equal(
      documentCardOverflowsViewport({
        cardWidth: layout.scaler.width,
        cardHeight: layout.scaler.height,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
      }),
      false,
    )
    assert.equal(
      editHostOverflowsViewport({
        hostWidth: layout.host.width,
        hostHeight: layout.host.height,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
      }),
      true,
    )
  })
})

describe('documentCardOverflowsViewport', () => {
  it('is false when the card fits at 100% (even if scrollWidth would include bleed)', () => {
    assert.equal(
      documentCardOverflowsViewport({
        cardWidth: 1184,
        cardHeight: 529,
        viewportWidth: 1400,
        viewportHeight: 800,
      }),
      false,
    )
  })

  it('is true when the card is larger than the viewport', () => {
    assert.equal(
      documentCardOverflowsViewport({
        cardWidth: 1600,
        cardHeight: 900,
        viewportWidth: 1200,
        viewportHeight: 800,
      }),
      true,
    )
  })

  it('ignores inflated scroll metrics from control bleed overhang', () => {
    const cardFits = documentCardOverflowsViewport({
      cardWidth: 800,
      cardHeight: 600,
      viewportWidth: 1000,
      viewportHeight: 800,
    })
    const scrollWouldOverflow = 800 + SHAPE_CANVAS_BLEED * 2 > 1000
    assert.equal(cardFits, false)
    assert.equal(scrollWouldOverflow, true)
  })
})

describe('scrollDeltaToCenterCard', () => {
  it('centers a left-shifted card', () => {
    const delta = scrollDeltaToCenterCard({
      cardLeft: 40,
      cardTop: 100,
      cardWidth: 800,
      cardHeight: 400,
      viewportLeft: 0,
      viewportTop: 0,
      viewportWidth: 1200,
      viewportHeight: 800,
    })
    assert.equal(delta.dx, -160)
    assert.equal(delta.dy, -100)
  })

  it('is zero when the card is already centered', () => {
    const delta = scrollDeltaToCenterCard({
      cardLeft: 200,
      cardTop: 200,
      cardWidth: 800,
      cardHeight: 400,
      viewportLeft: 0,
      viewportTop: 0,
      viewportWidth: 1200,
      viewportHeight: 800,
    })
    assert.equal(delta.dx, 0)
    assert.equal(delta.dy, 0)
  })
})

describe('document card centering', () => {
  it('scroll delta centers an off-center card even when host bleed overflows', () => {
    // Host is larger than a tight viewport, but the document card still fits —
    // centering must target the card, not pin scroll to 0 (top-left).
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 1 })
    assert.ok(layout.host.width > 1000)
    const delta = scrollDeltaToCenterCard({
      cardLeft: 40,
      cardTop: 40,
      cardWidth: layout.scaler.width,
      cardHeight: layout.scaler.height,
      viewportLeft: 0,
      viewportTop: 0,
      viewportWidth: 1000,
      viewportHeight: 800,
    })
    assert.ok(Math.abs(delta.dx - (40 - (1000 - 800) / 2)) < 1e-6)
    assert.ok(Math.abs(delta.dy - (40 - (800 - 600) / 2)) < 1e-6)
  })
})

/**
 * Regressions from the bleed / annotation-drag session:
 * - tall far-above annotation needs dynamic bleed (fixed 120 was not enough)
 * - left-only “pan” from bleed growth without scroll compensation
 * - host overflow must not pin scroll to 0 (image stuck top-left)
 * - detach is allowed but not past ANNOTATION_MAX_DETACH; size is never cropped
 * - drag-back after hitting the soft edge uses clamp + grab re-base (not freeze)
 */
describe('bleed / annotation drag regressions', () => {
  it('does not pin scroll to 0 when a large 100% image makes the host overflow', () => {
    // User report: P&ID at 100% sat in the top-left because centerContent pinned
    // scrollLeft/Top to 0 whenever editHostOverflowsViewport was true.
    const layout = editCanvasBleedLayout({ width: 2400, height: 1600, zoom: 1 })
    const viewport = { width: 1024, height: 700 }
    assert.equal(
      editHostOverflowsViewport({
        hostWidth: layout.host.width,
        hostHeight: layout.host.height,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
      }),
      true,
    )
    // After layout, the card sits at (bleed, bleed) inside the host. With scroll
    // pinned at 0 the card is near the start edge — far from viewport center.
    const cardLeftAtScroll0 = layout.card.left
    const cardTopAtScroll0 = layout.card.top
    const stuck = scrollDeltaToCenterCard({
      cardLeft: cardLeftAtScroll0,
      cardTop: cardTopAtScroll0,
      cardWidth: layout.scaler.width,
      cardHeight: layout.scaler.height,
      viewportLeft: 0,
      viewportTop: 0,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
    })
    // A correct center pass must move scroll (non-zero delta), not leave 0.
    assert.ok(Math.abs(stuck.dx) > 1 || Math.abs(stuck.dy) > 1)
  })

  it('keeps left/right bleed growth scroll-symmetric via compensation', () => {
    // User report: only dragging left appeared to move the image; right felt broken.
    const grow = scrollCompensationForBleedDelta(SHAPE_CANVAS_BLEED, SHAPE_CANVAS_BLEED + 80, 1)
    assert.deepEqual(grow, { dx: 80, dy: 80 })
    const shrink = scrollCompensationForBleedDelta(SHAPE_CANVAS_BLEED + 80, SHAPE_CANVAS_BLEED, 1)
    assert.deepEqual(shrink, { dx: -80, dy: -80 })
  })

  it('treats host-fits vs host-overflow differently for scroll follow', () => {
    // When the host still fits, scroll must stay at 0 (place-items:center).
    // Compensating there shifts the document off-center (user report).
    const small = editCanvasBleedLayout({ width: 400, height: 300, zoom: 1 })
    assert.equal(
      editHostOverflowsViewport({
        hostWidth: small.host.width,
        hostHeight: small.host.height,
        viewportWidth: 1200,
        viewportHeight: 900,
      }),
      false,
    )
    const grown = editCanvasBleedLayout({
      width: 400,
      height: 300,
      zoom: 1,
      bleed: requiredShapeBleedForRects(400, 300, [
        { left: 50, top: -200, width: 100, height: 280 },
      ]),
    })
    assert.ok(grown.bleed > SHAPE_CANVAS_BLEED)
    assert.equal(
      editHostOverflowsViewport({
        hostWidth: grown.host.width,
        hostHeight: grown.host.height,
        viewportWidth: 1200,
        viewportHeight: 900,
      }),
      false,
    )
  })

  it('clamps detach on every side without cropping size (pull-back friendly)', () => {
    const doc = { w: 800, h: 600 }
    const size = { width: 160, height: 80 }
    // Gap must exceed ANNOTATION_MAX_DETACH (120) on the near edge.
    const cases = [
      { left: -400, top: 100, edge: 'left' },
      { left: 1000, top: 100, edge: 'right' },
      { left: 100, top: -400, edge: 'top' },
      { left: 100, top: 800, edge: 'bottom' },
    ] as const
    for (const c of cases) {
      const far = { ...size, left: c.left, top: c.top }
      assert.equal(sceneRectNearDocument(far, doc.w, doc.h), false, c.edge)
      const clamped = clampSceneRectNearDocument(far, doc.w, doc.h)
      assert.equal(clamped.width, size.width, c.edge)
      assert.equal(clamped.height, size.height, c.edge)
      assert.equal(sceneRectNearDocument(clamped, doc.w, doc.h), true, c.edge)
      assert.equal(sceneRectDetachDistance(clamped, doc.w, doc.h), ANNOTATION_MAX_DETACH, c.edge)
    }
  })

  it('allows a fully detached pose that is still within max detach', () => {
    // right = -40 → gap 40; fully off the document but near enough.
    const mild = {
      left: -(ANNOTATION_MAX_DETACH + 80),
      top: 200,
      width: 160,
      height: 80,
    }
    assert.ok(mild.left + mild.width < 0)
    assert.equal(sceneRectNearDocument(mild, 800, 600), true)
    assert.equal(clampSceneRectNearDocument(mild, 800, 600).left, mild.left)
  })

  it('grows bleed past the default for a 2×-height far-above but attached rect', () => {
    // crop-test left red ≈ 251px; test annotation = 2× height, hung high.
    const tall = { left: 420, top: -280, width: 160, height: 502 }
    assert.equal(sceneRectDetachDistance(tall, 800, 600), 0)
    const need = requiredShapeBleedForRects(800, 600, [tall])
    assert.ok(need >= 280 + SELECTION_CONTROL_PADDING)
    const layout = editCanvasBleedLayout({ width: 800, height: 600, zoom: 1, bleed: need })
    assert.equal(fabricBitmapCoversSceneControls(layout, tall), true)
    assert.equal(frameOverhangsHostStartEdge(layout), false)
  })

  it('reveals annotations equally when crossing left or right viewport edges', () => {
    const base = {
      sceneTop: 100,
      sceneBottom: 200,
      bleed: SHAPE_CANVAS_BLEED,
      zoom: 1,
      scrollTop: 0,
      viewportWidth: 800,
      viewportHeight: 600,
      margin: 24,
    }
    const right = scrollDeltaToRevealSceneRect({
      ...base,
      sceneLeft: 700,
      sceneRight: 860,
      scrollLeft: 0,
    })
    const left = scrollDeltaToRevealSceneRect({
      ...base,
      sceneLeft: -40,
      sceneRight: 80,
      scrollLeft: 100,
    })
    assert.ok(right.dx > 0)
    assert.ok(left.dx < 0)
    assert.equal(right.dy, 0)
    assert.equal(left.dy, 0)
  })
})

describe('initialEditChromeState (start editing regression)', () => {
  it('hides the navigator at 100% when the card fits (user report)', () => {
    const state = initialEditChromeState({
      docWidth: 1184,
      docHeight: 529,
      zoom: 1,
      viewportWidth: 1400,
      viewportHeight: 800,
    })
    assert.equal(state.showNavigator, false)
    assert.equal(state.cardFits, true)
  })

  it('still shows the navigator when zoomed past the viewport', () => {
    const state = initialEditChromeState({
      docWidth: 1184,
      docHeight: 529,
      zoom: 2,
      viewportWidth: 1400,
      viewportHeight: 800,
    })
    assert.equal(state.showNavigator, true)
    assert.equal(state.cardFits, false)
  })

  it('flags overflow:hidden as excess clip when bleed exceeds remaining margin', () => {
    const state = initialEditChromeState({
      docWidth: 1184,
      docHeight: 529,
      zoom: 1,
      viewportWidth: 1400,
      viewportHeight: 800,
    })
    assert.equal(state.controlBleedScreen, SHAPE_CANVAS_BLEED)
    assert.ok(state.marginX < state.controlBleedScreen)
    assert.equal(state.overflowHiddenWouldClipControls, true)
  })

  it('requires host-contained bleed so top handles are not start-edge clipped', () => {
    const state = initialEditChromeState({
      docWidth: 1184,
      docHeight: 529,
      zoom: 1,
      viewportWidth: 1400,
      viewportHeight: 800,
    })
    assert.equal(state.frameTransformWouldClipControls, false)
    assert.equal(state.startEdgeOverhangWouldClipControls, false)
    assert.equal(state.hostIncludesBleed, true)
    assert.equal(state.frameCoversBleed, true)
  })

  it('keeps control bleed outside the card for handle hit-testing', () => {
    assert.equal(controlBleedScreenPx(1), SHAPE_CANVAS_BLEED)
    assert.equal(controlBleedScreenPx(0.5), SHAPE_CANVAS_BLEED * 0.5)
    const layout = editCanvasBleedLayout({ width: 400, height: 300, zoom: 1 })
    assert.ok(layout.fabricWidth - 400 === SHAPE_CANVAS_BLEED * 2)
    assert.ok(layout.card.left > 0)
  })
})
