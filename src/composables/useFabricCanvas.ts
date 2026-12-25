import { nextTick, onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'
import {
  ActiveSelection,
  Canvas,
  FabricImage,
  Rect,
  Circle,
  Ellipse,
  Triangle,
  IText,
  Textbox,
  Line,
  Path,
  Polygon,
  filters,
  util,
  type FabricObject,
  type TPointerEvent,
} from 'fabric'
import {
  createAnnotationPinControl,
  pinControlLayoutForZoom,
} from '@/utils/annotationPinControl'
import { brushParamsFromEditor, createAnnotateBrush } from '@/lib/brushes'
import {
  isContinuousAnnotateCreate,
  isCutoutAnnotateLayout,
} from '@/utils/annotateCreateMode'
import { isBrushLayout } from '@/utils/brushLayouts'
import {
  cropFloodFillResult,
  floodFill,
  floodSelectRegion,
  parseCssColorToRgba,
  toleranceToMaxDistance,
} from '@/utils/floodFill'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import { useAnimationStore } from '@/stores/animation'
import { createHistory, type HistoryApi } from '@/composables/useHistory'
import { applyFabricImageFilters } from '@/utils/fabricFilterBackend'
import { isComposeMode, type AnnotateLayout, type ExportFormat, type StickerShape } from '@/types'
import {
  emptyComposeSheetEdit,
  type ComposeSheetEdit,
} from '@/utils/composeEditStack'
import { restoreComposeFilters } from '@/utils/composeEditApply'
import { getFilterPreset, type FilterOp } from '@/utils/filterPresets'
import {
  applyMattingAction,
  imageDataToPngDataUrl,
  imageSourceToImageData,
  type MattingAction,
} from '@/utils/imageMatting'
import { convertImageBlob, decodeToDisplayBlob } from '@/composables/useImageIO'
import type { AdjustRecipe } from '@/utils/adjustApply'
import {
  SHAPE_CANVAS_BLEED,
  clampSceneRectNearDocument,
  editCanvasBleedLayout,
  editHostOverflowsViewport,
  exportCropFromCanvasSize,
  requiredShapeBleedForRects,
  scrollCompensationForBleedDelta,
  selectionControlPaddingDoc,
  selectionControlStyleForZoom,
  editCanvasPaintScale,
  clampDrawScenePoint,
  cssPointerToDocumentScene,
} from '@/utils/editCanvasBleed'
import {
  patchAnnotationFillClipToDocument,
  patchCanvasAnnotationFillClips,
} from '@/utils/annotationDocFillClip'
import { isCommonAnnotateLayout } from '@/utils/commonAnnotateActions'
import { catalogs } from '@/i18n/messages'
import { useLocaleStore } from '@/stores/locale'
import {
  canvasToPngDataUrl,
  extractAndPunchCutout,
  extractAndPunchMaskCutout,
  type CutoutPoint,
  type CutoutRegion,
} from '@/utils/selectionCutout'
import {
  renderPdfWatermarkCropDataUrl,
  renderPdfWatermarkDataUrl,
} from '@/utils/pdfWatermark'
import type { PdfWatermarkRecipe } from '@/utils/pdfLayouts'

export { SHAPE_CANVAS_BLEED }

export type CropShape = 'rect' | 'roundRect' | 'ellipse'

export type StartCropOptions = {
  /** Fixed crop frame size in px. */
  width?: number
  height?: number
  /** Aspect ratio for the crop frame (width / height). */
  ratio?: number | null
  /**
   * When true with width/height, use those dimensions as a free (unlocked) crop
   * instead of a locked size preset.
   */
  free?: boolean
  shape?: CropShape
  cornerRadius?: number
  /** Keep current image pan/zoom when updating the crop frame. */
  preserveImage?: boolean
  /** Frame-scrub re-entry: one fit pass, skip deferred double-rAF refit. */
  quick?: boolean
}

type MainImageSnapshot = {
  left: number
  top: number
  scaleX: number
  scaleY: number
  angle: number
  flipX: boolean
  flipY: boolean
  originX: string
  originY: string
  cropX: number
  cropY: number
  width: number
  height: number
}

type CropSession = {
  active: boolean
  sourceW: number
  sourceH: number
  image: MainImageSnapshot
  frameW: number
  frameH: number
  frameLeft: number
  frameTop: number
  /** Final export size (may differ from frame when using size presets). */
  outputW: number
  outputH: number
  /** Locked aspect (width/height), or null for free crop. */
  aspect: number | null
  /** Size preset: keep outputW/H fixed while the on-image selection can move/resize. */
  fixedOutput: boolean
  /** Size/ratio preset: selection size is locked until the user drags a resize handle. */
  sizeLocked: boolean
}

export interface FabricCanvasApi {
  canvas: Ref<Canvas | null>
  history: HistoryApi
  mount: (el: HTMLCanvasElement) => void
  loadFromUrl: (
    url: string,
    opts?: { isCurrent?: () => boolean },
  ) => Promise<void>
  /**
   * Swap the main bitmap (keep viewport / history). Used for animation frame
   * changes after baking and for playback scrubbing.
   * `light: true` skips canvas JSON history seed (frame scrub).
   */
  replaceMainFromUrl: (
    url: string,
    opts?: { fit?: boolean; history?: boolean; light?: boolean },
  ) => Promise<void>
  /**
   * Lightweight main-image swap for animation playback — no history, no fit,
   * no annotation teardown. Safe to call every frame.
   */
  swapMainForPlayback: (url: string) => Promise<void>
  /**
   * Fast frame scrub: reuse the existing FabricImage.
   * Prefer HTMLCanvasElement / ImageBitmap via drawImage; rgba falls back to putImageData.
   * Same-size frames skip setDimensions / remove+add. Works under crop too.
   */
  swapMainFromPixels: (
    source: CanvasImageSource | Uint8ClampedArray,
    width: number,
    height: number,
  ) => Promise<void>
  /** Apply in-progress crop / flatten annotations (§0) before frame switch or export. */
  commitPendingEdits: (opts?: { history?: boolean }) => Promise<void>
  /** Rasterize live Fabric filters into the main bitmap and clear the filter stack. */
  bakeFiltersIntoMain: () => Promise<boolean>
  /** True when unbaked annotate overlays are on the canvas. */
  hasAnnotationOverlays: () => boolean
  /**
   * Snapshot the live crop pose as a headless adjust recipe (null if not cropping).
   * Used to replay the same crop/rotate onto every animation frame.
   */
  captureAdjustRecipe: () => AdjustRecipe | null
  /** Consume the recipe stashed by the last `applyCrop` (clears the stash). */
  takePendingAdjustRecipe: () => AdjustRecipe | null
  /** True after the user changed crop/rotate/flip/size in the current adjust session. */
  isCropSessionDirty: () => boolean
  /**
   * Drop crop UI without restoring pose / fitView — use before an imminent
   * main-image replace (clean frame switch).
   */
  abortCropSession: () => void
  setInteractive: (enabled: boolean) => void
  fitToView: () => void
  setZoom: (zoom: number, center?: boolean) => void
  applyToolEffects: () => void
  flip: (axis: 'x' | 'y') => void
  rotateBy: (deg: number) => void
  /**
   * Set image angle. While cropping, uses match/free rotate mode (rotate group).
   * Crop pan/handles never call this.
   */
  setAngle: (deg: number, opts?: { history?: boolean; straighten?: boolean }) => void
  /** Start match/free straighten gesture (rotate group); not for crop drag. */
  beginCropStraighten: () => void
  /** End match/free straighten and optionally push history. */
  endCropStraighten: (opts?: { history?: boolean }) => void
  resizeImage: (w: number, h: number) => Promise<void>
  startCrop: (opts?: StartCropOptions) => Promise<void>
  setCropCornerRadius: (radius: number) => void
  applyCrop: () => Promise<void>
  isCropping: () => boolean
  /** Begin a crop image pan (cursor-anchored live snap). */
  beginCropImagePan: () => void
  /** Pan to gesture-start + (dx,dy) doc px with live edge snap + release hysteresis. */
  panMainImageToOffset: (
    dx: number,
    dy: number,
    opts?: { snap?: boolean },
  ) => { pasteboardShift?: { dx: number; dy: number } } | void
  /** End crop image pan and clear snap holds. */
  endCropImagePan: () => void
  /** Begin handle-resize live edge snap holds (`anchor` = handle dir). */
  beginCropHandleSnap: (anchor: string) => { dx: number; dy: number }
  /** End handle-resize snap holds. */
  endCropHandleSnap: () => void
  /** Scale the crop image about the selection center. */
  scaleMainImageBy: (factor: number, opts?: { snap?: boolean }) => void
  /** Set crop selection size. Handle drag pins the opposite edge; other callers re-layout. */
  setCropFrameBox: (
    box: { left: number; top: number; width: number; height: number },
    opts?: {
      fromHandle?: boolean
      relayout?: boolean
      anchor?: string
      origin?: { left: number; top: number; width: number; height: number }
      /** Live edge soft-snap; default true. Ctrl/Cmd callers pass false. */
      snap?: boolean
      /** After Ctrl/Cmd release: acquire immediately if already inside the band. */
      snapReacquire?: boolean
    },
  ) =>
    | {
        held: boolean
        acquired: boolean
        /** Pasteboard grew and content shifted by this many doc px (prepend). */
        pasteboardShift?: { dx: number; dy: number }
      }
    | void
  commitCropFrameBox: (anchor?: string) => void
  /**
   * End image pan/zoom gesture: latch flush edges, recenter hole (A.1).
   * Does not soft-snap geometry (A.6.3).
   */
  snapCropImageToFrame: () => void
  /** Place text; omit `at` to center on the canvas. Prefer click-to-place with `at`. */
  addText: (at?: { x: number; y: number }) => void
  addShape: () => void
  /** Place icon/arrow; omit `at` to center. Prefer click-to-place with `at`. */
  addIcon: (
    kind?: 'star' | 'heart' | 'location' | 'arrow' | 'polygon',
    at?: { x: number; y: number },
  ) => Promise<void>
  /** Place an image sticker; omit `at` to center. Uses current sticker detail defaults. */
  addSticker: (url: string, at?: { x: number; y: number }) => Promise<void>
  /** Apply sticker detail toolbar (opacity / fill / clip shape) to the active sticker. */
  styleActiveSticker: () => void
  /** Corner-sampled remove-color on the active sticker. Returns false if none selected. */
  removeActiveStickerBackground: () => boolean
  /** Drop canvas selection and clear selection-driven detail toolbar. */
  clearAnnotateSelection: () => void
  styleActiveText: (patch: Record<string, unknown>) => void
  styleActiveShape: (patch: Record<string, unknown>) => void
  applyFilter: (
    name: string,
    value?: number | number[],
    opts?: { history?: boolean },
  ) => void
  applyFilterPreset: (ops: FilterOp[], opts?: { history?: boolean }) => void
  applyCommonPreset: (id: string) => void
  /** Bake a 移除-tool action into the main image (PNG). */
  applyMatting: (action: MattingAction) => Promise<boolean>
  /** Bake overlay annotations into the main image (no-op when none). */
  bakeAnnotations: () => Promise<boolean>
  commitFilters: () => void
  clearFilters: () => void
  deleteActive: () => void
  /** True when annotate tool has a selected annotation (not while editing text). */
  hasCopyableAnnotations: () => boolean
  /** True when an in-app annotation clipboard is ready to paste. */
  hasAnnotationClipboard: () => boolean
  /** True while Fabric IText/Textbox is in edit mode. */
  isEditingAnnotationText: () => boolean
  /** Copy selected annotations (annotate tool). Returns false if nothing copied. */
  copyActiveAnnotations: () => Promise<boolean>
  /** Paste near source with a fixed screen-pixel offset. */
  pasteAnnotations: () => Promise<boolean>
  /**
   * Paste a system-clipboard image as a sticker: open 添加, place sticker,
   * switch to select, and select the new sticker.
   */
  pasteClipboardImageAsSticker: (blob: Blob) => Promise<boolean>
  /** Build a white PDF paper and place sheet images (template or free stitch). */
  composePdfSheet: (
    paperW: number,
    paperH: number,
    items: PdfComposeItem[],
    options?: { isCurrent?: () => boolean },
  ) => Promise<void>
  snapshotComposeEdits: () => ComposeSheetEdit
  hasComposeSourceImages: () => boolean
  applyComposeEdits: (edit: ComposeSheetEdit) => Promise<void>
  /** Preview overlay for PDF watermark recipe (non-destructive). */
  setPdfWatermarkOverlay: (
    recipe: PdfWatermarkRecipe,
    opts?: { isCurrent?: () => boolean },
  ) => Promise<void>
  /** Abort in-flight PDF watermark overlays (call on leave compose). */
  invalidatePdfComposeOverlays: () => void
  exportBlob: (mime: ExportFormat, quality?: number) => Promise<Blob>
  getMainImage: () => FabricImage | null
  dispose: () => void
}

export type PdfComposeItem = {
  id: string
  url: string
  left: number
  top: number
  boxW: number
  boxH: number
  angle?: number
  scaleX?: number
  scaleY?: number
  locked?: boolean
}

let cropSession: CropSession | null = null
let cropShape: CropShape = 'rect'
let cropCornerRadius = 32
/** Stashed when `applyCrop` runs so animation flush can replay onto all frames. */
let pendingAdjustRecipe: AdjustRecipe | null = null
/** User mutated crop/rotate in this adjust session (skip all-frame flush when false). */
let cropSessionDirty = false

/** Fabric bitmap hard cap — larger boards blank in Chromium after setDimensions. */
const MAX_PASTEBOARD_EDGE = 8192

/** Paste nudge in window pixels; converted to doc px via `/ zoom` (§E.2 screen px). */
const ANNOTATION_PASTE_OFFSET_SCREEN_PX = 10

type AnnotationClipboard = {
  /** Clones parked at the positions captured by Ctrl+C. */
  templates: FabricObject[]
  /** Pastes since last copy; first paste uses 1× screen offset. */
  pasteCount: number
}

/**
 * Last Fabric getRetinaScaling applied in edit (or 1 in crop).
 * Zoom only changes CSS unless we refresh the backstore to match.
 */
let appliedEditPaintScale = 1

/** Edge soft-snap hold for one axis (no center — that zone covers all travel near cover). */
type CropSnapHold = 'start' | 'end'

/**
 * Persistent edge pins shared by pan + zoom. Survives pointer-up so wheel zoom
 * can keep shrinking toward a side that was snapped while dragging.
 */
let cropEdgeHold: {
  x: CropSnapHold | null
  y: CropSnapHold | null
} = { x: null, y: null }

/**
 * Cursor-anchored image pan (Figma / avnac model):
 * each move places the image at frameCenter + rel + pointerDelta, then snaps.
 */
let cropImagePan: {
  relLeft: number
  relTop: number
} | null = null

/** Live handle-resize edge holds + prior signed gaps (for cross-snap). */
let cropHandleSnap: {
  edgeX: 'w' | 'e' | null
  edgeY: 'n' | 's' | null
  prevX: number | null
  prevY: number | null
  /** Handle being dragged (pins the opposite edge). */
  anchor: string
  /**
   * Opposite edges that were flush/held at pointer-down. Image is frozen and the
   * pin does not move, so these stay lit for the whole drag (clearing cropEdgeHold
   * used to make the pinned side flicker to “unsnapped”).
   */
  pinSnap: { left: boolean; right: boolean; top: boolean; bottom: boolean }
  /**
   * Cached image AABB while the bitmap is frozen mid-handle-drag.
   * Invalidated when cover-scale or pasteboard prepend moves the image.
   */
  imageBounds: {
    left: number
    top: number
    width: number
    height: number
    right: number
    bottom: number
  } | null
} | null = null

/** Cover soft-snap latch while zooming out (cleared when zooming in). */
let cropCoverHold = false

/** Live straighten gesture: remembers pre-rotate pose so match/internal/size can restore base. */
type StraightenSession = {
  mode: 'free' | 'match' | 'internal' | 'size'
  baseAngle: number
  baseLeft: number
  baseTop: number
  baseScaleX: number
  baseScaleY: number
  pivotX: number
  pivotY: number
  /**
   * Pasteboard was pre-sized for the worst-case rotated AABB at gesture start.
   * Live frames skip ensureCropPasteboardCoverage to avoid setDimensions flicker.
   */
  boardReserved: boolean
}
let straightenSession: StraightenSession | null = null

export function useFabricCanvas(containerRef: Ref<HTMLElement | null>): FabricCanvasApi {
  const canvasRef = shallowRef<Canvas | null>(null)
  const workspace = useWorkspaceStore()
  const editor = useEditorStore()
  const pdfConvert = usePdfConvertStore()
  const animation = useAnimationStore()

  /** Document dirty + animation canvas-bake dirty (not reorder/delay metadata). */
  function markEditDirty() {
    workspace.markDirty()
    animation.markCanvasDirty()
  }

  function isInteractiveMode() {
    return workspace.mode === 'edit' || isComposeMode(workspace.mode)
  }
  const locale = useLocaleStore()
  let afterHistoryRestore: (() => void) | null = null
  const history = createHistory(() => canvasRef.value, {
    onRestore: () => afterHistoryRestore?.(),
    onFlags: ({ canUndo, canRedo }) => {
      editor.canUndo = canUndo
      editor.canRedo = canRedo
    },
  })
  let stageResizeObserver: ResizeObserver | null = null
  let stageResizeRaf = 0
  let fitScheduleToken = 0
  /** Bumped when a new crop session starts so an in-flight apply abandons teardown. */
  let cropApplyGeneration = 0
  let applyCropInflight: Promise<void> | null = null
  /** Shared so leave-annotate + startCrop await the same bake. */
  let flattenAnnotationsInflight: Promise<boolean> | null = null
  /**
   * While transforming an annotation, pin `.viewport` scroll. Overflow:auto
   * otherwise edge-autoscrolls under a pressed mouse, which looks like the
   * document card "moved" (often stuck top-left after dragging outward).
   */
  let annotationViewportScrollLock: {
    vp: HTMLElement
    left: number
    top: number
    onScroll: () => void
  } | null = null
  /**
   * Non-selected annotation under the pointer while a draw tool is armed.
   * Painted as a border-only hover chrome (not Fabric selection).
   */
  let annotateHoverTarget: FabricObject | null = null
  /** In-app clipboard for Ctrl+C / Ctrl+V while the annotate tool is active. */
  let annotationClipboard: AnnotationClipboard | null = null
  /** Semi-transparent sticker that follows the pointer until click / cancel. */
  let stickerGhost: FabricImage | null = null
  let stickerGhostUrl = ''
  /** In-progress two-point shape/line while dragging; removed on Esc / right-click. */
  let draftAnnotateObject: FabricObject | null = null

  function isCropping() {
    return Boolean(cropSession?.active)
  }

  type OverlayObject = FabricObject & {
    ttMain?: boolean
    ttGhost?: boolean
    ttSticker?: boolean
    /** PDF watermark preview overlay — not an annotation, never baked on flatten. */
    ttWatermark?: boolean
    /** Which detail toolbar this annotation maps to (survives undo). */
    ttAnnotateKind?: AnnotateLayout
    /** Brush/fill color for image-backed strokes (survives select). */
    ttBrushColor?: string
  }

  function watermarkObjects() {
    const canvas = canvasRef.value
    if (!canvas) return [] as OverlayObject[]
    return canvas.getObjects().filter((obj) => Boolean((obj as OverlayObject).ttWatermark)) as OverlayObject[]
  }

  function annotationObjects() {
    const canvas = canvasRef.value
    if (!canvas) return [] as FabricObject[]
    return canvas.getObjects().filter((obj) => {
      const o = obj as OverlayObject & { ttPdfSourceId?: string }
      return !o.ttMain && !o.ttGhost && !o.ttWatermark && !o.ttPdfSourceId
    })
  }

  function pdfSourceImages() {
    const canvas = canvasRef.value
    if (!canvas) return [] as FabricImage[]
    return canvas.getObjects().filter((obj): obj is FabricImage => {
      return obj instanceof FabricImage && Boolean((obj as { ttPdfSourceId?: string }).ttPdfSourceId)
    })
  }

  function composeFilterTargets(): FabricImage[] {
    if (isComposeMode(workspace.mode)) {
      const sources = pdfSourceImages()
      if (sources.length) return sources
    }
    const main = getMainImage()
    return main ? [main] : []
  }

  function clearStickerGhost() {
    const canvas = canvasRef.value
    if (stickerGhost && canvas) {
      canvas.remove(stickerGhost)
      canvas.requestRenderAll()
    }
    stickerGhost = null
    stickerGhostUrl = ''
  }

  async function ensureStickerGhost(url: string) {
    const canvas = canvasRef.value
    if (!canvas || !url) {
      clearStickerGhost()
      return
    }
    if (stickerGhost && stickerGhostUrl === url) {
      applyStickerAppearance(stickerGhost as StickerObject)
      canvas.requestRenderAll()
      return
    }
    clearStickerGhost()
    const img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' })
    // Layout may have changed while loading.
    if (editor.activeTool !== 'annotate' || editor.annotateLayout !== 'sticker') {
      return
    }
    if (editor.stickerPalette.find((s) => s.id === editor.activeStickerId)?.url !== url) {
      return
    }
    const maxW = Math.min(240, canvas.getWidth() * 0.4)
    img.set({
      originX: 'center',
      originY: 'center',
      selectable: false,
      evented: false,
      excludeFromExport: true,
      // Stay hidden until the pointer actually moves over the canvas —
      // otherwise the ghost parks at (0,0) as soon as the tool is armed.
      visible: false,
    })
    if ((img.width ?? 0) > maxW) img.scaleToWidth(maxW)
    const ghost = img as StickerObject & OverlayObject
    ghost.ttGhost = true
    ghost.ttSticker = true
    // Follow cursor at real opacity (no extra fade — that fights the opacity slider).
    applyStickerAppearance(ghost)
    canvas.add(ghost)
    stickerGhost = ghost
    stickerGhostUrl = url
    canvas.requestRenderAll()
  }

  function moveStickerGhost(x: number, y: number) {
    if (!stickerGhost) return
    stickerGhost.set({ left: x, top: y, visible: true })
    stickerGhost.setCoords()
    canvasRef.value?.requestRenderAll()
  }

  function hideStickerGhost() {
    if (!stickerGhost || !stickerGhost.visible) return
    stickerGhost.set({ visible: false })
    canvasRef.value?.requestRenderAll()
  }

  /**
   * After placing a text box: enter Fabric edit mode. Continuous-create
   * “finished” only when editing exits (see finishTextAnnotationEdit).
   */
  let suppressTextCreateUntilMouseUp = false

  function beginCreatedTextEdit(text: Textbox | IText) {
    const canvas = canvasRef.value
    if (!canvas) return
    text.set({ selectable: true, evented: true })
    canvas.setActiveObject(text)
    syncSelectionDetail()
    // mouse:up is still settling — enter edit on the next frame.
    requestAnimationFrame(() => {
      if (!canvasRef.value || !canvas.getObjects().includes(text)) return
      if (typeof text.enterEditing === 'function') {
        text.enterEditing()
        text.selectAll()
      }
      canvas.requestRenderAll()
    })
  }

  function finishTextAnnotationEdit(text: FabricObject) {
    const canvas = canvasRef.value
    if (!canvas || !canvas.getObjects().includes(text)) return
    const box = text as Textbox | IText
    const raw = String(box.text ?? '')
      .replace(/\u200b/g, '')
      .trim()
    // Empty after edit → drop the annotation (placement was not committed).
    if (!raw) {
      canvas.remove(text)
      editor.selectedDetailLayout = null
      canvas.discardActiveObject()
      if (!isCropping()) refreshShapeBleed({ allowShrink: true })
      canvas.requestRenderAll()
      return
    }
    // Still on continuous-create text: seal so the next drag can place another.
    if (
      isAnnotateToolActive() &&
      isContinuousAnnotateCreate(editor.annotateLayout) &&
      editor.annotateLayout === 'text'
    ) {
      sealCreatedAnnotation(text)
      editor.selectedDetailLayout = null
    }
    if (!isCropping()) refreshShapeBleed({ allowShrink: true })
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
  }

  /** Esc / right-click: abort draft create tool and return to select. */
  function returnToAnnotateSelect() {
    const canvas = canvasRef.value
    const editing = canvas?.getActiveObject() as
      | (Textbox & { isEditing?: boolean; exitEditing?: () => void })
      | undefined
    if (editing?.isEditing && typeof editing.exitEditing === 'function') {
      editing.exitEditing()
    }
    clearStickerGhost()
    clearAnnotateHoverHighlight()
    editor.endStickerEdit()
    if (draftAnnotateObject && canvas) {
      canvas.remove(draftAnnotateObject)
      draftAnnotateObject = null
    }
    // Drop selection chrome from the just-created (or yielded) object —
    // Esc/right-click means “back to select tool”, not “keep it selected”.
    clearAnnotateSelection()
    if (canvas) {
      canvas.isDrawingMode = false
      canvas.requestRenderAll()
    }
    editor.setAnnotateLayout('select')
  }

  function onAnnotateCreateContextMenu(e: Event) {
    if (!isAnnotateCreateArmed()) return
    e.preventDefault()
    returnToAnnotateSelect()
  }

  function onAnnotateCreateKeydown(e: KeyboardEvent) {
    if (!isAnnotateCreateArmed()) return
    if (e.key !== 'Escape') return
    // While editing text: Esc ends the edit (then seal) — not the whole tool.
    if (isEditingAnnotationText()) {
      const active = canvasRef.value?.getActiveObject() as
        | (Textbox & { exitEditing?: () => void })
        | undefined
      if (active && typeof active.exitEditing === 'function') {
        e.preventDefault()
        active.exitEditing()
      }
      return
    }
    e.preventDefault()
    returnToAnnotateSelect()
  }

  function isAnnotateCreateRightClick(ev: Event) {
    const e = ev as MouseEvent
    return e.button === 2 || e.button === 3
  }

  /**
   * Bake overlay annotations into the main image (§0 leave-add = apply).
   * Crop only moves the main bitmap; unbaked overlays drift off the hole.
   */
  async function flattenAnnotationsIntoMain(opts?: { history?: boolean }) {
    // Await in-flight bake/flatten, then run our own pass (don't reuse bake's result).
    if (flattenAnnotationsInflight) await flattenAnnotationsInflight

    flattenAnnotationsInflight = (async () => {
      const canvas = canvasRef.value
      const img = getMainImage()
      if (!canvas || !img || isCropping()) return false
      if (annotationObjects().length === 0) return false

      const docW = Math.max(
        1,
        Math.round(workspace.meta?.width || workspace.canvasWidth || canvas.getWidth()),
      )
      const docH = Math.max(
        1,
        Math.round(workspace.meta?.height || workspace.canvasHeight || canvas.getHeight()),
      )

      canvas.discardActiveObject()
      // Keep watermark out of the baked bitmap; restore after flatten.
      const marks = watermarkObjects()
      for (const mark of marks) mark.set({ visible: false })
      canvas.requestRenderAll()

      const crop = exportCropFromCanvasSize(
        canvas.getWidth(),
        canvas.getHeight(),
        docW,
        docH,
      )
      const dataUrl = canvas.toDataURL({
        format: 'png',
        multiplier: 1,
        left: crop.left,
        top: crop.top,
        width: crop.width,
        height: crop.height,
        enableRetinaScaling: false,
      })

      const next = await FabricImage.fromURL(dataUrl)
      ;(next as FabricObject & { ttMain?: boolean }).ttMain = true
      lockMainImage(next)
      next.set({
        originX: 'left',
        originY: 'top',
        left: 0,
        top: 0,
        scaleX: 1,
        scaleY: 1,
      })

      canvas.getObjects().slice().forEach((obj) => {
        if ((obj as OverlayObject).ttWatermark) return
        canvas.remove(obj)
      })
      workspace.setShapeBleed(SHAPE_CANVAS_BLEED)
      syncDocumentSize(docW, docH)
      canvas.add(next)
      canvas.sendObjectToBack(next)
      for (const mark of marks) {
        mark.set({ visible: true })
        canvas.bringObjectToFront(mark)
      }
      workspace.updateMeta({ width: docW, height: docH })
      canvas.requestRenderAll()
      // Overlays are pixels now — in-app annotation clipboard is stale.
      annotationClipboard = null

      if (opts?.history !== false) {
        history.push()
        markEditDirty()
      }
      return true
    })().finally(() => {
      flattenAnnotationsInflight = null
    })

    return flattenAnnotationsInflight
  }

  /**
   * Pin control: rasterize the selected annotation(s) into the main image and
   * remove them as selectable overlays (pixels only — no longer selectable).
   */
  async function bakeAnnotationIntoMain(target: FabricObject) {
    if (flattenAnnotationsInflight) await flattenAnnotationsInflight

    flattenAnnotationsInflight = (async () => {
      const canvas = canvasRef.value
      const main = getMainImage()
      if (!canvas || !main || isCropping()) return false
      // Target may have been removed while waiting on another bake/flatten.
      if (!canvas.getObjects().includes(target) && !(target instanceof ActiveSelection)) {
        return false
      }

      const candidates =
        target instanceof ActiveSelection ? target.getObjects() : [target]
      const toBake = candidates.filter((o) => {
        const tag = o as OverlayObject
        return Boolean(o) && !tag.ttMain && !tag.ttGhost && canvas.getObjects().includes(o)
      })
      if (toBake.length === 0) return false

      const bakeSet = new Set(toBake)
      const hidden: FabricObject[] = []
      for (const obj of annotationObjects()) {
        if (bakeSet.has(obj)) continue
        if (obj.visible === false) continue
        obj.set({ visible: false })
        hidden.push(obj)
      }

      canvas.discardActiveObject()
      clearAnnotateHoverHighlight()
      canvas.requestRenderAll()

      const restoreHidden = () => {
        for (const obj of hidden) obj.set({ visible: true })
      }

      try {
        const docW = Math.max(
          1,
          Math.round(workspace.meta?.width || workspace.canvasWidth || canvas.getWidth()),
        )
        const docH = Math.max(
          1,
          Math.round(workspace.meta?.height || workspace.canvasHeight || canvas.getHeight()),
        )
        const crop = exportCropFromCanvasSize(
          canvas.getWidth(),
          canvas.getHeight(),
          docW,
          docH,
        )
        const dataUrl = canvas.toDataURL({
          format: 'png',
          multiplier: 1,
          left: crop.left,
          top: crop.top,
          width: crop.width,
          height: crop.height,
          enableRetinaScaling: false,
        })

        const next = await FabricImage.fromURL(dataUrl)
        ;(next as FabricObject & { ttMain?: boolean }).ttMain = true
        lockMainImage(next)
        next.set({
          originX: 'left',
          originY: 'top',
          left: 0,
          top: 0,
          scaleX: 1,
          scaleY: 1,
        })

        canvas.remove(main)
        for (const obj of toBake) canvas.remove(obj)
        canvas.add(next)
        canvas.sendObjectToBack(next)
        restoreHidden()

        // Allow bleed to shrink after removing overhanging overlays.
        if (!isCropping()) refreshShapeBleed({ allowShrink: true })
        history.push()
        markEditDirty()
        workspace.bumpContentRevision()
        canvas.requestRenderAll()
        return true
      } catch (err) {
        restoreHidden()
        canvas.requestRenderAll()
        console.warn('[tututool] bake annotation failed', err)
        return false
      }
    })().finally(() => {
      flattenAnnotationsInflight = null
    })

    return flattenAnnotationsInflight
  }

  function snapshotMainImage(img: FabricImage): MainImageSnapshot {
    return {
      left: img.left || 0,
      top: img.top || 0,
      scaleX: img.scaleX || 1,
      scaleY: img.scaleY || 1,
      angle: img.angle || 0,
      flipX: Boolean(img.flipX),
      flipY: Boolean(img.flipY),
      originX: String(img.originX || 'left'),
      originY: String(img.originY || 'top'),
      cropX: img.cropX || 0,
      cropY: img.cropY || 0,
      width: img.width || 1,
      height: img.height || 1,
    }
  }

  function paintRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2))
    ctx.beginPath()
    ctx.moveTo(x + radius, y)
    ctx.arcTo(x + w, y, x + w, y + h, radius)
    ctx.arcTo(x + w, y + h, x, y + h, radius)
    ctx.arcTo(x, y + h, x, y, radius)
    ctx.arcTo(x, y, x + w, y, radius)
    ctx.closePath()
  }

  /**
   * Nearest-neighbor for the active scale mode:
   * - crop: cropScaleMode (preview = apply result)
   * - edit/view: viewScaleMode (display only; Fabric must resample, not only CSS)
   */
  function usesNearestScale() {
    if (workspace.cropping) return workspace.cropScaleMode === 'nearest'
    return workspace.viewScaleMode === 'nearest'
  }

  /** Crop apply/export resampling — always cropScaleMode (not view display mode). */
  function cropUsesNearestScale() {
    return workspace.cropScaleMode === 'nearest'
  }

  function applyCtxImageSmoothing(ctx: CanvasRenderingContext2D, smooth: boolean) {
    ctx.imageSmoothingEnabled = smooth
    if (smooth && 'imageSmoothingQuality' in ctx) {
      ;(ctx as CanvasRenderingContext2D & { imageSmoothingQuality?: string }).imageSmoothingQuality =
        'high'
    }
  }

  /**
   * Keep Fabric image + canvas resample mode in sync with crop/view scale mode.
   * Edit mode paints at paintScale≈zoom×DPR; without nearest on that draw,
   * CSS `image-rendering: pixelated` alone does nothing (buffer already soft).
   */
  function syncScaleRendering() {
    const canvas = canvasRef.value
    const smooth = !usesNearestScale()
    if (canvas) {
      for (const obj of canvas.getObjects()) {
        if (!(obj instanceof FabricImage)) continue
        if (obj.imageSmoothing !== smooth) {
          obj.set({ imageSmoothing: smooth })
          obj.set('dirty', true)
        }
      }
      if (canvas.imageSmoothingEnabled !== smooth) {
        canvas.imageSmoothingEnabled = smooth
      }
      canvas.requestRenderAll()
    }
  }

  function maskDataUrl(
    sourceUrl: string,
    width: number,
    height: number,
    shape: CropShape,
    radius: number,
  ) {
    return new Promise<string>((resolve, reject) => {
      const image = new Image()
      image.onload = () => {
        const off = document.createElement('canvas')
        off.width = width
        off.height = height
        const ctx = off.getContext('2d')
        if (!ctx) {
          reject(new Error('2d context unavailable'))
          return
        }
        applyCtxImageSmoothing(ctx, !cropUsesNearestScale())
        ctx.drawImage(image, 0, 0, width, height)
        ctx.globalCompositeOperation = 'destination-in'
        ctx.fillStyle = '#000'
        if (shape === 'ellipse') {
          ctx.beginPath()
          ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2)
          ctx.closePath()
          ctx.fill()
        } else {
          paintRoundedRect(ctx, 0, 0, width, height, radius)
          ctx.fill()
        }
        resolve(off.toDataURL('image/png'))
      }
      image.onerror = () => reject(new Error('failed to mask crop'))
      image.src = sourceUrl
    })
  }

  function scaleDataUrl(sourceUrl: string, outW: number, outH: number) {
    return new Promise<string>((resolve, reject) => {
      const image = new Image()
      image.onload = () => {
        const off = document.createElement('canvas')
        off.width = outW
        off.height = outH
        const ctx = off.getContext('2d')
        if (!ctx) {
          reject(new Error('2d context unavailable'))
          return
        }
        applyCtxImageSmoothing(ctx, !cropUsesNearestScale())
        ctx.drawImage(image, 0, 0, outW, outH)
        resolve(off.toDataURL('image/png'))
      }
      image.onerror = () => reject(new Error('failed to scale image'))
      image.src = sourceUrl
    })
  }

  /** True if a data-URL PNG has any opaque (or nearly opaque) pixel. */
  function dataUrlHasOpaquePixels(sourceUrl: string): Promise<boolean> {
    return new Promise((resolve) => {
      const image = new Image()
      image.onload = () => {
        const w = Math.max(1, image.naturalWidth || image.width)
        const h = Math.max(1, image.naturalHeight || image.height)
        const off = document.createElement('canvas')
        off.width = w
        off.height = h
        const ctx = off.getContext('2d')
        if (!ctx) {
          resolve(false)
          return
        }
        ctx.drawImage(image, 0, 0)
        const step = Math.max(1, Math.floor(Math.min(w, h) / 32))
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            if (ctx.getImageData(x, y, 1, 1).data[3] > 8) {
              resolve(true)
              return
            }
          }
        }
        resolve(false)
      }
      image.onerror = () => resolve(false)
      image.src = sourceUrl
    })
  }

  /**
   * Rasterize the crop hole from the live pasteboard.
   * Prefer a full-canvas export + CPU crop over Fabric's clipped toDataURL path,
   * which can yield an empty bitmap after shape / pasteboard churn.
   */
  function exportCropHoleCanvas(
    canvas: Canvas,
    left: number,
    top: number,
    width: number,
    height: number,
  ): HTMLCanvasElement {
    const full = canvas.toCanvasElement(1)
    const scaleX = full.width / Math.max(1, canvas.getWidth())
    const scaleY = full.height / Math.max(1, canvas.getHeight())
    const sx = left * scaleX
    const sy = top * scaleY
    const sw = Math.max(1, width * scaleX)
    const sh = Math.max(1, height * scaleY)
    const off = document.createElement('canvas')
    off.width = Math.max(1, Math.round(width))
    off.height = Math.max(1, Math.round(height))
    const ctx = off.getContext('2d')
    if (ctx) {
      applyCtxImageSmoothing(ctx, !cropUsesNearestScale())
      ctx.drawImage(full, sx, sy, sw, sh, 0, 0, off.width, off.height)
    }
    return off
  }

  /** Capture the active crop hole (not the larger pasteboard) as a PNG data URL. */
  async function captureCropSelectionDataUrl() {
    const canvas = canvasRef.value
    const session = cropSession
    if (!canvas || !session?.active) return null
    const width = Math.max(1, Math.round(session.frameW))
    const height = Math.max(1, Math.round(session.frameH))
    const left = session.frameLeft
    const top = session.frameTop
    const outW = Math.max(1, Math.round(session.outputW))
    const outH = Math.max(1, Math.round(session.outputH))
    const shape = cropShape
    const radius = Math.min(cropCornerRadius, width / 2, height / 2)

    // Flush any pending Fabric render before reading pixels.
    canvas.requestRenderAll()

    let dataUrl = exportCropHoleCanvas(canvas, left, top, width, height).toDataURL(
      'image/png',
    )
    // Fallback: Fabric clipped toDataURL (logical crop box).
    if (!(await dataUrlHasOpaquePixels(dataUrl))) {
      dataUrl = canvas.toDataURL({
        format: 'png',
        multiplier: 1,
        left,
        top,
        width,
        height,
        enableRetinaScaling: false,
      })
    }
    if (!(await dataUrlHasOpaquePixels(dataUrl))) {
      return null
    }
    if (shape !== 'rect') {
      dataUrl = await maskDataUrl(dataUrl, width, height, shape, radius)
      if (!(await dataUrlHasOpaquePixels(dataUrl))) {
        return null
      }
    }
    if (outW !== width || outH !== height) {
      dataUrl = await scaleDataUrl(dataUrl, outW, outH)
    }
    return { dataUrl, outW, outH }
  }

  /** Keep hole on integer doc px so CSS scale(zoom) stays locked to the Fabric bitmap. */
  function quantizeSessionFrame() {
    const session = cropSession
    if (!session?.active) return
    session.frameLeft = Math.round(session.frameLeft)
    session.frameTop = Math.round(session.frameTop)
    session.frameW = Math.max(1, Math.round(session.frameW))
    session.frameH = Math.max(1, Math.round(session.frameH))
  }

  function syncCropFrameToWorkspace(opts?: { meta?: boolean }) {
    const session = cropSession
    if (!session?.active) return
    quantizeSessionFrame()
    workspace.setCropFrame({
      left: session.frameLeft,
      top: session.frameTop,
      width: session.frameW,
      height: session.frameH,
    })
    // Live handle/angle frames skip meta — AdjustPanel width/height inputs
    // re-rendering every pointermove was a major hitch source.
    if (opts?.meta === false) return
    workspace.updateMeta({ width: session.outputW, height: session.outputH })
    workspace.setCropIsFree(!session.sizeLocked)
  }

  function clampCropFrame(
    _left: number,
    _top: number,
    width: number,
    height: number,
    aspect: number | null,
  ) {
    // Selection owns the canvas — do not clamp to the current canvas size
    // (that would freeze free-crop resize at the previous frame).
    // Cap to pasteboard max so the hole never outgrows the board (A.2).
    const maxEdge = MAX_PASTEBOARD_EDGE
    let w = Math.max(8, Math.round(width))
    let h = Math.max(8, Math.round(height))
    if (aspect && aspect > 0) {
      if (w / h > aspect) w = Math.max(8, Math.round(h * aspect))
      else h = Math.max(8, Math.round(w / aspect))
    }
    w = Math.min(w, maxEdge)
    h = Math.min(h, maxEdge)
    if (aspect && aspect > 0) {
      if (w / aspect > h) w = Math.max(8, Math.round(h * aspect))
      else h = Math.max(8, Math.round(w / aspect))
      w = Math.min(w, maxEdge)
      h = Math.min(h, maxEdge)
    }
    return { left: 0, top: 0, width: w, height: h }
  }

  function fitAspectInSource(srcW: number, srcH: number, ratio: number) {
    let width = srcW
    let height = width / ratio
    if (height > srcH) {
      height = srcH
      width = height * ratio
    }
    width = Math.max(1, Math.round(width))
    height = Math.max(1, Math.round(height))
    return {
      left: Math.round((srcW - width) / 2),
      top: Math.round((srcH - height) / 2),
      width,
      height,
    }
  }

  /** Unscaled drawable size (Fabric width/height — what scaleX/Y multiply). */
  /**
   * Bitmap pixel size for cover / crop math.
   * Prefer the live element — after filters, Fabric `width`/`height` can stay at
   * the pre-filter logical size while `_element` is smaller (or only partially
   * painted). Using the stale logical size makes cover scale = 1 and leaves the
   * image sitting in the top-left of an oversized crop frame.
   */
  function imageSourceSize(img: FabricImage) {
    const el = img.getElement?.() as
      | HTMLImageElement
      | HTMLCanvasElement
      | ImageBitmap
      | undefined
    let elW = 0
    let elH = 0
    if (el) {
      if (el instanceof HTMLImageElement) {
        elW = el.naturalWidth || el.width || 0
        elH = el.naturalHeight || el.height || 0
      } else if (el instanceof HTMLCanvasElement) {
        elW = el.width || 0
        elH = el.height || 0
      } else if (typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap) {
        elW = el.width || 0
        elH = el.height || 0
      }
    }
    if (elW > 0 && elH > 0) {
      return { width: Math.max(1, elW), height: Math.max(1, elH) }
    }
    return {
      width: Math.max(1, img.width || 1),
      height: Math.max(1, img.height || 1),
    }
  }

  /** Keep Fabric logical size aligned with the drawable bitmap (crop/cover depend on it). */
  function syncMainImageSizeFromElement(img: FabricImage) {
    const { width, height } = imageSourceSize(img)
    const curW = Math.round(img.width || 0)
    const curH = Math.round(img.height || 0)
    if (curW === width && curH === height) return false
    img.set({ width, height })
    img.setCoords()
    return true
  }

  function coverImageToFrame(
    img: FabricImage,
    frameLeft: number,
    frameTop: number,
    frameW: number,
    frameH: number,
  ) {
    const sx = img.scaleX || 1
    const sy = img.scaleY || 1
    const signX = sx < 0 ? -1 : 1
    const signY = sy < 0 ? -1 : 1
    const cx = frameLeft + frameW / 2
    const cy = frameTop + frameH / 2
    // Keep angle/flip; scale must account for rotation (match/internal cover).
    img.set({
      originX: 'center',
      originY: 'center',
      left: cx,
      top: cy,
    })
    // Exact cover — a 1.002 pad fought soft-snap and left half-pixel seams under CSS scale.
    const scale = minCenteredCoverScale(img, frameW, frameH)
    img.set({
      scaleX: signX * scale,
      scaleY: signY * scale,
      left: cx,
      top: cy,
    })
  }

  /** Map a canvas delta into the image's local (unscaled, unrotated) axes. */
  function canvasDeltaToImageLocal(img: FabricImage, dx: number, dy: number) {
    const rad = ((img.angle || 0) * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    // Inverse of Fabric rotate: x' = c·x − s·y, y' = s·x + c·y
    let lx = dx * cos + dy * sin
    let ly = -dx * sin + dy * cos
    if (img.flipX) lx = -lx
    if (img.flipY) ly = -ly
    return { lx, ly }
  }

  function cropFrameCorners(
    frameLeft: number,
    frameTop: number,
    frameW: number,
    frameH: number,
  ): Array<[number, number]> {
    return [
      [frameLeft, frameTop],
      [frameLeft + frameW, frameTop],
      [frameLeft + frameW, frameTop + frameH],
      [frameLeft, frameTop + frameH],
    ]
  }

  /**
   * Minimum uniform absolute scale so the axis-aligned crop sits inside the
   * rotated image (OBB containment). AABB-based cover is wrong when angled —
   * it underestimates scale and leaves crop corners in empty pasteboard.
   * Assumes scale is applied about the image center (left/top stay put).
   */
  function minCoverScale(img: FabricImage, frameW: number, frameH: number) {
    const session = cropSession
    const frameLeft = session?.active ? session.frameLeft : 0
    const frameTop = session?.active ? session.frameTop : 0
    return minAbsoluteCoverScale(img, frameLeft, frameTop, frameW, frameH)
  }

  function minAbsoluteCoverScale(
    img: FabricImage,
    frameLeft: number,
    frameTop: number,
    frameW: number,
    frameH: number,
  ) {
    const { width: iw, height: ih } = imageSourceSize(img)
    if (img.originX !== 'center' || img.originY !== 'center') {
      const c = img.getCenterPoint()
      img.set({ originX: 'center', originY: 'center', left: c.x, top: c.y })
    }
    const cx = img.left || 0
    const cy = img.top || 0
    let need = 0
    for (const [wx, wy] of cropFrameCorners(frameLeft, frameTop, frameW, frameH)) {
      const { lx, ly } = canvasDeltaToImageLocal(img, wx - cx, wy - cy)
      need = Math.max(need, (2 * Math.abs(lx)) / iw, (2 * Math.abs(ly)) / ih)
    }
    return Math.max(need, 1e-6)
  }

  /**
   * Cover scale when image center == crop center (match-rotate model).
   * Closed form — stable under pasteboard relayout, no runaway feedback.
   */
  function minCenteredCoverScale(img: FabricImage, frameW: number, frameH: number) {
    const { width: iw, height: ih } = imageSourceSize(img)
    const rad = ((img.angle || 0) * Math.PI) / 180
    const c = Math.abs(Math.cos(rad))
    const s = Math.abs(Math.sin(rad))
    return Math.max((frameW * c + frameH * s) / iw, (frameW * s + frameH * c) / ih)
  }

  /**
   * Contain scale when image center == crop center (internal-rotate model).
   * Largest uniform scale so the full rotated image stays inside the crop.
   */
  function maxCenteredContainScale(img: FabricImage, frameW: number, frameH: number) {
    const { width: iw, height: ih } = imageSourceSize(img)
    const rad = ((img.angle || 0) * Math.PI) / 180
    const c = Math.abs(Math.cos(rad))
    const s = Math.abs(Math.sin(rad))
    const denomW = iw * c + ih * s
    const denomH = iw * s + ih * c
    return Math.min(frameW / Math.max(denomW, 1e-6), frameH / Math.max(denomH, 1e-6))
  }

  /** Smallest frame that contains the image AABB, optionally locked to an aspect. */
  function frameSizeContainingImage(img: FabricImage, aspect: number | null) {
    img.setCoords()
    const bound = img.getBoundingRect()
    let width = Math.max(8, Math.ceil(bound.width))
    let height = Math.max(8, Math.ceil(bound.height))
    if (aspect && aspect > 0) {
      if (width / height > aspect) height = Math.max(8, Math.ceil(width / aspect))
      else width = Math.max(8, Math.ceil(height * aspect))
    }
    width = Math.min(width, MAX_PASTEBOARD_EDGE)
    height = Math.min(height, MAX_PASTEBOARD_EDGE)
    if (aspect && aspect > 0) {
      if (width / aspect > height) width = Math.max(8, Math.round(height * aspect))
      else height = Math.max(8, Math.round(width / aspect))
      width = Math.min(width, MAX_PASTEBOARD_EDGE)
      height = Math.min(height, MAX_PASTEBOARD_EDGE)
    }
    return { width, height }
  }

  /**
   * Max crop-frame size in doc px so the hole stays on-stage at the current view
   * zoom. Size-mode grows the frame with the image; without this cap a pre-zoomed
   * bitmap makes the hole spill the viewport mid-gesture (zoom is frozen live).
   */
  function maxSizeModeFrameOnStage() {
    const box = containerRef.value
    const z = Math.max(workspace.zoom, 0.05)
    if (!box) {
      return { width: MAX_PASTEBOARD_EDGE, height: MAX_PASTEBOARD_EDGE }
    }
    const pad = 72
    // Slightly looser than idle fit (0.75) so mid-drag doesn't over-shrink.
    const fill = 0.9
    const availW = Math.max(120, box.clientWidth - pad)
    const availH = Math.max(120, box.clientHeight - pad)
    return {
      width: Math.max(8, Math.floor((availW * fill) / z)),
      height: Math.max(8, Math.floor((availH * fill) / z)),
    }
  }

  /**
   * Size-mode: if the containing frame would exceed the stage, shrink the image
   * uniformly and rewrite the frame about its center. Returns the scale factor
   * applied to the current abs scale (1 = unchanged).
   */
  function fitSizeModeScaleToStage(
    img: FabricImage,
    session: NonNullable<typeof cropSession>,
    absScaleX: number,
    absScaleY: number,
    angle: number,
  ) {
    const signX = absScaleX < 0 ? -1 : 1
    const signY = absScaleY < 0 ? -1 : 1
    let ax = Math.abs(absScaleX)
    let ay = Math.abs(absScaleY)
    const cx = session.frameLeft + session.frameW / 2
    const cy = session.frameTop + session.frameH / 2
    const aspect = session.sizeLocked ? session.aspect : null

    img.set({
      originX: 'center',
      originY: 'center',
      left: cx,
      top: cy,
      angle,
      scaleX: signX * ax,
      scaleY: signY * ay,
    })
    let sized = frameSizeContainingImage(img, aspect)
    const maxF = maxSizeModeFrameOnStage()
    const fit = Math.min(
      1,
      maxF.width / Math.max(1, sized.width),
      maxF.height / Math.max(1, sized.height),
    )
    if (fit < 1 - 1e-9) {
      ax *= fit
      ay *= fit
      img.set({
        scaleX: signX * ax,
        scaleY: signY * ay,
        left: cx,
        top: cy,
        angle,
      })
      sized = frameSizeContainingImage(img, aspect)
    }

    session.frameW = sized.width
    session.frameH = sized.height
    session.frameLeft = Math.round(cx - sized.width / 2)
    session.frameTop = Math.round(cy - sized.height / 2)
    session.outputW = sized.width
    session.outputH = sized.height
    session.fixedOutput = false
    return { scaleX: signX * ax, scaleY: signY * ay, fit }
  }

  /**
   * Minimum factor f relative to the *current* scale when scaling about `pivot`
   * so every crop corner stays inside the image. May be < 1 (room to shrink)
   * or > 1 (must grow). Infinity = impossible about this pivot.
   */
  function coverScaleFactorAboutPivot(
    img: FabricImage,
    pivotX: number,
    pivotY: number,
    frameLeft: number,
    frameTop: number,
    frameW: number,
    frameH: number,
  ) {
    const { width: iw, height: ih } = imageSourceSize(img)
    if (img.originX !== 'center' || img.originY !== 'center') {
      const c = img.getCenterPoint()
      img.set({ originX: 'center', originY: 'center', left: c.x, top: c.y })
    }
    const s = Math.max(Math.abs(img.scaleX || 1), Math.abs(img.scaleY || 1))
    const Hx = (iw / 2) * s
    const Hy = (ih / 2) * s
    const cx = img.left || 0
    const cy = img.top || 0
    const U = canvasDeltaToImageLocal(img, cx - pivotX, cy - pivotY)

    const eps = 1e-9
    let fMin = 0
    for (const [wx, wy] of cropFrameCorners(frameLeft, frameTop, frameW, frameH)) {
      const Q = canvasDeltaToImageLocal(img, wx - pivotX, wy - pivotY)
      // After scale-about-pivot by f: |Q - U·f| <= H·f  on each local axis.
      const tighten = (q: number, u: number, h: number) => {
        const a = u + h
        const b = h - u
        if (a > eps) fMin = Math.max(fMin, q / a)
        else if (q > eps) fMin = Number.POSITIVE_INFINITY
        if (b > eps) fMin = Math.max(fMin, -q / b)
        else if (-q > eps) fMin = Number.POSITIVE_INFINITY
      }
      tighten(Q.lx, U.lx, Hx)
      tighten(Q.ly, U.ly, Hy)
    }
    return fMin
  }

  /**
   * Absolute cover floor when scaling about an edge/corner pivot.
   * Center-based minCoverScale is wrong here: a flush side makes every smaller
   * center-scaled step uncover that side, so zoom-out freezes while edged.
   */
  function minCoverScaleAboutPivot(
    img: FabricImage,
    pivotX: number,
    pivotY: number,
    frameLeft: number,
    frameTop: number,
    frameW: number,
    frameH: number,
  ) {
    const s = Math.max(Math.abs(img.scaleX || 1), Math.abs(img.scaleY || 1))
    const fMin = coverScaleFactorAboutPivot(
      img,
      pivotX,
      pivotY,
      frameLeft,
      frameTop,
      frameW,
      frameH,
    )
    if (!Number.isFinite(fMin)) return s
    return Math.min(8, Math.max(s * Math.max(fMin, 0), 1e-6))
  }

  /**
   * Live soft-snap in CSS/screen pixels (Affinity Screen Tolerance / Photocraft /
   * avnac / hew). Acquire radius engages; a larger release radius (×2.5) lets
   * slow drags escape. Evaluated against the *cursor-anchored raw* pose — never
   * re-attract from an already-snapped gap (that made escape impossible).
   * No center magnet: near cover it would cover the entire pan range.
   */
  const CROP_SNAP_ACQUIRE_PX = 8
  /** Once snapped, raw gap must exceed acquire×this to release (avnac ≈ 2.5). */
  const CROP_SNAP_RELEASE_MULT = 2.5
  /**
   * Floor in document px so soft-snap still catches near edges when view zoom > 1
   * (otherwise acquire ≈ 8/zoom falls below a useful band).
   */
  const CROP_SNAP_ACQUIRE_DOC_FLOOR = 8

  function cropSnapAcquire() {
    return Math.max(
      CROP_SNAP_ACQUIRE_DOC_FLOOR,
      CROP_SNAP_ACQUIRE_PX / Math.max(workspace.zoom, 0.05),
    )
  }

  function cropSnapRelease() {
    return cropSnapAcquire() * CROP_SNAP_RELEASE_MULT
  }

  /**
   * Axis-aligned image box in scene/pasteboard px. Prefer Fabric AABB after
   * strokeWidth:0; fall back to center+source size if coords are unavailable.
   */
  function imageSceneBounds(img: FabricImage) {
    if ((img.strokeWidth || 0) !== 0) img.set({ strokeWidth: 0 })
    img.setCoords()
    const r = img.getBoundingRect()
    if (
      Number.isFinite(r.left) &&
      Number.isFinite(r.top) &&
      r.width > 0 &&
      r.height > 0
    ) {
      return {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        right: r.left + r.width,
        bottom: r.top + r.height,
      }
    }
    if (img.originX !== 'center' || img.originY !== 'center') {
      const c = img.getCenterPoint()
      img.set({ originX: 'center', originY: 'center', left: c.x, top: c.y })
    }
    const { width: iw, height: ih } = imageSourceSize(img)
    const sx = Math.abs(img.scaleX || 1)
    const sy = Math.abs(img.scaleY || 1)
    const ang = ((img.angle || 0) * Math.PI) / 180
    const cos = Math.abs(Math.cos(ang))
    const sin = Math.abs(Math.sin(ang))
    const sw = iw * sx
    const sh = ih * sy
    const bw = sw * cos + sh * sin
    const bh = sw * sin + sh * cos
    const cx = img.left || 0
    const cy = img.top || 0
    return {
      left: cx - bw / 2,
      top: cy - bh / 2,
      width: bw,
      height: bh,
      right: cx + bw / 2,
      bottom: cy + bh / 2,
    }
  }

  type CropConstrainOpts = {
    scale?: boolean
    snap?: boolean
    /** Use acquire/release on cropEdgeHold (cursor-anchored pan / zoom-out). */
    live?: boolean
    /**
     * While zooming out with a pinned edge: always keep that edge flush (a wheel
     * step opens a gap larger than the release band if scaled about center).
     */
    pinHeld?: boolean
  }

  /**
   * Hard cover clamp + edge soft-snap.
   * `start` must be the raw (unsnapped) bbox edge from the pointer pose.
   *
   * Subpixel AABB noise from Fabric getBoundingRect must not yank on the first
   * pan frame after a flush cover seat (A.6.3 — no click-to-nudge).
   */
  const COVER_FLUSH_EPS = 1.25

  function alignCropAxis(
    start: number,
    size: number,
    frameStart: number,
    frameSize: number,
    hold: CropSnapHold | null,
    setHold: ((next: CropSnapHold | null) => void) | null,
    enableSnap: boolean,
    pinHeld = false,
  ) {
    const distStart = frameStart - start
    const distEnd = start + size - (frameStart + frameSize)
    if (size < frameSize - 0.5) {
      // Under-cover: contain inside the hole — do NOT force-center every frame (A.6.1).
      if (!pinHeld) setHold?.(null)
      if (start < frameStart - 0.5) return frameStart - start
      if (start + size > frameStart + frameSize + 0.5) {
        return frameStart + frameSize - (start + size)
      }
      return 0
    }
    if (distStart < 0) {
      if (!pinHeld) setHold?.(null)
      return distStart
    }
    if (distEnd < 0) {
      if (!pinHeld) setHold?.(null)
      return -distEnd
    }
    if (!enableSnap) {
      // Drop holds immediately so Ctrl release can reacquire from the raw pose.
      setHold?.(null)
      return 0
    }

    const acquire = cropSnapAcquire()
    const release = setHold ? cropSnapRelease() : acquire
    // Correction toward flush — ignore cover-pad / subpixel noise.
    const pullStart = distStart <= COVER_FLUSH_EPS ? 0 : distStart
    const pullEnd = distEnd <= COVER_FLUSH_EPS ? 0 : -distEnd

    // Zoom-out with a pinned side: always keep that edge flush.
    if (pinHeld && hold === 'start') return pullStart
    if (pinHeld && hold === 'end') return pullEnd

    // Pan hysteresis: stay until raw gap exceeds release band.
    if (setHold && hold === 'start') {
      if (distStart <= release) return pullStart
      setHold(null)
    } else if (setHold && hold === 'end') {
      if (distEnd <= release) return pullEnd
      setHold(null)
    }

    if (distStart <= acquire) {
      setHold?.('start')
      return pullStart
    }
    if (distEnd <= acquire) {
      setHold?.('end')
      return pullEnd
    }
    return 0
  }

  /**
   * Soft-snap uniform scale to exact cover when near / crossing that scale.
   * Cover is a magnet, NOT a hard floor — zoom may continue below cover
   * into under-cover (A.6.2). Pivot matches applyCropImageScaleAbs.
   */
  function softSnapCoverScale(
    img: FabricImage,
    session: NonNullable<typeof cropSession>,
    prevAbs: number,
    nextAbs: number,
  ) {
    const pivot = cropZoomPivot(session)
    const minScale = minCoverScaleAboutPivot(
      img,
      pivot.x,
      pivot.y,
      session.frameLeft,
      session.frameTop,
      session.frameW,
      session.frameH,
    )

    const acquire = cropSnapAcquire()
    const release = cropSnapRelease()
    const span = Math.min(session.frameW, session.frameH)
    // Signed: >0 over-cover, <0 under-cover, 0 = exact cover.
    const excessDoc = (s: number) => span * (s / Math.max(minScale, 1e-6) - 1)
    const prevEx = excessDoc(prevAbs)
    const nextEx = excessDoc(nextAbs)
    const acquireExcess = acquire * 2
    const releaseExcess = release * 2

    if (cropCoverHold) {
      if (Math.abs(nextEx) <= releaseExcess) return minScale
      cropCoverHold = false
      return nextAbs
    }

    const crossed =
      (prevEx > 0 && nextEx <= 0) || (prevEx < 0 && nextEx >= 0)
    if (crossed || Math.abs(nextEx) <= acquireExcess) {
      cropCoverHold = true
      return minScale
    }
    return nextAbs
  }

  function constrainCropImage(img: FabricImage, opts?: CropConstrainOpts) {
    const session = cropSession
    if (!session?.active) return
    const { frameLeft, frameTop, frameW, frameH } = session
    const enableSnap = Boolean(opts?.snap)
    const live = Boolean(opts?.live)
    const pinHeld = Boolean(opts?.pinHeld)

    if (opts?.scale) {
      const pivot = pinHeld ? cropZoomPivot(session) : null
      const minScale = pivot
        ? minCoverScaleAboutPivot(
            img,
            pivot.x,
            pivot.y,
            frameLeft,
            frameTop,
            frameW,
            frameH,
          )
        : minCoverScale(img, frameW, frameH)
      const sx = img.scaleX || 1
      const sy = img.scaleY || 1
      const absX = Math.abs(sx)
      const absY = Math.abs(sy)
      const next = Math.max(minScale, absX, absY)
      // Cover floor bump: when an edge is pinned, scale about that edge so it stays flush.
      if (Math.abs(absX - next) > 1e-6 || Math.abs(absY - next) > 1e-6) {
        const left = img.left || 0
        const top = img.top || 0
        const applied = next / Math.max(Math.max(absX, absY), 1e-6)
        img.set({
          originX: 'center',
          originY: 'center',
          scaleX: (sx < 0 ? -1 : 1) * next,
          scaleY: (sy < 0 ? -1 : 1) * next,
          ...(pivot
            ? {
                left: pivot.x + (left - pivot.x) * applied,
                top: pivot.y + (top - pivot.y) * applied,
              }
            : {}),
        })
      }
    }

    const b = imageSceneBounds(img)
    const setHoldX = live || pinHeld ? (h: CropSnapHold | null) => { cropEdgeHold.x = h } : null
    const setHoldY = live || pinHeld ? (h: CropSnapHold | null) => { cropEdgeHold.y = h } : null
    const dx = alignCropAxis(
      b.left,
      b.width,
      frameLeft,
      frameW,
      cropEdgeHold.x,
      setHoldX,
      enableSnap,
      pinHeld,
    )
    const dy = alignCropAxis(
      b.top,
      b.height,
      frameTop,
      frameH,
      cropEdgeHold.y,
      setHoldY,
      enableSnap,
      pinHeld,
    )
    if (dx || dy) {
      img.set({ left: (img.left || 0) + dx, top: (img.top || 0) + dy })
      img.setCoords()
    }
    syncCropSnapEdges()
  }

  /** Pixel-flush only — idle chrome / zoom pins must not light on soft-near gaps. */
  const CROP_FLUSH_EPS = 0.5

  /** After a one-shot snap, latch edges that are flush so zoom can pin them. */
  function latchEdgeHoldsFromPose() {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) return
    const b = imageSceneBounds(img)
    const distL = session.frameLeft - b.left
    const distR = b.right - (session.frameLeft + session.frameW)
    const distT = session.frameTop - b.top
    const distB = b.bottom - (session.frameTop + session.frameH)
    const flush = (d: number) => d >= -CROP_FLUSH_EPS && d <= CROP_FLUSH_EPS
    if (flush(distL)) cropEdgeHold.x = 'start'
    else if (flush(distR)) cropEdgeHold.x = 'end'
    else cropEdgeHold.x = null
    if (flush(distT)) cropEdgeHold.y = 'start'
    else if (flush(distB)) cropEdgeHold.y = 'end'
    else cropEdgeHold.y = null
  }

  /**
   * Yellow edge chrome = **edge alignment** (flush with the image), not “snapping”.
   * Soft-near acquire band must not light the chrome (A.6.3).
   */
  function syncCropSnapEdges() {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) {
      workspace.setCropSnapEdges({})
      return
    }
    const b = cropHandleSnap ? handleImageBounds(img) : imageSceneBounds(img)
    const handle = cropHandleSnap
    const pin = handle?.pinSnap
    const distL = session.frameLeft - b.left
    const distR = b.right - (session.frameLeft + session.frameW)
    const distT = session.frameTop - b.top
    const distB = b.bottom - (session.frameTop + session.frameH)
    const aligned = (d: number) => d >= -CROP_FLUSH_EPS && d <= CROP_FLUSH_EPS
    // Holds / handle edge / pin imply flush during magnet; still require geometry
    // when idle. Pin keeps opposite-edge alignment lit while the dragged side moves.
    workspace.setCropSnapEdges({
      left: Boolean(pin?.left) || handle?.edgeX === 'w' || aligned(distL),
      right: Boolean(pin?.right) || handle?.edgeX === 'e' || aligned(distR),
      top: Boolean(pin?.top) || handle?.edgeY === 'n' || aligned(distT),
      bottom: Boolean(pin?.bottom) || handle?.edgeY === 's' || aligned(distB),
    })
  }

  function enableCropImage(img: FabricImage) {
    // Pan/resize only via the DOM crop overlay (hole + handles). Fabric must
    // stay non-evented or outside-hole drags fight the overlay and end-of-drag
    // cover-scale looks like a mysterious zoom. Wheel / zoom UI still scale via API.
    img.set({
      selectable: false,
      evented: false,
      hasControls: false,
      hasBorders: false,
      lockRotation: true,
      lockScalingFlip: true,
      objectCaching: false,
      // Default Fabric strokeWidth (1) inflates AABB and shifts snap targets.
      strokeWidth: 0,
    })
  }

  function lockMainImage(img: FabricImage) {
    img.set({
      selectable: false,
      evented: false,
      hasControls: false,
      hasBorders: false,
      lockRotation: false,
    })
  }

  /** Sync the zoom readout (absolute scale, 1 = 100% natural pixels). */
  function syncCropImageZoom() {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) return
    const cur = Math.max(Math.abs(img.scaleX || 1), Math.abs(img.scaleY || 1))
    workspace.setCropImageZoom(cur)
  }

  function afterCropImageTransform(opts?: {
    scale?: boolean
    snap?: boolean
    live?: boolean
    /** Force-pin held edges (zoom-out with an engaged side). */
    pinHeld?: boolean
    /** Free-rotate: never snap / clamp / re-cover — keep selection-center pivot. */
    lockPivot?: boolean
    /** Caller already reserved board (e.g. wheel zoom) — skip expand this frame. */
    skipExpand?: boolean
  }): { pasteboardShift?: { dx: number; dy: number } } {
    const canvas = canvasRef.value
    const img = getMainImage()
    if (!canvas || !img || !isCropping()) return {}
    const scale = opts?.scale === true
    const snap = opts?.snap === true
    const live = opts?.live === true
    const pinHeld = opts?.pinHeld === true
    if (!opts?.lockPivot) {
      constrainCropImage(img, { scale, snap, live, pinHeld })
    }
    // Expanding pasteboard must not soft-snap or force cover-scale mid-pan.
    // Handle/pan: syncDocumentSize is hard-blocked; skip the bounds work too.
    const fit =
      opts?.skipExpand || cropHandleSnap || cropImagePan
        ? { dx: 0, dy: 0, grown: false }
        : expandPasteboardIfNeeded()
    syncCropImageZoom()
    if (opts?.lockPivot) workspace.setCropSnapEdges({})
    else syncCropSnapEdges()
    canvas.requestRenderAll()
    if (fit.grown && (fit.dx || fit.dy)) {
      return { pasteboardShift: { dx: fit.dx, dy: fit.dy } }
    }
    return {}
  }

  /**
   * End image pan gesture: no post-release soft-snap (A.6.3).
   * Rebuild pasteboard around the hole and fitView so the selection recenters (A.1).
   * Latch flush edges for the next wheel pivot only.
   */
  function snapCropImageToFrame() {
    endCropImagePan()
    const session = cropSession
    const img = getMainImage()
    if (!isCropping() || !session || !img) return
    latchEdgeHoldsFromPose()
    layoutCropStage({
      preserveImage: true,
      lockPivot: true,
      constrain: { scale: false, snap: false },
    })
    fitViewToStage()
    syncCropSnapEdges()
    touchCropSession()
    markEditDirty()
  }

  /**
   * Grow the pasteboard when the image would otherwise clip outside it.
   * Lightweight edge-grow only — avoid full layoutCropStage mid-pan/zoom.
   */
  function expandPasteboardIfNeeded(): { dx: number; dy: number; grown: boolean } {
    if (!getMainImage() || !cropSession?.active) {
      return { dx: 0, dy: 0, grown: false }
    }
    const fit = growPasteboardToImage()
    if (fit.grown) syncCropFrameToWorkspace()
    return fit
  }

  /**
   * Lock w/h to aspect for a handle drag. Mid-side drives the free axis;
   * corners follow the dominant delta (`preferWidth`).
   */
  function applyHandleAspect(
    width: number,
    height: number,
    aspect: number,
    anchor: string,
    preferWidth: boolean,
  ) {
    let w = width
    let h = height
    if (anchor === 'e' || anchor === 'w') h = Math.max(8, Math.round(w / aspect))
    else if (anchor === 'n' || anchor === 's') w = Math.max(8, Math.round(h * aspect))
    else if (preferWidth) h = Math.max(8, Math.round(w / aspect))
    else w = Math.max(8, Math.round(h * aspect))
    return { width: w, height: h }
  }

  /** Place a sized frame against the pinned edge(s) of `origin` for `anchor`. */
  function pinFrameToOrigin(
    width: number,
    height: number,
    anchor: string,
    origin: { left: number; top: number; width: number; height: number },
  ) {
    const pinRight = origin.left + origin.width
    const pinBottom = origin.top + origin.height
    let left: number
    let top: number
    if (anchor.includes('w')) left = pinRight - width
    else if (anchor.includes('e')) left = origin.left
    else left = Math.round(origin.left + origin.width / 2 - width / 2)
    if (anchor.includes('n')) top = pinBottom - height
    else if (anchor.includes('s')) top = origin.top
    else top = Math.round(origin.top + origin.height / 2 - height / 2)
    return { left, top }
  }

  /**
   * Rebuild Fabric pasteboard around the selection so the full image overflow
   * stays drawable (DOM scaler matches pasteboard; hole is inset and dimmed).
   */
  function layoutCropStage(opts?: {
    preserveImage?: boolean
    constrain?: CropConstrainOpts
    /** Keep image↔selection pivot; skip snap / hard clamp / forced re-cover. */
    lockPivot?: boolean
  }) {
    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !img || !session?.active) return

    const frameW = Math.max(1, Math.round(session.frameW))
    const frameH = Math.max(1, Math.round(session.frameH))
    const shouldCover = !opts?.preserveImage
    const lockPivot = Boolean(opts?.lockPivot)
    // Default: enforce cover scale + hard clamp. Soft edge snap is opt-in (commit/pan-end).
    const constrainOpts: CropConstrainOpts = opts?.constrain ?? { scale: true, snap: false }

    const prevCx = session.frameLeft + session.frameW / 2
    const prevCy = session.frameTop + session.frameH / 2
    const relLeft = (img.left || 0) - prevCx
    const relTop = (img.top || 0) - prevCy
    const savedScaleX = img.scaleX || 1
    const savedScaleY = img.scaleY || 1
    const savedAngle = img.angle || 0
    const savedFlipX = Boolean(img.flipX)
    const savedFlipY = Boolean(img.flipY)

    // Place image against a virtual frame at (0,0) to measure required pasteboard.
    session.frameLeft = 0
    session.frameTop = 0
    session.frameW = frameW
    session.frameH = frameH

    // Re-sync in case filters / bake changed the bitmap since the session opened.
    syncMainImageSizeFromElement(img)

    if (shouldCover) {
      coverImageToFrame(img, 0, 0, frameW, frameH)
    } else {
      img.set({
        originX: 'center',
        originY: 'center',
        left: frameW / 2 + relLeft,
        top: frameH / 2 + relTop,
        scaleX: savedScaleX,
        scaleY: savedScaleY,
        angle: savedAngle,
        flipX: savedFlipX,
        flipY: savedFlipY,
      })
      if (!lockPivot) {
        constrainCropImage(img, constrainOpts)
        // If the selection grew past the image (handle drag / large free size),
        // force cover so empty gaps never remain and cropImageZoom stays honest.
        img.setCoords()
        const bound = imageSceneBounds(img)
        if (bound.width < frameW - 0.5 || bound.height < frameH - 0.5) {
          coverImageToFrame(img, 0, 0, frameW, frameH)
        }
      }
    }

    img.setCoords()
    const bound = imageSceneBounds(img)
    const pad = Math.max(40, Math.round(Math.min(frameW, frameH) * 0.12))
    const unionL = Math.min(0, bound.left)
    const unionT = Math.min(0, bound.top)
    const unionR = Math.max(frameW, bound.right)
    const unionB = Math.max(frameH, bound.bottom)
    const displayW = Math.min(
      MAX_PASTEBOARD_EDGE,
      Math.max(frameW, Math.ceil(unionR - unionL + pad * 2)),
    )
    const displayH = Math.min(
      MAX_PASTEBOARD_EDGE,
      Math.max(frameH, Math.ceil(unionB - unionT + pad * 2)),
    )
    const frameLeft = Math.round((displayW - frameW) / 2)
    const frameTop = Math.round((displayH - frameH) / 2)

    syncDocumentSize(displayW, displayH)
    session.frameLeft = frameLeft
    session.frameTop = frameTop
    session.frameW = frameW
    session.frameH = frameH

    img.set({
      left: (img.left || 0) + frameLeft,
      top: (img.top || 0) + frameTop,
    })
    if (!lockPivot) constrainCropImage(img, constrainOpts)
    // Cover-scale / pan after the board was sized can push pixels past the
    // canvas edge — idle crop then stays clipped until handle-drag grew the
    // board. Always re-fit to the post-constrain AABB.
    growPasteboardToImage()

    enableCropImage(img)
    // Overlay owns crop pointer input; Fabric hit-testing would steal drags
    // on pasteboard overflow and mix with handle/hole math.
    canvas.skipTargetFind = true
    canvas.discardActiveObject()
    workspace.setCropStyle(cropShape, cropCornerRadius)
    syncCropFrameToWorkspace()
    syncCropImageZoom()
    // Fresh cover layout often seats flush sides — show pins without moving geometry.
    if (!lockPivot) {
      latchEdgeHoldsFromPose()
      syncCropSnapEdges()
    }
    canvas.requestRenderAll()
  }

  function resolveCropFrame(opts?: StartCropOptions) {
    const baseW = cropSession?.sourceW || canvasRef.value?.getWidth() || workspace.canvasWidth || 1
    const baseH = cropSession?.sourceH || canvasRef.value?.getHeight() || workspace.canvasHeight || 1

    if (opts?.width && opts?.height) {
      const width = Math.max(1, Math.round(opts.width))
      const height = Math.max(1, Math.round(opts.height))
      const free = Boolean(opts.free)
      // Selection can exceed the source image — coverImageToFrame will scale the
      // bitmap up to fill it (this is how size presets resize the output).
      return {
        left: 0,
        top: 0,
        width,
        height,
        outputW: width,
        outputH: height,
        aspect: free ? null : width / height,
        sizeLocked: !free,
        fixedOutput: !free,
      }
    }

    const ratio = opts?.ratio
    if (ratio && ratio > 0) {
      const fitted = fitAspectInSource(baseW, baseH, ratio)
      return {
        ...fitted,
        outputW: fitted.width,
        outputH: fitted.height,
        aspect: ratio,
        sizeLocked: true,
        fixedOutput: false,
      }
    }

    return {
      left: 0,
      top: 0,
      width: Math.max(1, Math.round(baseW)),
      height: Math.max(1, Math.round(baseH)),
      outputW: Math.max(1, Math.round(baseW)),
      outputH: Math.max(1, Math.round(baseH)),
      aspect: null as number | null,
      sizeLocked: false,
      fixedOutput: false,
    }
  }

  function getMainImage() {
    const canvas = canvasRef.value
    if (!canvas) return null
    const tagged = canvas
      .getObjects()
      .find((o) => (o as FabricObject & { ttMain?: boolean }).ttMain)
    if (tagged) return tagged as FabricImage
    // Legacy history snapshots omitted ttMain — promote the bottom-most image.
    const fallback = canvas.getObjects().find((o) => o instanceof FabricImage || o.type === 'Image')
    if (fallback) {
      ;(fallback as FabricObject & { ttMain?: boolean }).ttMain = true
      return fallback as FabricImage
    }
    return null
  }

  function documentSizeForAnnotationClip() {
    const width = workspace.meta?.width ?? workspace.canvasWidth
    const height = workspace.meta?.height ?? workspace.canvasHeight
    if (width <= 0 || height <= 0) return null
    return { width, height }
  }

  function clampPointerToDocument(p: { x: number; y: number }) {
    const width = workspace.meta?.width ?? workspace.canvasWidth
    const height = workspace.meta?.height ?? workspace.canvasHeight
    return clampDrawScenePoint(p, width, height)
  }

  /**
   * Pointer → document scene. Avoid canvas.getScenePoint in edit mode: with
   * shape bleed + zoom≠1 it offsets by bleed*(1 - 1/zoom), so drag previews
   * (cutout marquee, shapes) drift away from the cursor.
   */
  function documentScenePointFromEvent(e: Event) {
    const canvas = canvasRef.value
    if (!canvas) return { x: 0, y: 0 }
    const pointer = e as TPointerEvent
    if (isCropping()) {
      return clampPointerToDocument(canvas.getScenePoint(pointer))
    }
    const el = canvas.upperCanvasEl
    const me = e as MouseEvent
    if (!el || !Number.isFinite(me.clientX) || !Number.isFinite(me.clientY)) {
      return clampPointerToDocument(canvas.getScenePoint(pointer))
    }
    const bounds = el.getBoundingClientRect()
    return clampPointerToDocument(
      cssPointerToDocumentScene(
        me.clientX - bounds.left,
        me.clientY - bounds.top,
        workspace.zoom,
        workspace.shapeBleed,
      ),
    )
  }

  function patchAnnotationObjectsFillClip(objects?: FabricObject[]) {
    const canvas = canvasRef.value
    const list = objects ?? canvas?.getObjects() ?? []
    patchCanvasAnnotationFillClips(list, documentSizeForAnnotationClip)
  }

  function rebindMainImageAfterHistory() {
    const canvas = canvasRef.value
    if (!canvas) return
    const img = getMainImage()
    if (img) lockMainImage(img)
    // loadFromJSON rebuilds objects; re-apply fill→document clip.
    patchAnnotationObjectsFillClip()
    if (!isCropping()) {
      refreshShapeBleed({ allowShrink: true })
    }
    applyToolEffects()
    // Undo/redo changes pixels without markDirty; bump so the navigator thumb
    // rebuilds even when dirty was already true.
    workspace.bumpContentRevision()
  }

  /**
   * Resize/rotate cursors aligned with crop chrome (ew/ns/nwse/nesw), derived from
   * control placement + object angle — not Fabric's coord quadrant helper, which
   * can resolve every corner to an axis cursor under our edit VPT/CSS zoom.
   */
  function cursorForAnnotationControl(
    obj: FabricObject,
    key: string,
    control: { x: number; y: number; cursorStyle?: string },
    opts?: { dragging?: boolean },
  ): string {
    if (key === 'mtr') {
      return opts?.dragging ? 'grabbing' : control.cursorStyle || 'grab'
    }
    if (key === 'pin') {
      return 'pointer'
    }
    // Same 45° buckets as legacy Fabric findCornerQuadrant(control.x/y, angle).
    const cornerAngle =
      obj.getTotalAngle() + (Math.atan2(control.y, control.x) * 180) / Math.PI + 360
    const n = Math.round((cornerAngle % 360) / 45) % 8
    // Match CanvasStage crop handles: diagonals for corners, axis for edges.
    const cursors = [
      'ew-resize',
      'nwse-resize',
      'ns-resize',
      'nesw-resize',
      'ew-resize',
      'nwse-resize',
      'ns-resize',
      'nesw-resize',
    ] as const
    return cursors[n] || 'move'
  }

  function bindAnnotationControlCursors(obj: FabricObject) {
    const controls = obj.controls
    if (!controls) return
    for (const key of Object.keys(controls)) {
      const control = controls[key]
      if (!control) continue
      if (key === 'mtr') {
        control.cursorStyle = 'grab'
        control.cursorStyleHandler = () => control.cursorStyle || 'grab'
        continue
      }
      if (key === 'pin') {
        control.cursorStyle = 'pointer'
        control.cursorStyleHandler = () => 'pointer'
        continue
      }
      control.cursorStyleHandler = (_e, ctrl, fabricObject) =>
        cursorForAnnotationControl(fabricObject as FabricObject, key, ctrl)
    }
  }

  /** Install / refresh the bake（固定）control beside the rotation stem. */
  function ensureAnnotationPinControl(obj: FabricObject, zoom = workspace.zoom) {
    const tag = obj as OverlayObject
    if (tag.ttMain || tag.ttGhost) return
    if (!obj.controls) return
    const style = selectionControlStyleForZoom(zoom)
    const layout = pinControlLayoutForZoom(zoom, style)
    const existing = obj.controls.pin
    if (existing) {
      existing.offsetX = layout.offsetX
      existing.offsetY = layout.offsetY
      existing.sizeX = layout.size
      existing.sizeY = layout.size
      existing.touchSizeX = layout.touchSize
      existing.touchSizeY = layout.touchSize
      return
    }
    obj.controls.pin = createAnnotationPinControl(
      {
        onPin: (target) => {
          void bakeAnnotationIntoMain(target)
        },
      },
      layout,
    )
  }

  /**
   * Keep selection box / handles / rotation stem at fixed screen pixels under
   * CSS zoom (Fabric paints them in document px; the canvas CSS box scales).
   * Size uses 1/zoom metrics; sharpness needs editCanvasPaintScale on the buffer.
   */
  function applySelectionControlScreenSize(obj: FabricObject, zoom = workspace.zoom) {
    if ((obj as FabricObject & { ttMain?: boolean }).ttMain) return
    if ((obj as OverlayObject).ttGhost) return
    const style = selectionControlStyleForZoom(zoom)
    obj.set({
      cornerSize: style.cornerSize,
      touchCornerSize: style.touchCornerSize,
      borderScaleFactor: style.borderScaleFactor,
    })
    const mtr = obj.controls?.mtr
    if (mtr) mtr.offsetY = style.mtrOffsetY
    ensureAnnotationPinControl(obj, zoom)
    bindAnnotationControlCursors(obj)
    obj.setCoords()
  }

  function syncSelectionControlScreenSize() {
    const canvas = canvasRef.value
    if (!canvas || isCropping()) return
    const z = workspace.zoom
    for (const obj of canvas.getObjects()) {
      applySelectionControlScreenSize(obj, z)
    }
    const active = canvas.getActiveObject()
    if (active) applySelectionControlScreenSize(active, z)
  }

  function devicePixelRatioSafe() {
    if (typeof window === 'undefined') return 1
    const dpr = window.devicePixelRatio
    return Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  }

  function paintScaleForCanvas(canvas: Canvas) {
    if (isCropping()) return 1
    return editCanvasPaintScale(
      workspace.zoom,
      canvas.getWidth(),
      canvas.getHeight(),
      devicePixelRatioSafe(),
    )
  }

  /** Bind Fabric retina multiplier so edit CSS zoom does not soft-upscale chrome. */
  function bindEditPaintScaling(canvas: Canvas) {
    canvas.getRetinaScaling = () => paintScaleForCanvas(canvas)
  }

  /**
   * Match Fabric CSS box to the Vue frame, and keep the paint buffer sharp.
   * Edit: frame is screen-sized (fabric×zoom) with transform:none — CSS must
   * follow zoom so the bitmap fills the host; backstore uses paintScale≈zoom×DPR.
   * Crop: parent uses scale(zoom); CSS stays 1:1 with the backstore (paintScale 1).
   */
  function syncFabricDisplaySize() {
    const canvas = canvasRef.value
    if (!canvas) return
    const bw = canvas.getWidth()
    const bh = canvas.getHeight()
    const paintScale = paintScaleForCanvas(canvas)
    if (Math.abs(appliedEditPaintScale - paintScale) > 1e-6) {
      appliedEditPaintScale = paintScale
      // Refresh lower+upper backstores; clears pixels — repaint immediately.
      canvas.setDimensions({ width: bw, height: bh }, { backstoreOnly: true })
      canvas.requestRenderAll()
    }
    if (isCropping()) {
      canvas.setDimensions({ width: bw, height: bh }, { cssOnly: true })
      return
    }
    const z = Math.max(0.05, workspace.zoom)
    canvas.setDimensions(
      {
        width: Math.max(1, Math.round(bw * z)),
        height: Math.max(1, Math.round(bh * z)),
      },
      { cssOnly: true },
    )
    syncSelectionControlScreenSize()
  }

  /**
   * Scene AABB of non-main objects (annotations).
   * Fabric getBoundingRect is already in scene space (viewport translation is
   * not baked in), so do not subtract viewportX/Y.
   */
  function annotationSceneRects() {
    const canvas = canvasRef.value
    if (!canvas) return [] as Array<{ left: number; top: number; width: number; height: number }>
    const rects: Array<{ left: number; top: number; width: number; height: number }> = []
    for (const obj of canvas.getObjects()) {
      if ((obj as FabricObject & { ttMain?: boolean }).ttMain) continue
      const br = obj.getBoundingRect()
      rects.push({
        left: br.left,
        top: br.top,
        width: br.width,
        height: br.height,
      })
    }
    return rects
  }

  /**
   * Grow (or optionally shrink) edit bleed so overhanging annotations and their
   * selection controls stay inside the Fabric bitmap / host.
   */
  function refreshShapeBleed(opts?: { allowShrink?: boolean }) {
    if (isCropping()) return
    const width = workspace.meta?.width ?? workspace.canvasWidth
    const height = workspace.meta?.height ?? workspace.canvasHeight
    if (width <= 0 || height <= 0) return
    const prevBleed = workspace.shapeBleed
    const pad = selectionControlPaddingDoc(workspace.zoom)
    let bleed = requiredShapeBleedForRects(width, height, annotationSceneRects(), pad)
    if (!opts?.allowShrink) bleed = Math.max(prevBleed, bleed)
    workspace.setShapeBleed(bleed)
    syncDocumentSize(width, height)
    if (bleed === prevBleed) return
    const vp = editViewportEl()
    if (!vp) return
    const z = workspace.zoom
    const hostW = Math.round((width + bleed * 2) * z)
    const hostH = Math.round((height + bleed * 2) * z)
    // Host still fits: keep scroll at 0 so place-items:center can center the card.
    // Compensating scroll here was shifting the document off-center.
    if (
      !editHostOverflowsViewport({
        hostWidth: hostW,
        hostHeight: hostH,
        viewportWidth: vp.clientWidth,
        viewportHeight: vp.clientHeight,
      })
    ) {
      vp.scrollLeft = 0
      vp.scrollTop = 0
      return
    }
    // Host overflows: compensate so the document card stays screen-fixed.
    const fix = scrollCompensationForBleedDelta(prevBleed, bleed, z)
    if (Math.abs(fix.dx) > 0.5 || Math.abs(fix.dy) > 0.5) {
      vp.scrollLeft += fix.dx
      vp.scrollTop += fix.dy
    }
  }

  /** Stage scrollport that hosts the bled canvas (under the fit/measure box). */
  function editViewportEl() {
    return containerRef.value?.querySelector('.viewport') as HTMLElement | null
  }

  function lockEditViewportScrollForAnnotationDrag() {
    if (annotationViewportScrollLock) return
    const vp = editViewportEl()
    if (!vp) return
    const onScroll = () => {
      const lock = annotationViewportScrollLock
      if (!lock) return
      if (lock.vp.scrollLeft !== lock.left) lock.vp.scrollLeft = lock.left
      if (lock.vp.scrollTop !== lock.top) lock.vp.scrollTop = lock.top
    }
    annotationViewportScrollLock = {
      vp,
      left: vp.scrollLeft,
      top: vp.scrollTop,
      onScroll,
    }
    vp.dataset.ttAnnotationDrag = '1'
    // Capture so we undo browser edge-autoscroll before other scroll handlers.
    vp.addEventListener('scroll', onScroll, true)
  }

  function unlockEditViewportScrollForAnnotationDrag() {
    const lock = annotationViewportScrollLock
    if (!lock) return
    lock.vp.removeEventListener('scroll', lock.onScroll, true)
    lock.vp.scrollLeft = lock.left
    lock.vp.scrollTop = lock.top
    delete lock.vp.dataset.ttAnnotationDrag
    annotationViewportScrollLock = null
  }

  /**
   * After clamping at the soft limit, re-base Fabric's pointer offset so the
   * next move is relative to the clamped pose (can drag back without mouseup).
   */
  function rebaseAnnotationDragOffset(obj: FabricObject, e?: Event) {
    const canvas = canvasRef.value
    if (!canvas || !e) return
    const transform = (
      canvas as Canvas & {
        _currentTransform?: {
          target: FabricObject
          action?: string
          offsetX: number
          offsetY: number
        } | null
      }
    )._currentTransform
    if (!transform || transform.target !== obj) return
    if (transform.action && transform.action !== 'drag') return
    const p = canvas.getScenePoint(e as MouseEvent)
    transform.offsetX = p.x - (obj.left || 0)
    transform.offsetY = p.y - (obj.top || 0)
  }

  /**
   * Soft near-document limit: clamp AABB translation (no size crop). Re-base
   * the drag grab point whenever we clamp so pull-back keeps working.
   */
  function guardAnnotationNearDocument(
    target?: FabricObject | null,
    e?: Event,
  ) {
    if (isCropping()) return
    const canvas = canvasRef.value
    const obj = target || canvas?.getActiveObject()
    if (!canvas || !obj || (obj as FabricObject & { ttMain?: boolean }).ttMain) return
    const width = workspace.meta?.width ?? workspace.canvasWidth
    const height = workspace.meta?.height ?? workspace.canvasHeight
    if (width <= 0 || height <= 0) return
    const br = obj.getBoundingRect()
    const next = clampSceneRectNearDocument(
      { left: br.left, top: br.top, width: br.width, height: br.height },
      width,
      height,
    )
    const dx = next.left - br.left
    const dy = next.top - br.top
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return
    obj.set({
      left: (obj.left || 0) + dx,
      top: (obj.top || 0) + dy,
    })
    obj.setCoords()
    rebaseAnnotationDragOffset(obj, e)
    canvas.requestRenderAll()
  }

  function mount(el: HTMLCanvasElement) {
    dispose()
    const canvas = new Canvas(el, {
      preserveObjectStacking: true,
      selection: false,
      backgroundColor: 'transparent',
      // Default off: crop chrome needs CSS px == document px. Edit mode overrides
      // getRetinaScaling via bindEditPaintScaling so zoomed selection chrome stays sharp.
      enableRetinaScaling: false,
      // Draw selection controls after any clip/overlay so edge handles stay visible.
      controlsAboveOverlay: true,
      // Document canvas starts tiny; loadFromUrl sets real image size.
      width: 1,
      height: 1,
    })
    bindEditPaintScaling(canvas)
    appliedEditPaintScale = 1
    canvasRef.value = canvas
    canvas.freeDrawingBrush = createAnnotateBrush(
      canvas,
      'free',
      brushParamsFromEditor(editor),
    )

    canvas.on('object:modified', (opt) => {
      // Crop pans go through the DOM overlay; Fabric moves on the main image
      // should not force cover-scale (that was the random zoom on pointer-up).
      if (isCropping() && opt.target && (opt.target as FabricObject & { ttMain?: boolean }).ttMain) {
        afterCropImageTransform({ scale: false, snap: true })
        return
      }
      if (!isCropping()) {
        // Move/scale/rotate end: clamp only — never refreshShapeBleed here (that
        // mutates scroll when bleed changes). Unlock viewport scroll pin.
        guardAnnotationNearDocument(opt.target, opt.e)
        unlockEditViewportScrollForAnnotationDrag()
      }
      if (isComposeMode(workspace.mode) && isStickerObject(opt.target as FabricObject)) {
        const sticker = opt.target as StickerObject
        if (sticker.ttPdfSourceId) {
          pdfConvert.setFreePose(sticker.ttPdfSourceId, {
            left: sticker.left ?? 0,
            top: sticker.top ?? 0,
            scaleX: sticker.scaleX ?? 1,
            scaleY: sticker.scaleY ?? 1,
            angle: sticker.angle ?? 0,
          })
          if (pdfConvert.watermarkScope === 'image') {
            void setPdfWatermarkOverlay(pdfConvert.watermarkRecipe())
          }
        }
      }
      history.push()
      markEditDirty()
    })
    canvas.on('object:moving', (opt) => {
      if (isCropping()) {
        if (!opt.target) return
        if ((opt.target as FabricObject & { ttMain?: boolean }).ttMain) {
          afterCropImageTransform({ scale: false, snap: false })
        }
        return
      }
      // Drag = move the annotation only. Pin viewport scroll so overflow:auto
      // edge-autoscroll cannot pan the document under the cursor.
      lockEditViewportScrollForAnnotationDrag()
      guardAnnotationNearDocument(opt.target, opt.e)
      if (
        isComposeMode(workspace.mode) &&
        pdfConvert.watermarkScope === 'image' &&
        isStickerObject(opt.target as FabricObject)
      ) {
        schedulePdfWatermarkPreviewRefresh()
      }
    })
    canvas.on('object:scaling', (opt) => {
      if (isCropping()) {
        if (!opt.target) return
        if ((opt.target as FabricObject & { ttMain?: boolean }).ttMain) {
          afterCropImageTransform({ scale: true, snap: false })
        }
        return
      }
      lockEditViewportScrollForAnnotationDrag()
      guardAnnotationNearDocument(opt.target, opt.e)
      if (
        isComposeMode(workspace.mode) &&
        pdfConvert.watermarkScope === 'image' &&
        isStickerObject(opt.target as FabricObject)
      ) {
        schedulePdfWatermarkPreviewRefresh()
      }
    })
    canvas.on('object:rotating', (opt) => {
      if (isCropping()) return
      lockEditViewportScrollForAnnotationDrag()
      guardAnnotationNearDocument(opt.target, opt.e)
      if (
        isComposeMode(workspace.mode) &&
        pdfConvert.watermarkScope === 'image' &&
        isStickerObject(opt.target as FabricObject)
      ) {
        schedulePdfWatermarkPreviewRefresh()
      }
    })
    canvas.on('mouse:up', () => {
      // Safety if object:modified did not run (click without transform, etc.).
      unlockEditViewportScrollForAnnotationDrag()
    })
    canvas.on('path:created', (opt) => {
      const path = (opt as { path?: FabricObject }).path
      if (path) {
        const layout = editor.annotateLayout
        tagAnnotateKind(path, isBrushLayout(layout) ? layout : 'free')
        sealCreatedAnnotation(path)
      }
      // Create tools leave objects unselected so detail = next-stroke defaults.
      canvas.discardActiveObject()
      if (!isCropping()) refreshShapeBleed({ allowShrink: false })
      history.push()
      markEditDirty()
      canvas.requestRenderAll()
    })
    canvas.on('object:added', (opt) => {
      const obj = opt.target
      if (!obj) return
      patchAnnotationFillClipToDocument(obj, documentSizeForAnnotationClip)
      applySelectionControlScreenSize(obj)
    })
    canvas.on('after:render', ({ ctx }) => {
      paintAnnotateHoverHighlight(ctx)
    })
    canvas.on('selection:created', () => {
      clearAnnotateHoverHighlight()
      // ActiveSelection is created on the fly (not via object:added) — install pin here.
      const active = canvas.getActiveObject()
      if (active) applySelectionControlScreenSize(active)
      syncSelectionDetail()
    })
    canvas.on('selection:updated', () => {
      clearAnnotateHoverHighlight()
      const active = canvas.getActiveObject()
      if (active) applySelectionControlScreenSize(active)
      syncSelectionDetail()
    })
    canvas.on('selection:cleared', () => {
      editor.selectedDetailLayout = null
    })
    canvas.on('text:editing:exited', (opt) => {
      const text = opt.target
      if (!text) return
      // Same click that exits edit must not start a new text drag.
      suppressTextCreateUntilMouseUp = true
      finishTextAnnotationEdit(text)
    })

    window.addEventListener('resize', onViewportResize)
  }

  function observeStageSize() {
    stageResizeObserver?.disconnect()
    stageResizeObserver = null
    const box = containerRef.value
    if (!box || typeof ResizeObserver === 'undefined') return
    stageResizeObserver = new ResizeObserver(() => onViewportResize())
    stageResizeObserver.observe(box)
  }

  /** Refit the stage view after layout settles (does not reset crop image pan/zoom). */
  function scheduleFitToView() {
    if (!workspace.hasImage) return
    const token = ++fitScheduleToken
    if (stageResizeRaf) cancelAnimationFrame(stageResizeRaf)
    void nextTick(() => {
      if (token !== fitScheduleToken) return
      stageResizeRaf = requestAnimationFrame(() => {
        stageResizeRaf = requestAnimationFrame(() => {
          stageResizeRaf = 0
          if (token !== fitScheduleToken) return
          fitViewToStage()
        })
      })
    })
  }

  function onViewportResize() {
    scheduleFitToView()
  }

  /**
   * Drop the edit-time margin and identity viewport before crop reads canvas
   * size. Crop pasteboard coordinates are canvas pixels.
   * Called before cropSession is active, so force paint scale 1 explicitly
   * (do not ask syncFabricDisplaySize — it would still use edit zoom×DPR).
   */
  function exitShapeBleed() {
    const canvas = canvasRef.value
    if (!canvas) return
    const layout = editCanvasBleedLayout({
      width: workspace.canvasWidth,
      height: workspace.canvasHeight,
      zoom: 1,
      cropping: true,
    })
    const vpt = canvas.viewportTransform
    const needsResize =
      canvas.getWidth() !== layout.fabricWidth || canvas.getHeight() !== layout.fabricHeight
    const needsIdentity = vpt?.[4] !== 0 || vpt?.[5] !== 0
    const needsPaintReset = Math.abs(appliedEditPaintScale - 1) > 1e-6
    if (!needsResize && !needsIdentity && !needsPaintReset) return
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    // Force 1× backstore while isCropping() is still false.
    canvas.getRetinaScaling = () => 1
    if (needsResize || needsPaintReset) {
      canvas.setDimensions({ width: layout.fabricWidth, height: layout.fabricHeight })
    }
    appliedEditPaintScale = 1
    bindEditPaintScaling(canvas)
    // Crop host uses scale(zoom); CSS must match the backstore 1:1.
    canvas.setDimensions(
      { width: layout.fabricWidth, height: layout.fabricHeight },
      { cssOnly: true },
    )
    canvas.requestRenderAll()
  }

  function syncDocumentSize(width: number, height: number) {
    const canvas = canvasRef.value
    if (!canvas) return
    // Handle/pan freeze the on-screen pasteboard; resizing the Fabric buffer
    // mid-gesture clears the bitmap and flashes even if we repaint immediately.
    if (cropHandleSnap || cropImagePan) return
    const layout = editCanvasBleedLayout({
      width,
      height,
      zoom: 1,
      cropping: isCropping(),
      bleed: isCropping() ? 0 : workspace.shapeBleed,
    })
    const vpt = canvas.viewportTransform
    const sizeMatches =
      canvas.getWidth() === layout.fabricWidth && canvas.getHeight() === layout.fabricHeight
    const vptMatches = vpt?.[4] === layout.viewportX && vpt?.[5] === layout.viewportY
    // Fabric setDimensions is expensive — skip when the board already matches.
    if (sizeMatches && vptMatches) {
      workspace.setCanvasSize(layout.exportCrop.width, layout.exportCrop.height)
      syncFabricDisplaySize()
      return
    }
    if (!sizeMatches) {
      // setDimensions clears the bitmap; paint immediately so Vue's scaler resize
      // never shows a blank frame (the main source of drag/rotate flicker).
      // Uses patched getRetinaScaling (edit paint scale) for a sharp backstore.
      canvas.setDimensions({ width: layout.fabricWidth, height: layout.fabricHeight })
      appliedEditPaintScale = isCropping()
        ? 1
        : editCanvasPaintScale(
            workspace.zoom,
            layout.fabricWidth,
            layout.fabricHeight,
            devicePixelRatioSafe(),
          )
    }
    // Scene (0,0) stays the image origin; the margin is only canvas pixels.
    canvas.setViewportTransform([1, 0, 0, 1, layout.viewportX, layout.viewportY])
    syncFabricDisplaySize()
    canvas.requestRenderAll()
    workspace.setCanvasSize(layout.exportCrop.width, layout.exportCrop.height)
  }

  /**
   * Grow the pasteboard symmetrically around the crop hole to at least
   * `halfW`×`halfH` from the hole center (also covering the stage viewport).
   * Used to pre-size before live gestures so mid-drag never hits setDimensions.
   */
  function reservePasteboardHalfExtents(halfW: number, halfH: number): {
    dx: number
    dy: number
    grown: boolean
  } {
    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !img || !session?.active) return { dx: 0, dy: 0, grown: false }

    const view = viewportDocRectAroundHole(session)
    const cx = session.frameLeft + session.frameW / 2
    const cy = session.frameTop + session.frameH / 2
    let needHalfW = Math.max(40, halfW)
    let needHalfH = Math.max(40, halfH)
    if (view) {
      needHalfW = Math.max(needHalfW, cx - view.left, view.left + view.width - cx)
      needHalfH = Math.max(needHalfH, cy - view.top, view.top + view.height - cy)
    }
    // Keep existing board (never shrink) and room already past the hole.
    const curW = canvas.getWidth()
    const curH = canvas.getHeight()
    needHalfW = Math.max(needHalfW, cx, curW - cx)
    needHalfH = Math.max(needHalfH, cy, curH - cy)

    const newW = Math.min(MAX_PASTEBOARD_EDGE, Math.max(curW, Math.ceil(needHalfW * 2)))
    const newH = Math.min(MAX_PASTEBOARD_EDGE, Math.max(curH, Math.ceil(needHalfH * 2)))
    // Integer hole origin — `newW/2 - cx` with odd frameH yields *.5 and breaks CSS lock.
    const nextLeft = Math.round((newW - session.frameW) / 2)
    const nextTop = Math.round((newH - session.frameH) / 2)
    const dx = nextLeft - session.frameLeft
    const dy = nextTop - session.frameTop
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && newW === curW && newH === curH) {
      return { dx: 0, dy: 0, grown: false }
    }
    if (dx || dy) {
      img.set({
        left: (img.left || 0) + dx,
        top: (img.top || 0) + dy,
      })
      session.frameLeft = nextLeft
      session.frameTop = nextTop
    }
    if (newW !== curW || newH !== curH) syncDocumentSize(newW, newH)
    syncCropFrameToWorkspace()
    return {
      dx,
      dy,
      grown: true,
    }
  }

  /**
   * Worst-case half-extent of a scaled image AABB over all angles (circumcircle).
   * Match mode may grow scale with angle — pass an elevated `absScale`.
   */
  function rotatedImageHalfExtent(img: FabricImage, absScale: number) {
    const { width: iw, height: ih } = imageSourceSize(img)
    const s = Math.max(absScale, 1e-6)
    return 0.5 * Math.hypot(iw * s, ih * s)
  }

  /** Pre-size pasteboard for a straighten gesture so live frames avoid resize. */
  function preallocateStraightenPasteboard(mode: StraightenSession['mode']) {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) return { dx: 0, dy: 0, grown: false }

    const baseS = Math.max(Math.abs(img.scaleX || 1), Math.abs(img.scaleY || 1))
    const { width: iw, height: ih } = imageSourceSize(img)
    let absScale = baseS
    if (mode === 'match') {
      // Cover grows with angle; bound by frame diagonal / shortest source side.
      const frameDiag = Math.hypot(session.frameW, session.frameH)
      const minSide = Math.min(iw, ih)
      absScale = Math.max(baseS, (frameDiag / Math.max(minSide, 1e-6)) * 1.08)
    }
    // free / internal / size: scale fixed or shrinks; circumcircle of baseS is enough.
    const imgHalf = rotatedImageHalfExtent(img, absScale)
    const frameHalf =
      mode === 'size'
        ? imgHalf + 8
        : 0.5 * Math.max(session.frameW, session.frameH)
    // Tight pad — oversized boards make every requestRenderAll hitch.
    const half = Math.max(imgHalf, frameHalf) + 24
    return reservePasteboardHalfExtents(half, half)
  }

  /**
   * Pre-size pasteboard before handle drag: image ∪ viewport plus room to
   * expand the hole. Mid-drag NEVER resizes the canvas (flicker), so the pad
   * must absorb typical outward drags until commit.
   */
  function preallocateHandlePasteboard() {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) return { dx: 0, dy: 0, grown: false }
    const b = imageSceneBounds(img)
    const cx = session.frameLeft + session.frameW / 2
    const cy = session.frameTop + session.frameH / 2
    const pad = Math.min(
      720,
      Math.max(280, Math.max(session.frameW, session.frameH) * 0.55),
    )
    const halfW = Math.max(cx - b.left, b.right - cx, session.frameW / 2) + pad
    const halfH = Math.max(cy - b.top, b.bottom - cy, session.frameH / 2) + pad
    return reservePasteboardHalfExtents(halfW, halfH)
  }

  /**
   * Grow the pasteboard so `box` fits with margin. Prefers extending right/bottom.
   * If the box needs space above/left, prepend and shift image + frame (caller must
   * compensate pasteboardScreen / origin by the returned shift — not pinScreen).
   */
  function growPasteboardToFit(box: {
    left: number
    top: number
    width: number
    height: number
  }): { dx: number; dy: number; grown: boolean } {
    const canvas = canvasRef.value
    const session = cropSession
    if (!canvas || !session?.active) return { dx: 0, dy: 0, grown: false }
    const margin = 40
    const curW = canvas.getWidth()
    const curH = canvas.getHeight()
    let dx = 0
    let dy = 0
    if (box.left < margin) dx = Math.ceil(margin - box.left)
    if (box.top < margin) dy = Math.ceil(margin - box.top)
    const left = box.left + dx
    const top = box.top + dy
    const needW = Math.ceil(left + box.width + margin)
    const needH = Math.ceil(top + box.height + margin)
    // Chunk growth so rare mid-gesture resizes don't thrash every few pixels.
    const chunk = 256
    let newW = Math.min(MAX_PASTEBOARD_EDGE, Math.max(curW + dx, needW))
    let newH = Math.min(MAX_PASTEBOARD_EDGE, Math.max(curH + dy, needH))
    if (newW > curW) newW = Math.min(MAX_PASTEBOARD_EDGE, Math.ceil(newW / chunk) * chunk)
    if (newH > curH) newH = Math.min(MAX_PASTEBOARD_EDGE, Math.ceil(newH / chunk) * chunk)
    if (dx === 0 && dy === 0 && newW === curW && newH === curH) {
      return { dx: 0, dy: 0, grown: false }
    }
    if (dx || dy) {
      const img = getMainImage()
      if (img) {
        img.set({
          left: (img.left || 0) + dx,
          top: (img.top || 0) + dy,
        })
      }
      session.frameLeft += dx
      session.frameTop += dy
    }
    syncDocumentSize(newW, newH)
    return { dx, dy, grown: true }
  }

  /**
   * Mid pan/handle (pasteboard screen frozen): edge-grow only — CanvasStage
   * compensates prepend so the hole stays put on screen.
   * Otherwise: symmetric cover around the hole (A.1 + A.2).
   */
  function growPasteboardToImage(): { dx: number; dy: number; grown: boolean } {
    if (cropImagePan || cropHandleSnap) {
      const img = getMainImage()
      const session = cropSession
      if (!img || !session?.active) return { dx: 0, dy: 0, grown: false }
      const b = cropHandleSnap ? handleImageBounds(img) : imageSceneBounds(img)
      let left = b.left
      let top = b.top
      let right = b.right
      let bottom = b.bottom
      const view = viewportDocRectAroundHole(session)
      if (view) {
        left = Math.min(left, view.left)
        top = Math.min(top, view.top)
        right = Math.max(right, view.left + view.width)
        bottom = Math.max(bottom, view.top + view.height)
      }
      return growPasteboardToFit({
        left,
        top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top),
      })
    }
    return ensureCropPasteboardCoverage()
  }

  /**
   * Viewport rectangle in pasteboard/doc px, centered on the crop hole.
   * Used so rotated overflow stays drawable anywhere inside `.viewport.cropping`.
   */
  function viewportDocRectAroundHole(session: NonNullable<typeof cropSession>) {
    const box = containerRef.value
    const z = Math.max(workspace.zoom, 0.05)
    if (!box) return null
    const w = Math.max(1, box.clientWidth / z)
    const h = Math.max(1, box.clientHeight / z)
    const cx = session.frameLeft + session.frameW / 2
    const cy = session.frameTop + session.frameH / 2
    return {
      left: cx - w / 2,
      top: cy - h / 2,
      width: w,
      height: h,
    }
  }

  /**
   * Pasteboard must cover image AABB ∪ stage viewport (A.2), and the crop hole
   * must stay at the pasteboard center so CSS stage-centering keeps A.1.
   *
   * Asymmetric edge-grow (growPasteboardToFit) shifts the board center away from
   * the hole → free-rotate / zoom / match look like the crop frame "moved".
   * Grow symmetrically around the hole instead (never shrink).
   */
  function ensureCropPasteboardCoverage(): { dx: number; dy: number; grown: boolean } {
    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !img || !session?.active) return { dx: 0, dy: 0, grown: false }

    const margin = 40
    let totalDx = 0
    let totalDy = 0
    let grown = false

    // Second pass covers overflow exposed by the centering shift.
    for (let pass = 0; pass < 2; pass++) {
      const b = imageSceneBounds(img)
      const view = viewportDocRectAroundHole(session)
      let left = b.left
      let top = b.top
      let right = b.right
      let bottom = b.bottom
      if (view) {
        left = Math.min(left, view.left)
        top = Math.min(top, view.top)
        right = Math.max(right, view.left + view.width)
        bottom = Math.max(bottom, view.top + view.height)
      }

      const cx = session.frameLeft + session.frameW / 2
      const cy = session.frameTop + session.frameH / 2
      const curW = canvas.getWidth()
      const curH = canvas.getHeight()

      // Half-extent from hole: union coverage + keep existing board (no shrink).
      const halfW = Math.max(margin, cx - left, right - cx, cx, curW - cx)
      const halfH = Math.max(margin, cy - top, bottom - cy, cy, curH - cy)
      const newW = Math.min(MAX_PASTEBOARD_EDGE, Math.max(curW, Math.ceil(halfW * 2)))
      const newH = Math.min(MAX_PASTEBOARD_EDGE, Math.max(curH, Math.ceil(halfH * 2)))
      // Keep hole on integer doc px (odd frameH + even board must not land on *.5).
      const nextLeft = Math.round((newW - session.frameW) / 2)
      const nextTop = Math.round((newH - session.frameH) / 2)
      const dx = nextLeft - session.frameLeft
      const dy = nextTop - session.frameTop

      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && newW === curW && newH === curH) {
        break
      }

      if (dx || dy) {
        img.set({
          left: (img.left || 0) + dx,
          top: (img.top || 0) + dy,
        })
        session.frameLeft = nextLeft
        session.frameTop = nextTop
        totalDx += dx
        totalDy += dy
      }
      if (newW !== curW || newH !== curH) {
        syncDocumentSize(newW, newH)
        grown = true
      } else if (dx || dy) {
        grown = true
      }
    }

    if (grown || totalDx || totalDy) syncCropFrameToWorkspace()
    return {
      dx: totalDx,
      dy: totalDy,
      grown: grown || Math.abs(totalDx) > 0 || Math.abs(totalDy) > 0,
    }
  }

  function setInteractive(enabled: boolean) {
    const canvas = canvasRef.value
    if (!canvas) return
    const cropping = isCropping()
    canvas.selection = enabled && !cropping
    // Crop: overlay owns pointers — never let Fabric retarget the main image.
    canvas.skipTargetFind = !enabled || cropping
    canvas.getObjects().forEach((obj) => {
      const isMain = (obj as FabricObject & { ttMain?: boolean }).ttMain
      if (isMain) {
        if (cropping) enableCropImage(obj as FabricImage)
        else lockMainImage(obj as FabricImage)
        return
      }
      obj.selectable = enabled && !cropping
      obj.evented = enabled && !cropping
    })
    if (!enabled || cropping) {
      canvas.isDrawingMode = false
      canvas.discardActiveObject()
    }
    canvas.requestRenderAll()
  }

  async function loadFromUrl(
    url: string,
    opts?: {
      /**
       * When false after decode, skip clearing/painting the stage.
       * Lets callers abort stale work (e.g. leave compose) without blocking UI.
       */
      isCurrent?: () => boolean
    },
  ) {
    const canvas = canvasRef.value
    if (!canvas) return
    const stillCurrent = () => opts?.isCurrent?.() !== false
    if (!stillCurrent()) return

    // Decode off the stage first — stale jobs bail out before mutating pixels.
    const img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' })
    if (!stillCurrent() || canvasRef.value !== canvas) return

    canvas.clear()
    annotationClipboard = null
    clearAllCropSnapState()
    cropSession = null
    straightenSession = null
    workspace.setCropping(false)
    workspace.setShapeBleed(SHAPE_CANVAS_BLEED)
    canvas.clipPath = undefined
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    const width = img.width || 1
    const height = img.height || 1
    ;(img as FabricObject & { ttMain?: boolean }).ttMain = true
    img.set({
      selectable: false,
      evented: false,
      originX: 'left',
      originY: 'top',
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
    })
    // Keep meta tied to the bitmap *before* syncDocumentSize. Otherwise a zoom /
    // bleed watcher can resize Fabric back to the previous browse size while the
    // document card already shows the new paper size (half-blank compose stage).
    if (
      workspace.meta &&
      (workspace.meta.width !== width || workspace.meta.height !== height)
    ) {
      workspace.updateMeta({ width, height })
    }
    syncDocumentSize(width, height)
    canvas.add(img)
    // Keep document image under overlays
    canvas.sendObjectToBack(img)
    syncScaleRendering()
    fitToView()
    history.reset(history.snapshot(canvas))
    history.push()
  }

  async function replaceMainFromUrl(
    url: string,
    opts?: { fit?: boolean; history?: boolean; light?: boolean },
  ) {
    const canvas = canvasRef.value
    if (!canvas) return
    // Drop overlays — frame switch already baked them; keep canvas clean.
    for (const obj of annotationObjects()) canvas.remove(obj)
    const prev = getMainImage()
    let img: FabricImage
    try {
      img = await FabricImage.fromURL(url)
    } catch {
      img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' })
    }
    const width = img.width || 1
    const height = img.height || 1
    ;(img as FabricObject & { ttMain?: boolean }).ttMain = true
    lockMainImage(img)
    img.set({
      originX: 'left',
      originY: 'top',
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
    })
    if (prev) canvas.remove(prev)
    syncDocumentSize(width, height)
    workspace.updateMeta({ width, height })
    canvas.add(img)
    canvas.sendObjectToBack(img)
    workspace.setShapeBleed(SHAPE_CANVAS_BLEED)
    syncScaleRendering()
    if (opts?.fit !== false) fitToView()
    else canvas.requestRenderAll()
    if (opts?.history) {
      history.push()
    } else if (opts?.light) {
      // Frame scrub: never JSON-serialize the bitmap into the undo seed.
      history.reset()
    } else {
      history.reset(history.snapshot(canvas))
      history.push()
    }
  }

  function paintSourceOntoCanvas(
    target: HTMLCanvasElement,
    source: CanvasImageSource | Uint8ClampedArray,
    width: number,
    height: number,
  ) {
    const ctx = target.getContext('2d')
    if (!ctx) throw new Error('2d context unavailable')
    if (source instanceof Uint8ClampedArray) {
      // ImageData needs ArrayBuffer-backed data — copy once then upload.
      const pixels = new Uint8ClampedArray(source)
      ctx.putImageData(new ImageData(pixels, width, height), 0, 0)
      return
    }
    // Canvas/ImageBitmap/Image → GPU blit (orders of magnitude faster than putImageData).
    ctx.drawImage(source, 0, 0, width, height)
  }

  function ttPerfEnabled() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('ttPerf') === '1'
    } catch {
      return false
    }
  }

  /**
   * Fast animation scrub / playback: keep the same FabricImage object.
   * Prefer drawImage from a cached frame surface; rgba uses putImageData.
   */
  async function swapMainFromPixels(
    source: CanvasImageSource | Uint8ClampedArray,
    width: number,
    height: number,
  ) {
    const canvas = canvasRef.value
    if (!canvas) return
    const t0 = ttPerfEnabled() ? performance.now() : 0
    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))
    const prev = getMainImage()
    const cropping = Boolean(cropSession?.active)
    let path = 'boot'

    if (prev) {
      const el = prev.getElement?.() as CanvasImageSource | undefined
      if (el instanceof HTMLCanvasElement && el.width === w && el.height === h) {
        // Never drawImage a canvas onto itself.
        if (el === source) {
          prev.set({ dirty: true })
          canvas.requestRenderAll()
          return
        }
        paintSourceOntoCanvas(el, source, w, h)
        path = source instanceof Uint8ClampedArray ? 'put-same' : 'draw-same'
        prev.set({ dirty: true, width: w, height: h })
        if (!cropping) {
          const needsReset =
            (prev.left ?? 0) !== 0 ||
            (prev.top ?? 0) !== 0 ||
            (prev.scaleX ?? 1) !== 1 ||
            (prev.scaleY ?? 1) !== 1 ||
            (prev.angle ?? 0) !== 0 ||
            Boolean(prev.flipX) ||
            Boolean(prev.flipY) ||
            prev.originX !== 'left' ||
            prev.originY !== 'top'
          if (needsReset) {
            prev.set({
              originX: 'left',
              originY: 'top',
              left: 0,
              top: 0,
              scaleX: 1,
              scaleY: 1,
              angle: 0,
              flipX: false,
              flipY: false,
            })
          }
          history.reset()
        } else if (cropSession) {
          cropSession.image = snapshotMainImage(prev)
        }
        canvas.requestRenderAll()
        if (t0) console.info(`[ttPerf] swapMain ${path} ${(performance.now() - t0).toFixed(1)}ms ${w}x${h}`)
        return
      }

      const nextEl = document.createElement('canvas')
      nextEl.width = w
      nextEl.height = h
      paintSourceOntoCanvas(nextEl, source, w, h)
      path = source instanceof Uint8ClampedArray ? 'put-setEl' : 'draw-setEl'
      const prevW = Math.round(prev.width || 0)
      const prevH = Math.round(prev.height || 0)
      prev.setElement(nextEl, { width: w, height: h })
      if (!cropping) {
        prev.set({
          originX: 'left',
          originY: 'top',
          left: 0,
          top: 0,
          scaleX: 1,
          scaleY: 1,
          angle: 0,
          flipX: false,
          flipY: false,
          dirty: true,
        })
        lockMainImage(prev)
        if (prevW !== w || prevH !== h) {
          syncDocumentSize(w, h)
          workspace.updateMeta({ width: w, height: h })
        }
        history.reset()
      } else if (cropSession) {
        if (prevW !== w || prevH !== h) {
          coverImageToFrame(
            prev,
            cropSession.frameLeft,
            cropSession.frameTop,
            cropSession.frameW,
            cropSession.frameH,
          )
        }
        cropSession.image = snapshotMainImage(prev)
        lockMainImage(prev)
      }
      canvas.requestRenderAll()
      if (t0) console.info(`[ttPerf] swapMain ${path} ${(performance.now() - t0).toFixed(1)}ms ${w}x${h}`)
      return
    }

    // No main image yet — create once, then later scrubs reuse it.
    const boot = document.createElement('canvas')
    boot.width = w
    boot.height = h
    paintSourceOntoCanvas(boot, source, w, h)
    const img = new FabricImage(boot, {
      originX: 'left',
      originY: 'top',
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
    })
    ;(img as FabricObject & { ttMain?: boolean }).ttMain = true
    lockMainImage(img)
    syncDocumentSize(w, h)
    workspace.updateMeta({ width: w, height: h })
    canvas.add(img)
    canvas.sendObjectToBack(img)
    syncScaleRendering()
    canvas.requestRenderAll()
    if (t0) console.info(`[ttPerf] swapMain ${path} ${(performance.now() - t0).toFixed(1)}ms ${w}x${h}`)
  }

  /** Playback-only swap: prefer in-place pixels when caller has rgba; URL fallback. */
  async function swapMainForPlayback(url: string) {
    const canvas = canvasRef.value
    if (!canvas) return
    const prev = getMainImage()
    if (prev) {
      try {
        await prev.setSrc(url)
        prev.set({
          originX: 'left',
          originY: 'top',
          left: prev.left ?? 0,
          top: prev.top ?? 0,
          scaleX: prev.scaleX ?? 1,
          scaleY: prev.scaleY ?? 1,
          angle: prev.angle ?? 0,
          flipX: Boolean(prev.flipX),
          flipY: Boolean(prev.flipY),
          dirty: true,
        })
        lockMainImage(prev)
        canvas.requestRenderAll()
        return
      } catch {
        // fall through to recreate
      }
    }
    let img: FabricImage
    try {
      img = await FabricImage.fromURL(url)
    } catch {
      img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' })
    }
    ;(img as FabricObject & { ttMain?: boolean }).ttMain = true
    lockMainImage(img)
    img.set({
      originX: 'left',
      originY: 'top',
      left: prev?.left ?? 0,
      top: prev?.top ?? 0,
      scaleX: prev?.scaleX ?? 1,
      scaleY: prev?.scaleY ?? 1,
      angle: prev?.angle ?? 0,
      flipX: Boolean(prev?.flipX),
      flipY: Boolean(prev?.flipY),
    })
    if (prev) canvas.remove(prev)
    canvas.add(img)
    canvas.sendObjectToBack(img)
    syncScaleRendering()
    canvas.requestRenderAll()
  }

  async function commitPendingEdits(opts?: { history?: boolean }) {
    if (isCropping()) await applyCrop()
    // Compose keeps overlays on the paper; the edit stack replays them per page.
    if (isComposeMode(workspace.mode)) return
    // Frame-bake / cache paths pass history:false; panel Apply keeps a undo step.
    if (annotationObjects().length > 0) {
      await flattenAnnotationsIntoMain({ history: opts?.history === true })
    }
  }

  /** Bake filter stack into pixels so the next round of tone/filter can stack. */
  async function bakeFiltersIntoMain() {
    const canvas = canvasRef.value
    const img = getMainImage()
    if (!canvas || !img || !img.filters?.length) return false

    // Ensure the live filter bitmap is complete (tiling-safe), then copy pixels
    // 1:1 — avoid toCanvasElement, which can re-enter stock filter/cache paths.
    applyFabricImageFilters(img)
    syncMainImageSizeFromElement(img)
    const filteredEl = mainImagePixelCanvas(img)
    if (!filteredEl) return false
    const srcW = Math.max(1, filteredEl.width)
    const srcH = Math.max(1, filteredEl.height)
    const dataUrl = filteredEl.toDataURL('image/png')
    const next = await FabricImage.fromURL(dataUrl)
    // Tag before canvas.add — object:added installs the annotation document clip,
    // which would otherwise treat an untagged bake result as an overlay.
    ;(next as FabricObject & { ttMain?: boolean }).ttMain = true
    lockMainImage(next)
    // Force logical size from the baked bitmap — fromURL can disagree with meta.
    next.set({
      originX: 'left',
      originY: 'top',
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
      angle: 0,
      flipX: false,
      flipY: false,
      width: srcW,
      height: srcH,
    })

    const docW = Math.max(1, Math.round(srcW))
    const docH = Math.max(1, Math.round(srcH))
    canvas.remove(img)
    syncDocumentSize(docW, docH)
    canvas.add(next)
    canvas.sendObjectToBack(next)
    syncScaleRendering()
    workspace.updateMeta({ width: docW, height: docH })
    fitToView()
    history.push()
    markEditDirty()
    canvas.requestRenderAll()
    return true
  }

  function hasAnnotationOverlays() {
    return annotationObjects().length > 0
  }

  /** Clear crop chrome only — no pose restore / fit (next replace owns the stage). */
  function abortCropSession() {
    clearAllCropSnapState()
    cropSession = null
    cropSessionDirty = false
    straightenSession = null
    pendingAdjustRecipe = null
    workspace.setCropping(false)
    const canvas = canvasRef.value
    if (canvas) {
      canvas.clipPath = undefined
      canvas.discardActiveObject()
    }
  }

  /** Scale the selection/document view to the stage (crop frame stays fixed on screen). */
  function fitViewToStage() {
    const box = containerRef.value
    const cropping = isCropping() && cropSession
    const width =
      (cropping && cropSession?.frameW) ||
      workspace.canvasWidth ||
      canvasRef.value?.getWidth() ||
      0
    const height =
      (cropping && cropSession?.frameH) ||
      workspace.canvasHeight ||
      canvasRef.value?.getHeight() ||
      0
    // Fit the document card only — control bleed overhangs outside the card.
    if (!box || !width || !height) return
    const pad = 72
    const availW = Math.max(120, box.clientWidth - pad)
    const availH = Math.max(120, box.clientHeight - pad)
    // Crop selection stays visually centered and ~75% of the viewport.
    const fill = cropping ? 0.75 : 1
    let scale = Math.min((availW * fill) / width, (availH * fill) / height, cropping ? 8 : 1)
    // Keep viewport-in-doc within pasteboard cap so ensureCropPasteboardCoverage
    // cannot allocate a blanking-sized canvas after a large handle resize.
    if (cropping) {
      const minZ = Math.max(box.clientWidth, box.clientHeight) / MAX_PASTEBOARD_EDGE
      scale = Math.max(scale, minZ)
    }
    workspace.setZoom(Math.min(8, Math.max(0.05, scale)), 'fit')
    // Always bump so CanvasStage recenters even when zoom value is unchanged.
    workspace.bumpFitLayout()
    // Zoom change grows the viewport in doc space — re-cover + keep hole centered.
    if (cropping) {
      ensureCropPasteboardCoverage()
      syncCropFrameToWorkspace()
    } else {
      syncFabricDisplaySize()
    }
    canvasRef.value?.requestRenderAll()
  }

  /** Public fit: while cropping, reset the image to cover the selection; otherwise fit the view. */
  function fitToView() {
    if (isCropping() && cropSession) {
      const img = getMainImage()
      if (img) {
        coverImageToFrame(
          img,
          cropSession.frameLeft,
          cropSession.frameTop,
          cropSession.frameW,
          cropSession.frameH,
        )
        afterCropImageTransform({ scale: true, snap: false })
      }
      fitViewToStage()
      return
    }
    fitViewToStage()
  }

  /** Resolve absolute crop-image scale for wheel / slider zoom. */
  function resolveCropZoomTarget(
    img: FabricImage,
    session: NonNullable<typeof cropSession>,
    prevAbs: number,
    proposed: number,
    enableSnap = true,
  ) {
    const zoomingIn = proposed > prevAbs + 1e-9
    const zoomingOut = proposed < prevAbs - 1e-9
    if (zoomingIn) {
      cropEdgeHold = { x: null, y: null }
      cropCoverHold = false
    }
    const edged =
      zoomingOut && (cropEdgeHold.x != null || cropEdgeHold.y != null)
    // Edge-pinned zoom-out keeps the pivot side; do not floor at cover (A.6.2).
    const target = edged
      ? proposed
      : enableSnap
        ? softSnapCoverScale(img, session, prevAbs, proposed)
        : proposed
    if (edged || !enableSnap) cropCoverHold = false
    return { target, edged, zoomingOut }
  }

  function setCropImageZoomRatio(ratio: number, opts?: { snap?: boolean }) {
    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !img || !session?.active) return
    const enableSnap = opts?.snap !== false
    const cur = Math.max(Math.abs(img.scaleX || 1), Math.abs(img.scaleY || 1))
    const proposed = Math.min(8, Math.max(0.05, ratio))
    const { target, edged } = resolveCropZoomTarget(
      img,
      session,
      cur,
      proposed,
      enableSnap,
    )
    applyCropImageScaleAbs(img, session, target)
    // scale:false — cover floor would undo under-cover zoom (A.6.2).
    afterCropImageTransform({
      scale: false,
      snap: enableSnap,
      live: true,
      pinHeld: edged,
    })
  }

  function setZoom(zoom: number, _center = true) {
    // During crop, zoom controls the image under a fixed selection — not the view scale.
    if (isCropping()) {
      setCropImageZoomRatio(zoom)
      return
    }
    const z = Math.min(8, Math.max(0.05, zoom))
    workspace.setZoom(z, 'viewport')
    // Edit frame is screen-sized; keep Fabric CSS in lockstep with zoom.
    syncFabricDisplaySize()
    canvasRef.value?.requestRenderAll()
  }

  /** 常用 panel may arm text/line/rect/circle without opening the annotate rail. */
  function isCommonQuickAnnotate() {
    return (
      editor.activeTool === 'common' && isCommonAnnotateLayout(editor.annotateLayout)
    )
  }

  /** Create tools live: full annotate rail, or 常用 quick-add shortcuts. */
  function isAnnotateToolActive() {
    return editor.activeTool === 'annotate' || isCommonQuickAnnotate()
  }

  /** Keep overlays unbaked while browsing 常用 (filter / adjust / matting shortcuts). */
  function isAnnotateOverlaySession() {
    return editor.activeTool === 'annotate' || editor.activeTool === 'common'
  }

  /** Esc / right-click cancel: any non-select annotate layout (incl. cutout). */
  function isAnnotateCreateArmed() {
    return isAnnotateToolActive() && editor.annotateLayout !== 'select'
  }

  /**
   * Continuous create (not cutout): existing annotations must not steal hover / click.
   * Pick & transform resume only in `select` (or after Esc / right-click → select).
   */
  function lockAnnotationsForContinuousCreate() {
    const canvas = canvasRef.value
    if (!canvas) return
    clearAnnotateHoverHighlight()
    canvas.selection = false
    // Keep the in-edit textbox interactive; lock everything else.
    if (isEditingAnnotationText()) {
      const active = canvas.getActiveObject()
      for (const obj of annotationObjects()) {
        if (obj === active) {
          obj.set({ selectable: true, evented: true })
          continue
        }
        obj.set({ selectable: false, evented: false })
      }
      return
    }
    canvas.discardActiveObject()
    editor.selectedDetailLayout = null
    for (const obj of annotationObjects()) {
      obj.set({ selectable: false, evented: false })
    }
  }

  /** Select / cutout: annotations accept hit-testing again. */
  function unlockAnnotationHitTesting(opts?: { selection?: boolean }) {
    const canvas = canvasRef.value
    if (!canvas || isCropping()) return
    for (const obj of annotationObjects()) {
      obj.set({ selectable: true, evented: true })
    }
    canvas.selection = opts?.selection !== false
  }

  /** Seal a just-created overlay so continuous create keeps ignoring it. */
  function sealCreatedAnnotation(obj: FabricObject) {
    const continuous =
      isAnnotateToolActive() && isContinuousAnnotateCreate(editor.annotateLayout)
    obj.set({ selectable: !continuous, evented: !continuous })
    canvasRef.value?.discardActiveObject()
  }

  function isPointerSelectFamily(layout: AnnotateLayout = editor.annotateLayout) {
    return layout === 'select' || layout === 'selectRect' || layout === 'selectFree'
  }

  /** Filter / tone / common / matting: view-only — no object drag or transform handles. */
  function isViewOnlyTool(tool: typeof editor.activeTool) {
    if (isCommonQuickAnnotate()) return false
    return tool === 'filter' || tool === 'tone' || tool === 'common' || tool === 'matting'
  }

  function lockCanvasInteraction() {
    const canvas = canvasRef.value
    if (!canvas) return
    canvas.isDrawingMode = false
    canvas.selection = false
    canvas.skipTargetFind = true
    canvas.discardActiveObject()
    canvas.getObjects().forEach((obj) => {
      const isMain = (obj as FabricObject & { ttMain?: boolean }).ttMain
      if (isMain) {
        lockMainImage(obj as FabricImage)
        return
      }
      obj.set({
        selectable: false,
        evented: false,
        hasControls: false,
        hasBorders: false,
      })
    })
    canvas.requestRenderAll()
  }

  function applyToolEffects() {
    const canvas = canvasRef.value
    if (!canvas) return
    const tool = editor.activeTool
    const layout = editor.annotateLayout
    const brushArmed = tool === 'annotate' && isBrushLayout(layout)
    canvas.isDrawingMode = brushArmed
    if (brushArmed) {
      canvas.freeDrawingBrush = createAnnotateBrush(
        canvas,
        layout,
        brushParamsFromEditor(editor),
      )
    }
    // Leaving Adjust commits the crop (same as Apply).
    if (tool !== 'adjust' && isCropping()) {
      void applyCrop()
    }
    // Leaving Add / 常用 bakes overlays into the main image (§0). startCrop awaits
    // the same inflight promise so annotate → adjust cannot race a half-baked board.
    if (!isAnnotateOverlaySession() && !isCropping() && annotationObjects().length > 0) {
      void flattenAnnotationsIntoMain()
    }
    if (isViewOnlyTool(tool)) {
      canvas.defaultCursor = 'default'
      canvas.hoverCursor = 'move'
      lockCanvasInteraction()
      return
    }
    if (isInteractiveMode() && !isCropping()) {
      setInteractive(true)
    }
    if (isAnnotateToolActive() && isContinuousAnnotateCreate(layout)) {
      // Continuous create: ignore existing annotations until back to select.
      lockAnnotationsForContinuousCreate()
      if (isStampLayout()) {
        canvas.defaultCursor = 'copy'
        canvas.hoverCursor = 'copy'
      } else if (isDragDrawLayout()) {
        const drawCursor = editor.annotateLayout === 'text' ? 'text' : 'crosshair'
        canvas.defaultCursor = drawCursor
        canvas.hoverCursor = drawCursor
      } else {
        canvas.defaultCursor = 'crosshair'
        canvas.hoverCursor = 'crosshair'
        canvas.freeDrawingCursor = 'crosshair'
      }
      return
    }
    if (isAnnotateToolActive() && isCutoutAnnotateLayout(layout)) {
      // Cutout: keep hit-testing so users can move overlays without leaving cut.
      unlockAnnotationHitTesting({ selection: false })
      canvas.defaultCursor = 'crosshair'
      canvas.hoverCursor = 'move'
      return
    }
    if (isAnnotateToolActive() && layout === 'select') {
      unlockAnnotationHitTesting({ selection: true })
      clearAnnotateHoverHighlight()
      canvas.defaultCursor = 'default'
      canvas.hoverCursor = 'move'
      return
    }
    clearAnnotateHoverHighlight()
    canvas.defaultCursor = 'default'
    canvas.hoverCursor = 'move'
  }

  /**
   * Two-point drag layouts: press–drag diagonal (or line endpoints) to size.
   * Shape-group tools all use this; stickers stay click/stamp.
   * 常用 quick-add only arms text/line/rect/circle (see isCommonQuickAnnotate).
   */
  function isDragDrawLayout() {
    if (!isAnnotateToolActive()) return false
    const layout = editor.annotateLayout
    return (
      layout === 'rect' ||
      layout === 'circle' ||
      layout === 'triangle' ||
      layout === 'line' ||
      layout === 'text' ||
      layout === 'arrow' ||
      layout === 'star' ||
      layout === 'heart' ||
      layout === 'location' ||
      layout === 'polygon'
    )
  }

  /** Sticker: click empty canvas to place (import may auto-insert once). */
  function isStampLayout() {
    return editor.activeTool === 'annotate' && editor.annotateLayout === 'sticker'
  }

  type AnnotationObject = FabricObject & { ttMain?: boolean }

  /**
   * True when the pointer is on an annotation or its transform handles.
   * Cutout yields to move/resize; continuous create never calls this.
   */
  function pointerOnAnnotation(
    canvas: Canvas,
    e: Event,
    target?: FabricObject | null,
  ): boolean {
    const hit = target as (AnnotationObject & OverlayObject) | null | undefined
    // Ignore the sticker follow-ghost (ttGhost) — it is not a real annotation.
    if (hit && !hit.ttMain && !hit.ttGhost) return true
    const transforming = canvas._currentTransform?.target as
      | (AnnotationObject & OverlayObject)
      | undefined
    if (transforming && !transforming.ttMain && !transforming.ttGhost) return true
    const active = canvas.getActiveObject() as (AnnotationObject & OverlayObject) | undefined
    if (!active || active.ttMain || active.ttGhost) return false
    return Boolean(active.findControl(canvas.getViewportPoint(e as TPointerEvent)))
  }

  function isAnnotationTarget(obj: FabricObject | null | undefined) {
    return Boolean(obj && !(obj as AnnotationObject).ttMain && !(obj as OverlayObject).ttGhost)
  }

  function annotationControlCursor(canvas: Canvas, _e: Event): string | null {
    const transform = (
      canvas as Canvas & {
        _currentTransform?: {
          action?: string
          corner?: string
          target: AnnotationObject
        } | null
      }
    )._currentTransform
    if (transform && !transform.target.ttMain && transform.action && transform.action !== 'drag') {
      const key = transform.corner
      const control = key ? transform.target.controls?.[key] : undefined
      if (key && control) {
        return cursorForAnnotationControl(transform.target, key, control, {
          dragging: true,
        })
      }
    }
    const active = canvas.getActiveObject() as AnnotationObject | undefined
    if (!active || active.ttMain) return null
    const hit = active.findControl(canvas.getViewportPoint(_e as TPointerEvent))
    if (!hit) return null
    return cursorForAnnotationControl(active, hit.key, hit.control)
  }

  function clearAnnotateHoverHighlight() {
    if (!annotateHoverTarget) return
    annotateHoverTarget = null
    canvasRef.value?.requestRenderAll()
  }

  /**
   * Cutout only: hover an unselected annotation → move cursor + highlight box.
   * Continuous create (§E.4) clears chrome and never paints hover.
   */
  function syncAnnotateHoverHighlight(
    canvas: Canvas,
    target: FabricObject | null | undefined,
    opts?: { drawing?: boolean },
  ) {
    if (
      opts?.drawing ||
      !isAnnotateToolActive() ||
      !isCutoutAnnotateLayout(editor.annotateLayout)
    ) {
      clearAnnotateHoverHighlight()
      return
    }
    const active = canvas.getActiveObject()
    const next =
      isAnnotationTarget(target) && target !== active ? (target as FabricObject) : null
    if (next === annotateHoverTarget) return
    annotateHoverTarget = next
    canvas.requestRenderAll()
  }

  function paintAnnotateHoverHighlight(ctx: CanvasRenderingContext2D) {
    const hover = annotateHoverTarget
    const canvas = canvasRef.value
    if (
      !hover ||
      !canvas ||
      !isAnnotateToolActive() ||
      !isCutoutAnnotateLayout(editor.annotateLayout)
    ) {
      return
    }
    if (hover === canvas.getActiveObject()) return
    applySelectionControlScreenSize(hover)
    const z = Math.max(1e-9, workspace.zoom)
    hover._renderControls(ctx, {
      hasControls: false,
      hasBorders: true,
      borderColor: 'rgba(71, 135, 240, 0.95)',
      borderDashArray: [6 / z, 4 / z],
    })
  }

  /** Cutout idle pointer: stretch/rotate cursors, or move + hover on body. */
  function trackCutoutDrawHover(canvas: Canvas, e: Event, cutting: boolean) {
    if (cutting) {
      syncAnnotateHoverHighlight(canvas, null, { drawing: true })
      return
    }
    const controlCursor = annotationControlCursor(canvas, e)
    if (controlCursor) {
      canvas.setCursor(controlCursor)
      syncAnnotateHoverHighlight(canvas, null)
      return
    }
    const { target } = canvas.findTarget(e as TPointerEvent)
    if (pointerOnAnnotation(canvas, e, target)) {
      canvas.setCursor('move')
      syncAnnotateHoverHighlight(canvas, target)
      return
    }
    syncAnnotateHoverHighlight(canvas, null)
  }

  afterHistoryRestore = rebindMainImageAfterHistory

  function flip(axis: 'x' | 'y') {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    if (axis === 'x') img.set('flipX', !img.flipX)
    else img.set('flipY', !img.flipY)
    if (isCropping() && cropSession) {
      // Flip belongs to the rotate group — follow match/free cover logic.
      const owned = !straightenSession
      if (owned) beginCropStraighten()
      applyCropStraightenAngle(img.angle || 0)
      if (owned) endCropStraighten({ history: false })
    } else {
      img.set({ left: 0, top: 0, originX: 'left', originY: 'top' })
      canvas.requestRenderAll()
    }
    history.push()
    markEditDirty()
  }

  function fitMainToDocument() {
    const canvas = canvasRef.value
    const img = getMainImage()
    if (!canvas || !img) return
    img.setCoords()
    const bound = img.getBoundingRect()
    const width = Math.max(1, Math.ceil(bound.width))
    const height = Math.max(1, Math.ceil(bound.height))
    syncDocumentSize(width, height)
    img.set({
      left: width / 2,
      top: height / 2,
      originX: 'center',
      originY: 'center',
    })
    workspace.updateMeta({ width, height })
    canvas.requestRenderAll()
    fitToView()
  }

  /**
   * Rotate the main image around an absolute canvas pivot so the pixel under
   * that point stays put (crop straighten uses the selection center).
   */
  function rotateImageAroundPivot(
    img: FabricImage,
    nextAngle: number,
    pivotX: number,
    pivotY: number,
  ) {
    if (img.originX !== 'center' || img.originY !== 'center') {
      const c = img.getCenterPoint()
      img.set({ originX: 'center', originY: 'center', left: c.x, top: c.y })
    }
    const prev = img.angle || 0
    const rad = ((nextAngle - prev) * Math.PI) / 180
    const dx = (img.left || 0) - pivotX
    const dy = (img.top || 0) - pivotY
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    img.set({
      angle: nextAngle,
      left: pivotX + dx * cos - dy * sin,
      top: pivotY + dx * sin + dy * cos,
    })
  }

  /** Scale about a pivot so cover growth does not drift the selection center. */
  function scaleImageAroundPivot(img: FabricImage, factor: number, pivotX: number, pivotY: number) {
    if (Math.abs(factor - 1) < 1e-6) return
    const sx = img.scaleX || 1
    const sy = img.scaleY || 1
    const dx = (img.left || 0) - pivotX
    const dy = (img.top || 0) - pivotY
    img.set({
      originX: 'center',
      originY: 'center',
      scaleX: sx * factor,
      scaleY: sy * factor,
      left: pivotX + dx * factor,
      top: pivotY + dy * factor,
    })
  }

  function beginCropStraighten() {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) return
    const mode = workspace.cropRotateMode
    if (img.originX !== 'center' || img.originY !== 'center') {
      const c = img.getCenterPoint()
      img.set({ originX: 'center', originY: 'center', left: c.x, top: c.y })
    }
    // Size mode: if the image was zoomed in, shrink it first so the containing
    // frame (and later rotated growth) can stay on-stage at the frozen view zoom.
    if (mode === 'size') {
      fitSizeModeScaleToStage(
        img,
        session,
        img.scaleX || 1,
        img.scaleY || 1,
        img.angle || 0,
      )
      syncCropFrameToWorkspace({ meta: false })
    }
    // Reserve worst-case board BEFORE capturing base pose so live frames never
    // setDimensions (that clear+resize is what made the stage flicker).
    const reserved = preallocateStraightenPasteboard(mode)
    // Live selection center — pasteboard may have recentered during reserve.
    const pivotX = session.frameLeft + session.frameW / 2
    const pivotY = session.frameTop + session.frameH / 2
    if (mode === 'match' || mode === 'internal' || mode === 'size') {
      // Match/internal/size keep image center on the crop center for stable math.
      img.set({ left: pivotX, top: pivotY })
    }
    // objectCaching only helps when the bitmap transform is stable. Match/internal
    // (and size) change angle±scale every slider tick — rebuilding the cache each
    // frame is slower than drawing the image directly onto the pasteboard.
    img.set({ objectCaching: mode === 'free' })
    straightenSession = {
      mode,
      baseAngle: img.angle || 0,
      baseLeft: img.left || 0,
      baseTop: img.top || 0,
      baseScaleX: img.scaleX || 1,
      baseScaleY: img.scaleY || 1,
      pivotX,
      pivotY,
      boardReserved: true,
    }
    if (reserved.grown) canvasRef.value?.requestRenderAll()
  }

  function endCropStraighten(opts?: { history?: boolean }) {
    straightenSession = null
    const img = getMainImage()
    // Restore crop default (enableCropImage uses objectCaching:false for crisp idle).
    if (img) img.set({ objectCaching: false })
    // Last live frame already applied the committed angle/scale.
    syncCropImageZoom()
    syncCropFrameToWorkspace()
    ensureCropPasteboardCoverage()
    // B.2: re-latch snap pins from the final pose (skipped mid-drag for perf).
    latchEdgeHoldsFromPose()
    syncCropSnapEdges()
    // Pasteboard may have grown with angle; recenter so the hole stays stage-centered (A.1).
    fitViewToStage()
    touchCropSession()
    markEditDirty()
    if (opts?.history !== false) history.push()
  }

  function applyCropStraightenAngle(nextAngle: number) {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) return

    const gesture = straightenSession
    // Always use the live crop center (layout may have shifted the pasteboard).
    const pivotX = session.frameLeft + session.frameW / 2
    const pivotY = session.frameTop + session.frameH / 2
    const mode = gesture?.mode ?? workspace.cropRotateMode

    if (mode === 'match') {
      // Always exact cover: enlarge or shrink with angle so the crop stays matched.
      const sx = img.scaleX || 1
      const sy = img.scaleY || 1
      const signX = sx < 0 ? -1 : 1
      const signY = sy < 0 ? -1 : 1
      img.set({
        originX: 'center',
        originY: 'center',
        left: pivotX,
        top: pivotY,
        angle: nextAngle,
      })
      const target = minCenteredCoverScale(img, session.frameW, session.frameH)
      img.set({
        scaleX: signX * target,
        scaleY: signY * target,
        left: pivotX,
        top: pivotY,
      })
    } else if (mode === 'internal') {
      // Frame fixed; scale image down/up so the whole bitmap fits inside (contain).
      const sx = img.scaleX || 1
      const sy = img.scaleY || 1
      const signX = sx < 0 ? -1 : 1
      const signY = sy < 0 ? -1 : 1
      img.set({
        originX: 'center',
        originY: 'center',
        left: pivotX,
        top: pivotY,
        angle: nextAngle,
      })
      const target = maxCenteredContainScale(img, session.frameW, session.frameH) * 0.998
      img.set({
        scaleX: signX * Math.max(target, 1e-6),
        scaleY: signY * Math.max(target, 1e-6),
        left: pivotX,
        top: pivotY,
      })
    } else if (mode === 'size') {
      // Expand crop to contain the rotated image. Base scale is the gesture-start
      // scale (B.1); if the hole would spill the stage at the frozen view zoom,
      // shrink the image for this angle only (base is restored when it fits again).
      const baseSx = gesture?.baseScaleX ?? img.scaleX ?? 1
      const baseSy = gesture?.baseScaleY ?? img.scaleY ?? 1
      fitSizeModeScaleToStage(img, session, baseSx, baseSy, nextAngle)
      syncCropFrameToWorkspace(gesture ? { meta: false } : undefined)
    } else {
      // Free: rotate about the crop center only — no cover/contain auto-scale
      // (match / internal / size own those behaviors).
      if (gesture) {
        img.set({
          originX: 'center',
          originY: 'center',
          left: gesture.baseLeft,
          top: gesture.baseTop,
          scaleX: gesture.baseScaleX,
          scaleY: gesture.baseScaleY,
          angle: gesture.baseAngle,
        })
      }
      rotateImageAroundPivot(img, nextAngle, pivotX, pivotY)
    }

    workspace.setCropAngle(nextAngle)
    // Live gesture with pre-reserved board: skip ensure (avoids setDimensions
    // flicker). One-shot / fallback still covers A.2.2.
    let fit = { dx: 0, dy: 0, grown: false }
    if (!straightenSession?.boardReserved) {
      fit = ensureCropPasteboardCoverage()
      if (straightenSession && (fit.dx || fit.dy)) {
        straightenSession.baseLeft += fit.dx
        straightenSession.baseTop += fit.dy
        straightenSession.pivotX += fit.dx
        straightenSession.pivotY += fit.dy
      }
    }
    const canvas = canvasRef.value
    // Match mode scale changes every degree — defer zoom readout to gesture end.
    if (!straightenSession) syncCropImageZoom()
    // Size mode already synced above; other modes only when board moved.
    // Live gestures skip panel meta (endCropStraighten writes it once).
    if (mode !== 'size' && (fit.dx || fit.dy)) {
      syncCropFrameToWorkspace(straightenSession ? { meta: false } : undefined)
    }
    // Mid-gesture: skip latch/snap chrome — endCropStraighten does B.2 once.
    if (!straightenSession) {
      latchEdgeHoldsFromPose()
      syncCropSnapEdges()
    }
    canvas?.requestRenderAll()
  }

  function rotateBy(deg: number) {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    const next = (img.angle || 0) + deg
    if (isCropping() && cropSession) {
      // ±90° belongs to the rotate group — follow match/free.
      const owned = !straightenSession
      if (owned) beginCropStraighten()
      applyCropStraightenAngle(next)
      if (owned) endCropStraighten({ history: false })
    } else {
      img.set({
        originX: 'center',
        originY: 'center',
        left: canvas.getWidth() / 2,
        top: canvas.getHeight() / 2,
      })
      img.rotate(next)
      fitMainToDocument()
    }
    history.push()
    markEditDirty()
  }

  function setAngle(deg: number, opts?: { history?: boolean; straighten?: boolean }) {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    const next = Number.isFinite(deg) ? Math.min(180, Math.max(-180, deg)) : 0

    if (isCropping() && cropSession) {
      // Rotate-group angle changes (slider / ±30 / etc.) use match/free.
      // `straighten: false` is reserved if a caller must bypass modes.
      if (opts?.straighten === false) {
        rotateImageAroundPivot(
          img,
          next,
          cropSession.frameLeft + cropSession.frameW / 2,
          cropSession.frameTop + cropSession.frameH / 2,
        )
        workspace.setCropAngle(next)
        afterCropImageTransform({ scale: true, snap: false })
        markEditDirty()
        if (opts?.history !== false) history.push()
        return
      }
      const owned = !straightenSession
      if (owned) beginCropStraighten()
      applyCropStraightenAngle(next)
      if (owned) {
        endCropStraighten({ history: opts?.history !== false })
      } else if (opts?.history !== false) {
        // Caller asked to commit while a gesture is open (unusual) — close it.
        endCropStraighten({ history: true })
      }
      // Live slider frames (history:false + open gesture): no markDirty / no
      // endCropStraighten — those were waking nav toDataURL + history thrash.
      return
    }

    img.set({
      originX: 'center',
      originY: 'center',
      left: canvas.getWidth() / 2,
      top: canvas.getHeight() / 2,
      angle: next,
    })
    fitMainToDocument()
    markEditDirty()
    if (opts?.history !== false) history.push()
  }

  async function resizeImage(w: number, h: number) {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    img.set({
      scaleX: w / (img.width || w),
      scaleY: h / (img.height || h),
      left: 0,
      top: 0,
      originX: 'left',
      originY: 'top',
    })
    // Bake scale into document size for a true canvas resize feel
    const dataUrl = img.toDataURL({ format: 'png' })
    const next = await FabricImage.fromURL(dataUrl)
    ;(next as FabricObject & { ttMain?: boolean }).ttMain = true
    next.set({
      selectable: false,
      evented: false,
      originX: 'left',
      originY: 'top',
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
    })
    canvas.remove(img)
    syncDocumentSize(w, h)
    canvas.add(next)
    canvas.sendObjectToBack(next)
    fitToView()
    history.push()
    markEditDirty()
    workspace.updateMeta({ width: Math.round(w), height: Math.round(h) })
  }

  async function startCrop(opts?: StartCropOptions) {
    // Overlays / live filters must be pixels before the pasteboard moves the main.
    // Adjust mounts startCrop on enter — baking avoids a truncated WebGL preview
    // surviving into the crop frame.
    if (!isCropping()) {
      await flattenAnnotationsIntoMain()
      if (getMainImage()?.filters?.length) {
        await bakeFiltersIntoMain()
      }
    }

    const canvas = canvasRef.value
    const img = getMainImage()
    if (!canvas || !img) return

    // Align logical size to the drawable bitmap before measuring the crop frame.
    syncMainImageSizeFromElement(img)

    // Invalidate any leave-tool apply still awaiting capture/load.
    cropApplyGeneration += 1

    cropShape = opts?.shape ?? (isCropping() ? cropShape : 'rect')
    if (typeof opts?.cornerRadius === 'number' && Number.isFinite(opts.cornerRadius)) {
      cropCornerRadius = Math.max(0, opts.cornerRadius)
    }

    const wasCropping = Boolean(cropSession?.active)
    if (!cropSession?.active) {
      exitShapeBleed()
      cropSessionDirty = false
      // Frame must match the live bitmap — meta can still be the pre-filter size
      // and would open an oversized hole with the image stuck in the top-left.
      const bitmap = imageSourceSize(img)
      const sourceW = Math.max(
        1,
        Math.round(
          bitmap.width * Math.abs(img.scaleX || 1) ||
            workspace.meta?.width ||
            canvas.getWidth(),
        ),
      )
      const sourceH = Math.max(
        1,
        Math.round(
          bitmap.height * Math.abs(img.scaleY || 1) ||
            workspace.meta?.height ||
            canvas.getHeight(),
        ),
      )
      if (
        workspace.meta &&
        (workspace.meta.width !== sourceW || workspace.meta.height !== sourceH)
      ) {
        workspace.updateMeta({ width: sourceW, height: sourceH })
      }
      cropSession = {
        active: true,
        sourceW,
        sourceH,
        image: snapshotMainImage(img),
        frameW: 1,
        frameH: 1,
        frameLeft: 0,
        frameTop: 0,
        outputW: 1,
        outputH: 1,
        aspect: null,
        fixedOutput: false,
        sizeLocked: false,
      }
    }

    const preserveImage =
      Boolean(opts?.preserveImage) && !opts?.width && !opts?.height && opts?.ratio == null
    // Entering crop or changing frame/preset: drop stale pan/handle/zoom pins.
    // Shape-only updates keep the current pose and its edge holds.
    if (!wasCropping || !preserveImage) clearAllCropSnapState()
    const frame = resolveCropFrame(opts)
    if (!preserveImage) {
      cropSession.frameLeft = frame.left
      cropSession.frameTop = frame.top
      cropSession.frameW = frame.width
      cropSession.frameH = frame.height
      cropSession.outputW = frame.outputW
      cropSession.outputH = frame.outputH
      cropSession.aspect = frame.aspect
      cropSession.fixedOutput = frame.fixedOutput
      cropSession.sizeLocked = frame.sizeLocked
      // Preset / size / ratio picks count as an edit once the session was already live.
      if (wasCropping) cropSessionDirty = true
    }
    if (opts?.shape != null || typeof opts?.cornerRadius === 'number') {
      if (wasCropping) cropSessionDirty = true
    }

    workspace.setCropping(true)
    canvas.selection = false
    canvas.isDrawingMode = false
    canvas.clipPath = undefined
    canvas.getObjects().forEach((obj) => {
      if ((obj as FabricObject & { ttMain?: boolean }).ttMain) return
      obj.selectable = false
      obj.evented = false
    })

    layoutCropStage({ preserveImage })
    syncScaleRendering()
    const liveAngle = getMainImage()?.angle
    workspace.setCropAngle(Number.isFinite(liveAngle) ? Number(liveAngle) : 0)
    // Fit the selection view to the stage; keep image pan/zoom from layoutCropStage.
    fitViewToStage()
    // Frame scrub re-entry skips the deferred double-rAF fit (feels like hitch).
    if (!opts?.quick) scheduleFitToView()
  }

  function setCropCornerRadius(radius: number) {
    cropCornerRadius = Math.max(0, radius)
    workspace.setCropStyle(cropShape, cropCornerRadius)
    touchCropSession()
  }

  function captureAdjustRecipe(): AdjustRecipe | null {
    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !img || !session?.active) return null
    quantizeSessionFrame()
    return {
      boardW: Math.max(1, Math.round(canvas.getWidth())),
      boardH: Math.max(1, Math.round(canvas.getHeight())),
      frame: {
        left: session.frameLeft,
        top: session.frameTop,
        width: session.frameW,
        height: session.frameH,
      },
      outputW: Math.max(1, Math.round(session.outputW)),
      outputH: Math.max(1, Math.round(session.outputH)),
      fixedOutput: Boolean(session.fixedOutput),
      shape: cropShape,
      cornerRadius: cropCornerRadius,
      nearest: cropUsesNearestScale(),
      image: {
        left: img.left || 0,
        top: img.top || 0,
        scaleX: img.scaleX || 1,
        scaleY: img.scaleY || 1,
        angle: img.angle || 0,
        flipX: Boolean(img.flipX),
        flipY: Boolean(img.flipY),
        originX: String(img.originX || 'left'),
        originY: String(img.originY || 'top'),
        elementW: Math.max(1, img.width || 1),
        elementH: Math.max(1, img.height || 1),
      },
    }
  }

  function takePendingAdjustRecipe(): AdjustRecipe | null {
    const recipe = pendingAdjustRecipe
    pendingAdjustRecipe = null
    return recipe
  }

  function isCropSessionDirty() {
    return Boolean(cropSession?.active && cropSessionDirty)
  }

  function touchCropSession() {
    if (cropSession?.active) cropSessionDirty = true
  }

  async function applyCrop() {
    if (applyCropInflight) return applyCropInflight

    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !img || !session?.active) return

    // No user edits in this adjust session — drop crop UI without rasterizing
    // or stashing an all-frame recipe (avoids GIF freezes on bare frame switch).
    if (!cropSessionDirty) {
      pendingAdjustRecipe = null
      cancelCrop()
      return
    }

    const generation = cropApplyGeneration
    // Capture before async rasterize / session teardown so animation can replay.
    pendingAdjustRecipe = captureAdjustRecipe()
    applyCropInflight = (async () => {
      canvas.clipPath = undefined
      canvas.discardActiveObject()
      canvas.requestRenderAll()

      const captured = await captureCropSelectionDataUrl()
      // Re-entered crop while capturing — leave the new session alone.
      if (generation !== cropApplyGeneration || cropSession !== session) return
      if (!captured) {
        // §0 leave must still exit crop UI; keep entry pose rather than hang mid-session.
        pendingAdjustRecipe = null
        cancelCrop()
        return
      }
      const { dataUrl, outW, outH } = captured

      const next = await FabricImage.fromURL(dataUrl)
      if (generation !== cropApplyGeneration || cropSession !== session) return
      ;(next as FabricObject & { ttMain?: boolean }).ttMain = true
      lockMainImage(next)
      next.set({
        originX: 'left',
        originY: 'top',
        left: 0,
        top: 0,
        scaleX: 1,
        scaleY: 1,
      })

      canvas.getObjects().slice().forEach((obj) => canvas.remove(obj))
      clearAllCropSnapState()
      cropSession = null
      cropSessionDirty = false
      straightenSession = null
      workspace.setCropping(false)
      canvas.clipPath = undefined
      syncDocumentSize(outW, outH)
      canvas.add(next)
      canvas.sendObjectToBack(next)
      syncScaleRendering()
      workspace.updateMeta({ width: outW, height: outH })
      fitToView()
      history.push()
      markEditDirty()
    })().finally(() => {
      applyCropInflight = null
    })

    return applyCropInflight
  }

  function cancelCrop() {
    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !session?.active) {
      clearAllCropSnapState()
      cropSession = null
      cropSessionDirty = false
      straightenSession = null
      workspace.setCropping(false)
      if (canvas) canvas.clipPath = undefined
      return
    }

    clearAllCropSnapState()
    cropSession = null
    cropSessionDirty = false
    straightenSession = null
    workspace.setCropping(false)
    canvas.clipPath = undefined
    syncDocumentSize(session.sourceW, session.sourceH)
    workspace.updateMeta({ width: session.sourceW, height: session.sourceH })

    if (img) {
      const snap = session.image
      img.set({
        left: snap.left,
        top: snap.top,
        scaleX: snap.scaleX,
        scaleY: snap.scaleY,
        angle: snap.angle,
        flipX: snap.flipX,
        flipY: snap.flipY,
        originX: snap.originX as 'left' | 'center' | 'right',
        originY: snap.originY as 'top' | 'center' | 'bottom',
        cropX: snap.cropX,
        cropY: snap.cropY,
        width: snap.width,
        height: snap.height,
      })
      lockMainImage(img)
    }

    canvas.discardActiveObject()
    setInteractive(isInteractiveMode())
    fitToView()
    scheduleFitToView()
    canvas.requestRenderAll()
  }

  function beginCropImagePan() {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) return
    // Do NOT preallocate here — hole pointerdown fires on every click and a
    // reserve would shift the pasteboard before the user actually pans.
    if (img) img.set({ objectCaching: true })
    // Keep cropEdgeHold so a flush side from a prior snap still pins on wheel.
    const cx = session.frameLeft + session.frameW / 2
    const cy = session.frameTop + session.frameH / 2
    cropImagePan = {
      relLeft: (img.left || 0) - cx,
      relTop: (img.top || 0) - cy,
    }
  }

  function panMainImageToOffset(dx: number, dy: number, opts?: { snap?: boolean }) {
    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !img || !session?.active || !cropImagePan) return
    const enableSnap = opts?.snap !== false
    // Cursor-anchored raw pose relative to the crop center (survives pasteboard expand).
    const cx = session.frameLeft + session.frameW / 2
    const cy = session.frameTop + session.frameH / 2
    img.set({
      left: cx + cropImagePan.relLeft + dx,
      top: cy + cropImagePan.relTop + dy,
    })
    return afterCropImageTransform({
      scale: false,
      snap: enableSnap,
      live: true,
    })
  }

  function endCropImagePan() {
    cropImagePan = null
    const img = getMainImage()
    if (img) img.set({ objectCaching: false })
    syncCropSnapEdges()
  }

  function clearCropEdgeHold() {
    cropEdgeHold = { x: null, y: null }
    cropCoverHold = false
  }

  function clearAllCropSnapState() {
    cropImagePan = null
    cropHandleSnap = null
    clearCropEdgeHold()
  }

  function beginCropHandleSnap(anchor: string): { dx: number; dy: number } {
    // Pre-size generously so mid-drag hole growth rarely hits setDimensions
    // (resize-clear flicker). Still covers image ∪ viewport (A.2.2).
    const fit = preallocateHandlePasteboard()
    if (fit.grown) {
      syncCropFrameToWorkspace()
      canvasRef.value?.requestRenderAll()
    }

    const pinSnap = { left: false, right: false, top: false, bottom: false }
    // Seed prev gaps at pointer-down so the first move can detect crossing /
    // entering the snap band (a pointer jump often skips the acquire band).
    let prevX: number | null = null
    let prevY: number | null = null
    // Only truly flush (or pan-latched) dragged edges start held — never
    // pre-acquire from the wide “near” chrome band (that yanked on click).
    let edgeX: 'w' | 'e' | null = null
    let edgeY: 'n' | 's' | null = null
    const img = getMainImage()
    const session = cropSession
    if (img && session?.active) {
      const b = imageSceneBounds(img)
      const tol = cropSnapRelease()
      const near = (d: number) => d >= -0.5 && d <= tol
      const flush = (d: number) => Math.abs(d) <= 0.5
      const distL = session.frameLeft - b.left
      const distR = b.right - (session.frameLeft + session.frameW)
      const distT = session.frameTop - b.top
      const distB = b.bottom - (session.frameTop + session.frameH)
      // Opposite edge is pinned for this handle; keep its snap chrome if near/held.
      if (anchor.includes('n')) {
        pinSnap.bottom = cropEdgeHold.y === 'end' || near(distB)
      }
      if (anchor.includes('s')) {
        pinSnap.top = cropEdgeHold.y === 'start' || near(distT)
      }
      if (anchor.includes('w')) {
        pinSnap.right = cropEdgeHold.x === 'end' || near(distR)
      }
      if (anchor.includes('e')) {
        pinSnap.left = cropEdgeHold.x === 'start' || near(distL)
      }
      // Signed gaps match snapFrameEdgesToImage (frameEdge - imageEdge).
      // Pre-hold only when pixel-flush. cropEdgeHold can mean “near” after
      // latchEdgeHoldsFromPose (acquire tol) — using it here yanked on click.
      if (anchor.includes('w')) {
        prevX = distL
        if (flush(distL)) edgeX = 'w'
      } else if (anchor.includes('e')) {
        prevX = -distR
        if (flush(distR)) edgeX = 'e'
      }
      if (anchor.includes('n')) {
        prevY = distT
        if (flush(distT)) edgeY = 'n'
      } else if (anchor.includes('s')) {
        prevY = -distB
        if (flush(distB)) edgeY = 's'
      }
    }
    clearCropEdgeHold()
    if (img) img.set({ objectCaching: true })
    cropHandleSnap = {
      edgeX,
      edgeY,
      prevX,
      prevY,
      anchor,
      pinSnap,
      imageBounds: null,
    }
    syncCropSnapEdges()
    return { dx: fit.dx, dy: fit.dy }
  }

  /** Image AABB during handle drag — reuse while the bitmap pose is frozen. */
  function handleImageBounds(img: FabricImage) {
    const snap = cropHandleSnap
    if (snap?.imageBounds) return snap.imageBounds
    const b = imageSceneBounds(img)
    if (snap) snap.imageBounds = b
    return b
  }

  function invalidateHandleImageBounds() {
    if (cropHandleSnap) cropHandleSnap.imageBounds = null
  }

  function endCropHandleSnap() {
    cropHandleSnap = null
    const img = getMainImage()
    if (img) img.set({ objectCaching: false })
    syncCropSnapEdges()
  }

  /** Pivot for crop image zoom: held snap edges, else selection center. */
  function cropZoomPivot(session: {
    frameLeft: number
    frameTop: number
    frameW: number
    frameH: number
  }) {
    let x = session.frameLeft + session.frameW / 2
    let y = session.frameTop + session.frameH / 2
    if (cropEdgeHold.x === 'start') x = session.frameLeft
    else if (cropEdgeHold.x === 'end') x = session.frameLeft + session.frameW
    if (cropEdgeHold.y === 'start') y = session.frameTop
    else if (cropEdgeHold.y === 'end') y = session.frameTop + session.frameH
    return { x, y }
  }

  /**
   * Apply absolute scale about an edge-aware pivot. When a side is snapped while
   * zooming out, pivot on that frame edge so the image shrinks toward it.
   */
  function applyCropImageScaleAbs(
    img: FabricImage,
    session: NonNullable<typeof cropSession>,
    nextAbs: number,
  ) {
    const sx = img.scaleX || 1
    const sy = img.scaleY || 1
    const prevAbs = Math.max(Math.abs(sx), Math.abs(sy))
    const applied = nextAbs / Math.max(prevAbs, 1e-6)
    if (Math.abs(applied - 1) < 1e-9) return false
    const left = img.left || 0
    const top = img.top || 0
    const pivot = cropZoomPivot(session)
    img.set({
      originX: 'center',
      originY: 'center',
      scaleX: (sx < 0 ? -1 : 1) * nextAbs,
      scaleY: (sy < 0 ? -1 : 1) * nextAbs,
      left: pivot.x + (left - pivot.x) * applied,
      top: pivot.y + (top - pivot.y) * applied,
    })
    return true
  }

  function scaleMainImageBy(factor: number, opts?: { snap?: boolean }) {
    const canvas = canvasRef.value
    const img = getMainImage()
    const session = cropSession
    if (!canvas || !img || !session?.active) return
    const enableSnap = opts?.snap !== false
    const safe = Math.min(8, Math.max(0.05, factor))
    if (Math.abs(safe - 1) < 1e-6) return
    const prevAbs = Math.max(Math.abs(img.scaleX || 1), Math.abs(img.scaleY || 1))
    const proposed = Math.min(8, Math.max(0.05, prevAbs * safe))
    const { target, edged } = resolveCropZoomTarget(
      img,
      session,
      prevAbs,
      proposed,
      enableSnap,
    )
    // Reserve board for this zoom (plus headroom for a few more wheel ticks)
    // BEFORE scaling, then skip expand in afterCrop — one resize beats N flashes.
    if (target > prevAbs + 1e-6) {
      const reserveScale = Math.min(8, target * 1.4)
      const half = rotatedImageHalfExtent(img, reserveScale) + 32
      reservePasteboardHalfExtents(half, half)
    }
    img.set({ objectCaching: true })
    applyCropImageScaleAbs(img, session, target)
    // scale:false — cover floor would undo under-cover zoom (A.6.2).
    afterCropImageTransform({
      scale: false,
      snap: enableSnap,
      live: true,
      pinHeld: edged,
      skipExpand: true,
    })
    touchCropSession()
  }

  /**
   * Handle drag: move only the selection with the opposite edge pinned
   * (integer identity: left+w === pinRight). Image stays frozen unless the
   * hole outgrows it — then cover-scale up about the pin so the hole never
   * goes blank. Do not pan/constrain mid-drag (that caused 1px shimmer).
   */
  function applyAnchoredFrameResize(
    width: number,
    height: number,
    anchor: string,
    aspect: number | null,
    origin: { left: number; top: number; width: number; height: number },
    enableSnap = true,
    snapReacquire = false,
  ): {
    held: boolean
    acquired: boolean
    pasteboardShift?: { dx: number; dy: number }
  } {
    const session = cropSession
    const canvas = canvasRef.value
    if (!session?.active || !canvas) return { held: false, acquired: false }

    let pinOrigin = origin
    let pinRight = pinOrigin.left + pinOrigin.width
    let pinBottom = pinOrigin.top + pinOrigin.height
    const prevHoldX = cropHandleSnap?.edgeX ?? null
    const prevHoldY = cropHandleSnap?.edgeY ?? null

    let w = Math.max(8, Math.round(width))
    let h = Math.max(8, Math.round(height))
    if (aspect && aspect > 0) {
      const sized = applyHandleAspect(
        w,
        h,
        aspect,
        anchor,
        Math.abs(w - pinOrigin.width) >= Math.abs(h - pinOrigin.height),
      )
      w = sized.width
      h = sized.height
    }

    const pinned = pinFrameToOrigin(w, h, anchor, pinOrigin)
    let left = pinned.left
    let top = pinned.top

    // Mid-handle: never grow the Fabric canvas (setDimensions flashes). Board
    // was preallocated in beginCropHandleSnap; clamp to current edges instead.

    // Snap against the *raw* pointer box first (pin edge unchanged).
    // sync:false — one workspace write after clamp/cover below.
    session.frameLeft = left
    session.frameTop = top
    session.frameW = w
    session.frameH = h
    snapFrameEdgesToImage(
      anchor,
      pinOrigin,
      aspect,
      true,
      false,
      enableSnap,
      snapReacquire,
    )

    left = session.frameLeft
    top = session.frameTop
    w = session.frameW
    h = session.frameH

    const maxW = canvas.getWidth()
    const maxH = canvas.getHeight()

    // Size-only clamp from the pinned edge (pin coordinate stays put).
    if (anchor.includes('s')) {
      top = pinOrigin.top
      h = Math.min(Math.max(8, h), Math.max(8, maxH - top))
    } else if (anchor.includes('n')) {
      const bottom = pinBottom
      h = Math.min(Math.max(8, h), Math.max(8, bottom))
      top = bottom - h
      if (top < 0) {
        top = 0
        h = Math.min(h, bottom)
      }
      if (top + h > maxH) h = Math.max(8, maxH - top)
    } else {
      h = Math.min(Math.max(8, h), maxH)
      top = Math.min(Math.max(0, top), Math.max(0, maxH - h))
    }

    if (anchor.includes('e')) {
      left = pinOrigin.left
      w = Math.min(Math.max(8, w), Math.max(8, maxW - left))
    } else if (anchor.includes('w')) {
      const right = pinRight
      w = Math.min(Math.max(8, w), Math.max(8, right))
      left = right - w
      if (left < 0) {
        left = 0
        w = Math.min(w, right)
      }
      if (left + w > maxW) w = Math.max(8, maxW - left)
    } else {
      w = Math.min(Math.max(8, w), maxW)
      left = Math.min(Math.max(0, left), Math.max(0, maxW - w))
    }

    // Re-pin after size clamp (snap may have rewritten left/top via aspect).
    if (anchor.includes('s')) top = pinOrigin.top
    if (anchor.includes('n')) top = pinBottom - h
    if (anchor.includes('e')) left = pinOrigin.left
    if (anchor.includes('w')) left = pinRight - w

    session.frameLeft = left
    session.frameTop = top
    session.frameW = w
    session.frameH = h
    if (!session.fixedOutput || !session.sizeLocked) {
      session.outputW = w
      session.outputH = h
      session.fixedOutput = false
    }

    // When the hole outgrows the bitmap, scale the image UP about the pinned
    // edge so the selection doesn't go blank mid-drag. Never scale down here —
    // shrinking below the image must keep the frozen pose (fine-tune).
    const img = getMainImage()
    let didScale = false
    if (img) {
      const pivotX = anchor.includes('e')
        ? session.frameLeft
        : anchor.includes('w')
          ? session.frameLeft + session.frameW
          : session.frameLeft + session.frameW / 2
      const pivotY = anchor.includes('s')
        ? session.frameTop
        : anchor.includes('n')
          ? session.frameTop + session.frameH
          : session.frameTop + session.frameH / 2
      const cur = Math.max(Math.abs(img.scaleX || 1), Math.abs(img.scaleY || 1))
      // Cheap reject: hole still inside cached AABB ⇒ cover floor cannot rise
      // for axis-aligned / 90° poses; for other angles still run OBB only when
      // the hole sticks out of or reaches the AABB (necessary for under-cover).
      const b = handleImageBounds(img)
      const holeInsideAabb =
        session.frameLeft >= b.left - 0.5 &&
        session.frameTop >= b.top - 0.5 &&
        session.frameLeft + session.frameW <= b.right + 0.5 &&
        session.frameTop + session.frameH <= b.bottom + 0.5
      const ang = Math.abs(img.angle || 0) % 90
      const nearOrtho = ang < 0.5 || ang > 89.5
      let needed = cur
      if (!holeInsideAabb || !nearOrtho) {
        needed = minCoverScaleAboutPivot(
          img,
          pivotX,
          pivotY,
          session.frameLeft,
          session.frameTop,
          session.frameW,
          session.frameH,
        )
      }
      if (needed > cur + 1e-6) {
        const sx = img.scaleX || 1
        const sy = img.scaleY || 1
        const applied = needed / Math.max(cur, 1e-6)
        const left0 = img.left || 0
        const top0 = img.top || 0
        img.set({
          originX: 'center',
          originY: 'center',
          scaleX: (sx < 0 ? -1 : 1) * needed,
          scaleY: (sy < 0 ? -1 : 1) * needed,
          left: pivotX + (left0 - pivotX) * applied,
          top: pivotY + (top0 - pivotY) * applied,
        })
        img.setCoords()
        didScale = true
        invalidateHandleImageBounds()
        syncCropImageZoom()
      }
    }
    // Hole overlay only — panel meta commits on pointer-up.
    syncCropFrameToWorkspace({ meta: false })
    syncCropSnapEdges()
    // Image pose frozen unless cover-scaled; CSS hole does not need Fabric paint.
    if (didScale) canvas.requestRenderAll()
    const holdX = cropHandleSnap?.edgeX ?? null
    const holdY = cropHandleSnap?.edgeY ?? null
    const held = holdX != null || holdY != null
    const acquired =
      (holdX != null && prevHoldX == null) || (holdY != null && prevHoldY == null)
    return { held, acquired }
  }

  /**
   * Pull dragged frame edges onto nearby image edges.
   * `live`: acquire/release hysteresis vs raw pointer frame (avnac-style).
   * `sync`: write session → workspace (false while caller batches one sync).
   */
  function snapFrameEdgesToImage(
    anchor: string,
    origin: { left: number; top: number; width: number; height: number },
    aspect: number | null = null,
    live = false,
    sync = true,
    enableSnap = true,
    snapReacquire = false,
  ) {
    const img = getMainImage()
    const session = cropSession
    if (!img || !session?.active) return
    const hold = live ? cropHandleSnap : null
    if (!enableSnap) {
      if (hold) {
        hold.edgeX = null
        hold.edgeY = null
        // Stay "outside" the band so the next in-band sample after Ctrl/Cmd
        // release can acquire again (enteredBand needs |prev| > acquire).
        hold.prevX = Number.POSITIVE_INFINITY
        hold.prevY = Number.POSITIVE_INFINITY
      }
      if (sync) syncCropFrameToWorkspace()
      return
    }
    const acquire = cropSnapAcquire()
    const release = live ? cropSnapRelease() : acquire
    const b = live ? handleImageBounds(img) : imageSceneBounds(img)
    let { frameLeft: left, frameTop: top, frameW: w, frameH: h } = session
    const pinRight = origin.left + origin.width
    const pinBottom = origin.top + origin.height

    const stickEdge = (
      side: 'w' | 'e' | 'n' | 's',
      signed: number,
      apply: () => void,
    ) => {
      const rawDist = Math.abs(signed)
      const isX = side === 'w' || side === 'e'
      const prev = (isX ? hold?.prevX : hold?.prevY) ?? null
      const crossed = prev != null && prev * signed < 0
      if (hold) {
        if (isX) hold.prevX = signed
        else hold.prevY = signed
      }

      const held = isX ? hold?.edgeX === side : hold?.edgeY === side
      if (held) {
        // Stay only while |gap| within release. Do NOT keep hold on a fast
        // cross past the band — that blocked “larger than image” crops.
        if (rawDist <= release) {
          apply()
          if (hold) {
            if (isX) hold.edgeX = side
            else hold.edgeY = side
            // Post-snap gap ≈ 0 so the next sample isn't a spurious cross.
            if (isX) hold.prevX = 0
            else hold.prevY = 0
          }
          return
        }
        if (hold) {
          if (isX) hold.edgeX = null
          else hold.edgeY = null
        }
        return
      }
      // One-shot (commit): stick if inside acquire or this step crossed the edge.
      // Live drag: only acquire when entering the band from outside, or crossing.
      // Starting already inside the orange “near” band must NOT yank on click —
      // that was the snap click-jump (rawDist <= acquire on the first move).
      // Ctrl/Cmd release mid-drag passes snapReacquire to stick immediately.
      const enteredBand =
        live && prev != null && Math.abs(prev) > acquire && rawDist <= acquire
      const shouldAcquire = live
        ? enteredBand || crossed || (snapReacquire && rawDist <= acquire)
        : rawDist <= acquire || crossed
      if (shouldAcquire) {
        if (hold) {
          if (isX) hold.edgeX = side
          else hold.edgeY = side
        }
        apply()
        if (hold) {
          if (isX) hold.prevX = 0
          else hold.prevY = 0
        }
      }
    }

    // Aspect-locked corners: snap only the driving axis, then derive the other
    // so a latched edge isn't left glowing after aspect overwrites it.
    const isCorner =
      (anchor.includes('w') || anchor.includes('e')) &&
      (anchor.includes('n') || anchor.includes('s'))
    const driveX =
      !aspect || aspect <= 0 || !isCorner
        ? null
        : Math.abs(w - origin.width) >= Math.abs(h - origin.height)

    const snapX = driveX !== false
    const snapY = driveX !== true

    // Only the dragged side snaps; rebuild size from the pinned opposite edge.
    // signed: frameEdge - imageEdge (doc px); crossing 0 = passed the snap line.
    if (snapX && anchor.includes('w')) {
      stickEdge('w', left - b.left, () => {
        left = Math.round(b.left)
        w = pinRight - left
      })
    } else if (snapX && anchor.includes('e')) {
      stickEdge('e', left + w - b.right, () => {
        w = Math.round(b.right - left)
      })
    }
    if (snapY && anchor.includes('n')) {
      stickEdge('n', top - b.top, () => {
        top = Math.round(b.top)
        h = pinBottom - top
      })
    } else if (snapY && anchor.includes('s')) {
      stickEdge('s', top + h - b.bottom, () => {
        h = Math.round(b.bottom - top)
      })
    }

    if (w < 8 || h < 8) return

    if (aspect && aspect > 0) {
      const sized = applyHandleAspect(w, h, aspect, anchor, Boolean(driveX))
      w = sized.width
      h = sized.height
      const pinned = pinFrameToOrigin(w, h, anchor, origin)
      left = pinned.left
      top = pinned.top
    }

    session.frameLeft = left
    session.frameTop = top
    session.frameW = w
    session.frameH = h
    if (!session.fixedOutput || !session.sizeLocked) {
      session.outputW = w
      session.outputH = h
    }
    if (sync) syncCropFrameToWorkspace()
  }

  function setCropFrameBox(
    box: { left: number; top: number; width: number; height: number },
    opts?: {
      fromHandle?: boolean
      relayout?: boolean
      anchor?: string
      origin?: { left: number; top: number; width: number; height: number }
      snap?: boolean
      snapReacquire?: boolean
    },
  ) {
    const session = cropSession
    const canvas = canvasRef.value
    if (!session?.active || !canvas) return

    const oldW = session.frameW
    const oldH = session.frameH
    const sizeChanged =
      Math.round(box.width) !== oldW || Math.round(box.height) !== oldH

    // Fixed pixel presets unlock to free crop on handle drag.
    // Ratio presets keep `aspect` so handles resize proportionally.
    if (session.sizeLocked && sizeChanged && opts?.fromHandle && session.fixedOutput) {
      session.sizeLocked = false
      session.aspect = null
      session.fixedOutput = false
    } else if (session.sizeLocked && sizeChanged && !opts?.fromHandle && session.fixedOutput) {
      box = { ...box, width: oldW, height: oldH }
    }

    const aspect = session.aspect
    const anchor = opts?.fromHandle ? opts.anchor : undefined
    const origin = opts?.origin ?? {
      left: session.frameLeft,
      top: session.frameTop,
      width: session.frameW,
      height: session.frameH,
    }

    // Handle drag: freeze image, pin opposite edge — no pasteboard rebuild.
    if (opts?.fromHandle && anchor && opts?.relayout === false) {
      return applyAnchoredFrameResize(
        box.width,
        box.height,
        anchor,
        aspect,
        origin,
        opts.snap !== false,
        opts.snapReacquire === true,
      )
    }

    const next = clampCropFrame(0, 0, box.width, box.height, aspect)
    session.frameW = next.width
    session.frameH = next.height
    if (!session.fixedOutput || !session.sizeLocked) {
      session.outputW = next.width
      session.outputH = next.height
      session.fixedOutput = false
    }

    layoutCropStage({ preserveImage: true, constrain: { scale: true, snap: false } })
    if (opts?.relayout !== false) fitViewToStage()
    touchCropSession()
  }

  /**
   * After handle drag ends (A.4.6 / A.6.3):
   * - No post-release soft-snap — live snap already ran mid-drag.
   * - Selection larger than the image → scale image UP to cover.
   * - Selection smaller than the image → keep image scale/pan (only refit the
   *   pasteboard). Never snap-zoom the bitmap down to the hole.
   * - Rebuild pasteboard + fitView so the hole recenters (A.1).
   */
  function commitCropFrameBox(_anchor?: string) {
    // Always clear handle-snap chrome, even if the image/session is already gone.
    endCropHandleSnap()
    const session = cropSession
    const img = getMainImage()
    if (!isCropping() || !session || !img) return
    const bound = imageSceneBounds(img)
    const underCover =
      bound.width < session.frameW - 0.5 || bound.height < session.frameH - 0.5
    layoutCropStage({
      preserveImage: !underCover,
      constrain: { scale: true, snap: false },
    })
    fitViewToStage()
    syncCropImageZoom()
    // Latch flush edges so the next wheel zoom can pin those sides (same as pan-end).
    latchEdgeHoldsFromPose()
    syncCropSnapEdges()
    touchCropSession()
  }

  function addText(at?: { x: number; y: number }) {
    const canvas = canvasRef.value
    if (!canvas) return
    const left = at?.x ?? canvas.getWidth() / 2
    const top = at?.y ?? canvas.getHeight() / 2
    const text = new IText('', {
      fill: editor.textColor,
      fontSize: editor.textSize,
      fontFamily: editor.textFontFamily,
      fontWeight: editor.textBold ? 'bold' : 'normal',
      fontStyle: editor.textItalic ? 'italic' : 'normal',
      underline: editor.textUnderline,
      textAlign: editor.textAlign,
      lineHeight: editor.textLineHeight,
      textBackgroundColor: editor.textBackground || undefined,
      stroke: editor.textStrokeWidth > 0 ? editor.textStroke : undefined,
      strokeWidth: editor.textStrokeWidth,
      left,
      top,
      originX: 'center',
      originY: 'center',
    })
    tagAnnotateKind(text, 'text')
    canvas.add(text)
    refreshShapeBleed({ allowShrink: false })
    beginCreatedTextEdit(text)
    canvas.requestRenderAll()
  }

  function shapeDashArray(style: 'solid' | 'dashed' | 'dotted', width: number) {
    if (style === 'dashed') return [Math.max(8, width * 3), Math.max(4, width * 2)]
    if (style === 'dotted') return [Math.max(1, width), Math.max(4, width * 2)]
    return undefined
  }

  function addShape() {
    const canvas = canvasRef.value
    if (!canvas) return
    const common = {
      left: canvas.getWidth() / 2,
      top: canvas.getHeight() / 2,
      originX: 'center' as const,
      originY: 'center' as const,
      fill: editor.shapeFill,
      stroke: editor.shapeStroke,
      strokeWidth: editor.shapeStrokeWidth,
      strokeDashArray: shapeDashArray(editor.shapeStrokeStyle, editor.shapeStrokeWidth),
    }
    let shape: FabricObject
    let kind: AnnotateLayout = 'rect'
    if (editor.shapeType === 'circle') {
      shape = new Circle({ ...common, radius: 60 })
      kind = 'circle'
    } else if (editor.shapeType === 'triangle') {
      shape = new Triangle({ ...common, width: 120, height: 120 })
      kind = 'triangle'
    } else {
      const radius = Math.max(0, editor.shapeCornerRadius)
      shape = new Rect({
        ...common,
        width: 140,
        height: 100,
        rx: radius,
        ry: radius,
      })
    }
    tagAnnotateKind(shape, kind)
    canvas.add(shape)
    canvas.discardActiveObject()
    refreshShapeBleed({ allowShrink: false })
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
  }

  async function addIcon(
    kind: 'star' | 'heart' | 'location' | 'arrow' | 'polygon' = 'star',
    at?: { x: number; y: number },
  ) {
    const canvas = canvasRef.value
    if (!canvas) return
    const common = {
      fill: editor.shapeFill,
      stroke: editor.shapeStroke || undefined,
      strokeWidth: editor.shapeStrokeWidth,
      strokeUniform: true,
      strokeDashArray: shapeDashArray(editor.shapeStrokeStyle, editor.shapeStrokeWidth),
      left: at?.x ?? canvas.getWidth() / 2,
      top: at?.y ?? canvas.getHeight() / 2,
      originX: 'center' as const,
      originY: 'center' as const,
      scaleX: 1.2,
      scaleY: 1.2,
    }
    let obj: FabricObject
    if (kind === 'heart') {
      obj = new Path(
        'M 12 21 S 2 15.5 2.5 9.5 A 5.5 5.5 0 0 1 12 6.5 A 5.5 5.5 0 0 1 21.5 9.5 C 22 15.5 12 21 12 21 Z',
        common,
      )
    } else if (kind === 'location') {
      obj = new Path(
        'M12 22s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12zm0-9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
        common,
      )
    } else if (kind === 'arrow') {
      const width = editor.brushWidth
      const style = editor.brushStrokeStyle
      const dash =
        style === 'dashed'
          ? [Math.max(8, width * 3), Math.max(4, width * 2)]
          : style === 'dotted'
            ? [Math.max(1, width), Math.max(4, width * 2)]
            : undefined
      obj = new Path('M4 12 H16 M12 6 L18 12 L12 18', {
        ...common,
        fill: '',
        stroke: editor.brushColor,
        strokeWidth: width,
        strokeDashArray: dash,
        strokeLineCap: 'round',
        strokeLineJoin: 'round',
        scaleX: 4,
        scaleY: 4,
      })
    } else if (kind === 'polygon') {
      obj = new Polygon(
        [
          { x: 50, y: 0 },
          { x: 100, y: 38 },
          { x: 82, y: 100 },
          { x: 18, y: 100 },
          { x: 0, y: 38 },
        ],
        common,
      )
    } else {
      obj = new Polygon(
        [
          { x: 50, y: 0 },
          { x: 61, y: 35 },
          { x: 98, y: 35 },
          { x: 68, y: 57 },
          { x: 79, y: 91 },
          { x: 50, y: 70 },
          { x: 21, y: 91 },
          { x: 32, y: 57 },
          { x: 2, y: 35 },
          { x: 39, y: 35 },
        ],
        common,
      )
    }
    tagAnnotateKind(obj, kind)
    canvas.add(obj)
    canvas.discardActiveObject()
    refreshShapeBleed({ allowShrink: false })
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
  }

  type StickerObject = FabricImage & {
    ttSticker?: boolean
    ttStickerRemovedBg?: boolean
    ttStickerBgColor?: string
    ttStickerShape?: StickerShape
    ttStickerCornerRadius?: number
    ttStickerFill?: string
    ttAnnotateKind?: AnnotateLayout
    ttBrushColor?: string
    /** Source id when this sticker is a PDF compose sheet image. */
    ttPdfSourceId?: string
  }

  function isStickerObject(obj: FabricObject | null | undefined): obj is StickerObject {
    return Boolean(obj && (obj as StickerObject).ttSticker && obj instanceof FabricImage)
  }

  function tagAnnotateKind(obj: FabricObject, kind: AnnotateLayout) {
    ;(obj as OverlayObject).ttAnnotateKind = kind
  }

  /**
   * Paint-bucket fill: sample the visible document at 1:1 (same export path as
   * flatten — disable retina/paint-scale so click coords match pixels), then
   * flood-fill and add a tight FabricImage overlay (unselected).
   */
  async function commitPaintBucketFill(sceneX: number, sceneY: number) {
    const canvas = canvasRef.value
    if (!canvas || isCropping()) return false

    const docW = Math.max(
      1,
      Math.round(workspace.meta?.width || workspace.canvasWidth || canvas.getWidth()),
    )
    const docH = Math.max(
      1,
      Math.round(workspace.meta?.height || workspace.canvasHeight || canvas.getHeight()),
    )
    const x = Math.floor(sceneX)
    const y = Math.floor(sceneY)
    if (x < 0 || y < 0 || x >= docW || y >= docH) return false

    canvas.discardActiveObject()
    clearAnnotateHoverHighlight()
    canvas.requestRenderAll()

    const crop = exportCropFromCanvasSize(
      canvas.getWidth(),
      canvas.getHeight(),
      docW,
      docH,
    )
    // Match flattenAnnotationsIntoMain: logical doc pixels, not paint-scale buffer.
    const dataUrl = canvas.toDataURL({
      format: 'png',
      multiplier: 1,
      left: crop.left,
      top: crop.top,
      width: crop.width,
      height: crop.height,
      enableRetinaScaling: false,
    })

    const sample = document.createElement('canvas')
    sample.width = docW
    sample.height = docH
    const sampleCtx = sample.getContext('2d', { willReadFrequently: true })
    if (!sampleCtx) return false

    try {
      await new Promise<void>((resolve, reject) => {
        const bit = new Image()
        bit.onload = () => {
          sampleCtx.clearRect(0, 0, docW, docH)
          sampleCtx.drawImage(bit, 0, 0, docW, docH)
          resolve()
        }
        bit.onerror = () => reject(new Error('paint-bucket sample failed'))
        bit.src = dataUrl
      })
    } catch {
      return false
    }

    try {
      const source = sampleCtx.getImageData(0, 0, docW, docH)
      const fillRgba = parseCssColorToRgba(editor.brushColor || '#e34d59')
      // Fully transparent fill paints nothing visible.
      if (fillRgba[3] < 8) return false

      const result = floodFill(
        source,
        x,
        y,
        fillRgba,
        toleranceToMaxDistance(editor.fillTolerance),
      )
      if (!result) return false

      const cropped = cropFloodFillResult(result)
      const tile = document.createElement('canvas')
      tile.width = cropped.imageData.width
      tile.height = cropped.imageData.height
      const tileCtx = tile.getContext('2d')
      if (!tileCtx) return false
      // Always copy into a context-created ImageData — plain buffers from the
      // fill algorithm are not accepted by putImageData in browsers.
      const pixels = tileCtx.createImageData(
        cropped.imageData.width,
        cropped.imageData.height,
      )
      pixels.data.set(cropped.imageData.data)
      tileCtx.putImageData(pixels, 0, 0)

      const fillColor = editor.brushColor || '#e34d59'
      const img = new FabricImage(tile, {
        left: cropped.left,
        top: cropped.top,
        originX: 'left',
        originY: 'top',
        objectCaching: true,
        // Keep creatable continuously; select tool re-enables via setInteractive.
        selectable: false,
        evented: false,
      })
      ;(img as OverlayObject).ttBrushColor = fillColor
      tagAnnotateKind(img, 'fill')
      canvas.add(img)
      sealCreatedAnnotation(img)
      if (!isCropping()) refreshShapeBleed({ allowShrink: false })
      history.push()
      markEditDirty()
      canvas.requestRenderAll()
      return true
    } catch (err) {
      console.warn('[tututool] paint-bucket fill failed', err)
      return false
    }
  }

  function dashStyleFromArray(
    arr: number[] | null | undefined,
    width: number,
  ): 'solid' | 'dashed' | 'dotted' {
    if (!arr || arr.length === 0) return 'solid'
    if (arr[0] <= Math.max(2, width * 1.5)) return 'dotted'
    return 'dashed'
  }

  /** Map a canvas object to the detail toolbar it should drive. */
  function classifyAnnotation(obj: FabricObject | null | undefined): AnnotateLayout | null {
    if (!obj) return null
    const o = obj as OverlayObject
    if (o.ttMain || o.ttGhost) return null
    if (o.ttAnnotateKind) return o.ttAnnotateKind
    if (o.ttSticker) return 'sticker'
    const type = String(obj.type || '').toLowerCase()
    if (type === 'i-text' || type === 'textbox' || type === 'text') return 'text'
    if (type === 'rect') return 'rect'
    if (type === 'circle' || type === 'ellipse') return 'circle'
    if (type === 'triangle') return 'triangle'
    if (type === 'line') return 'line'
    if (type === 'polygon') {
      const n = (obj as Polygon).points?.length ?? 0
      return n >= 10 ? 'star' : 'polygon'
    }
    if (type === 'path') {
      const fill = obj.fill
      if (!fill || fill === '') return 'arrow'
      // Filled path without kind tag — treat as shape icon.
      return 'heart'
    }
    return null
  }

  function syncPropsFromAnnotation(obj: FabricObject, kind: AnnotateLayout) {
    if (kind === 'sticker' && isStickerObject(obj)) {
      editor.stickerOpacity = Math.round(Math.max(0, Math.min(1, obj.opacity ?? 1)) * 100)
      editor.stickerFill = obj.ttStickerFill || ''
      editor.stickerShape = obj.ttStickerShape || 'rect'
      if (typeof obj.ttStickerCornerRadius === 'number') {
        editor.stickerCornerRadius = obj.ttStickerCornerRadius
      }
      return
    }
    if (kind === 'text') {
      const t = obj as IText | Textbox
      editor.textColor = typeof t.fill === 'string' ? t.fill : editor.textColor
      editor.textSize = Math.round(t.fontSize || editor.textSize)
      editor.textFontFamily = t.fontFamily || editor.textFontFamily
      editor.textBold = t.fontWeight === 'bold' || t.fontWeight === 700
      editor.textItalic = t.fontStyle === 'italic'
      editor.textUnderline = Boolean(t.underline)
      editor.textAlign =
        t.textAlign === 'center' || t.textAlign === 'right' ? t.textAlign : 'left'
      editor.textLineHeight = t.lineHeight || editor.textLineHeight
      editor.textBackground =
        typeof t.textBackgroundColor === 'string' ? t.textBackgroundColor : ''
      editor.textStroke = typeof t.stroke === 'string' ? t.stroke : editor.textStroke
      editor.textStrokeWidth = Math.round(t.strokeWidth || 0)
      return
    }
    if (kind === 'line' || kind === 'arrow' || isBrushLayout(kind) || kind === 'fill') {
      const taggedColor = (obj as OverlayObject).ttBrushColor
      if (taggedColor) editor.brushColor = taggedColor
      if (kind === 'fill') {
        if (!taggedColor && typeof obj.stroke === 'string' && obj.stroke) {
          editor.brushColor = obj.stroke
        }
        return
      }
      const width = Math.round(obj.strokeWidth || editor.brushWidth)
      if (width > 0) editor.brushWidth = Math.max(1, width)
      if (!taggedColor) {
        if (typeof obj.stroke === 'string' && obj.stroke) {
          editor.brushColor = obj.stroke
        } else if (typeof obj.fill === 'string' && obj.fill) {
          editor.brushColor = obj.fill
        }
      }
      if (kind === 'line' || kind === 'arrow' || kind === 'free') {
        editor.brushStrokeStyle = dashStyleFromArray(
          obj.strokeDashArray as number[] | null | undefined,
          width || editor.brushWidth,
        )
      }
      return
    }
    // Shape family (rect/circle/triangle/icons).
    editor.shapeFill = typeof obj.fill === 'string' ? obj.fill : editor.shapeFill
    editor.shapeStroke =
      typeof obj.stroke === 'string' && obj.stroke ? obj.stroke : editor.shapeStroke
    const sw = Math.round(obj.strokeWidth || editor.shapeStrokeWidth)
    editor.shapeStrokeWidth = Math.max(0, sw)
    editor.shapeStrokeStyle = dashStyleFromArray(
      obj.strokeDashArray as number[] | null | undefined,
      sw,
    )
    if (obj instanceof Rect) {
      editor.shapeCornerRadius = Math.round(obj.rx || 0)
    }
  }

  function syncSelectionDetail() {
    const canvas = canvasRef.value
    if (!canvas || editor.activeTool !== 'annotate') {
      editor.selectedDetailLayout = null
      return
    }
    const active = canvas.getActiveObject()
    if (!active || active instanceof ActiveSelection) {
      editor.selectedDetailLayout = null
      return
    }
    const kind = classifyAnnotation(active)
    if (!kind) {
      editor.selectedDetailLayout = null
      return
    }
    syncPropsFromAnnotation(active, kind)
    // Set after props so the panel renders with values already loaded.
    editor.selectedDetailLayout = kind
  }

  function clearAnnotateSelection() {
    const canvas = canvasRef.value
    editor.selectedDetailLayout = null
    if (!canvas) return
    canvas.discardActiveObject()
    canvas.requestRenderAll()
  }

  type StickerImageInternals = FabricImage & {
    _element?: CanvasImageSource
    _originalElement?: CanvasImageSource
  }

  function pathRoundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ) {
    const rx = Math.max(0, Math.min(r, w / 2, h / 2))
    if (rx <= 0) {
      ctx.rect(x, y, w, h)
      return
    }
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, rx)
      return
    }
    ctx.moveTo(x + rx, y)
    ctx.lineTo(x + w - rx, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + rx)
    ctx.lineTo(x + w, y + h - rx)
    ctx.quadraticCurveTo(x + w, y + h, x + w - rx, y + h)
    ctx.lineTo(x + rx, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - rx)
    ctx.lineTo(x, y + rx)
    ctx.quadraticCurveTo(x, y, x + rx, y)
  }

  /**
   * Bake round/circle silhouette into the display element.
   * Avoids Fabric clipPath (image caching + origin quirks crop the bitmap).
   * Leaves `_originalElement` alone so filters can re-run cleanly.
   */
  function bakeStickerShapeMask(img: StickerObject, logicalW: number, logicalH: number) {
    const shape = editor.stickerShape
    if (shape === 'rect') return

    const src = img.getElement() as CanvasImageSource | undefined
    if (!src) return

    const elW = Math.max(
      1,
      Math.round(
        ('naturalWidth' in src && (src as HTMLImageElement).naturalWidth) ||
          (src as HTMLCanvasElement).width ||
          logicalW,
      ),
    )
    const elH = Math.max(
      1,
      Math.round(
        ('naturalHeight' in src && (src as HTMLImageElement).naturalHeight) ||
          (src as HTMLCanvasElement).height ||
          logicalH,
      ),
    )
    const canvas = document.createElement('canvas')
    canvas.width = elW
    canvas.height = elH
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const scaleX = elW / Math.max(1, logicalW)
    ctx.beginPath()
    if (shape === 'circle') {
      const r = Math.min(elW, elH) / 2
      ctx.arc(elW / 2, elH / 2, r, 0, Math.PI * 2)
    } else {
      const rx = Math.max(
        0,
        Math.min(editor.stickerCornerRadius * scaleX, Math.min(elW, elH) / 2),
      )
      pathRoundRect(ctx, 0, 0, elW, elH, rx)
    }
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(src, 0, 0, elW, elH)
    ;(img as StickerImageInternals)._element = canvas
  }

  function sampleStickerBgColor(img: FabricImage): string {
    try {
      // Prefer the unmasked source — baked round/circle corners make (0,0) transparent.
      const el = ((img as StickerImageInternals)._originalElement ||
        img.getElement()) as CanvasImageSource
      const w = Math.max(1, Math.floor((img.width ?? 1) as number))
      const h = Math.max(1, Math.floor((img.height ?? 1) as number))
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')
      if (!ctx) return '#ffffff'
      ctx.drawImage(el, 0, 0, w, h)
      const px = ctx.getImageData(0, 0, 1, 1).data
      const hex = (n: number) => n.toString(16).padStart(2, '0')
      return `#${hex(px[0])}${hex(px[1])}${hex(px[2])}`
    } catch {
      return '#ffffff'
    }
  }

  function applyStickerAppearance(img: StickerObject) {
    const w = Math.max(1, img.width ?? 1)
    const h = Math.max(1, img.height ?? 1)
    const opacity = Math.max(0, Math.min(100, editor.stickerOpacity)) / 100
    // Never use Fabric clipPath on stickers — it forces image caching and
    // routinely crops the bitmap (especially roundRect). Shape is baked below.
    img.set({
      opacity,
      clipPath: undefined,
    })
    const nextFilters: NonNullable<FabricImage['filters']> = []
    if (editor.stickerFill) {
      nextFilters.push(
        new filters.BlendColor({
          color: editor.stickerFill,
          mode: 'tint',
          alpha: 0.55,
        }),
      )
    }
    if (img.ttStickerRemovedBg) {
      nextFilters.push(
        new filters.RemoveColor({
          color: img.ttStickerBgColor || '#ffffff',
          distance: 0.22,
          useAlpha: true,
        }),
      )
    }
    img.filters = nextFilters
    img.ttAnnotateKind = 'sticker'
    img.ttStickerShape = editor.stickerShape
    img.ttStickerCornerRadius = editor.stickerCornerRadius
    img.ttStickerFill = editor.stickerFill
    applyFabricImageFilters(img)
    bakeStickerShapeMask(img, w, h)
    img.dirty = true
    img.setCoords()
  }

  async function addSticker(url: string, at?: { x: number; y: number }) {
    const canvas = canvasRef.value
    if (!canvas || !url) return
    const img = (await FabricImage.fromURL(url, { crossOrigin: 'anonymous' })) as StickerObject
    const maxW = Math.min(240, canvas.getWidth() * 0.4)
    img.set({
      left: at?.x ?? canvas.getWidth() / 2,
      top: at?.y ?? canvas.getHeight() / 2,
      originX: 'center',
      originY: 'center',
    })
    if ((img.width ?? 0) > maxW) img.scaleToWidth(maxW)
    img.ttSticker = true
    applyStickerAppearance(img)
    canvas.add(img)
    sealCreatedAnnotation(img)
    refreshShapeBleed({ allowShrink: false })
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
  }

  async function composePdfSheet(
    paperW: number,
    paperH: number,
    items: PdfComposeItem[],
    options?: { isCurrent?: () => boolean },
  ) {
    const canvas = canvasRef.value
    if (!canvas) return
    const stillCurrent = () => options?.isCurrent?.() !== false
    // Stale after leave/switch: stop immediately — further work is wasted.
    if (!stillCurrent()) return

    const paper = document.createElement('canvas')
    paper.width = Math.max(1, Math.round(paperW))
    paper.height = Math.max(1, Math.round(paperH))
    const ctx = paper.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, paper.width, paper.height)
    const paperUrl = paper.toDataURL('image/png')
    if (!stillCurrent()) return

    // Decode then paint only while still current (leave restores browse without waiting).
    // loadFromUrl syncs meta width/height to the paper so card and Fabric stay matched.
    await loadFromUrl(paperUrl, { isCurrent: stillCurrent })
    if (!stillCurrent()) return

    const live = canvasRef.value
    if (!live) return

    for (const item of items) {
      if (!stillCurrent()) return
      const img = (await FabricImage.fromURL(item.url, {
        crossOrigin: 'anonymous',
      })) as StickerObject
      if (!stillCurrent()) return
      const natW = Math.max(1, img.width || 1)
      const natH = Math.max(1, img.height || 1)
      let scaleX = item.scaleX
      let scaleY = item.scaleY
      if (scaleX == null || scaleY == null) {
        const fit = Math.min(item.boxW / natW, item.boxH / natH)
        scaleX = fit
        scaleY = fit
      }
      img.set({
        left: item.left,
        top: item.top,
        originX: 'center',
        originY: 'center',
        scaleX,
        scaleY,
        angle: item.angle ?? 0,
        selectable: !item.locked,
        evented: !item.locked,
        hasControls: !item.locked,
        lockMovementX: Boolean(item.locked),
        lockMovementY: Boolean(item.locked),
        lockRotation: Boolean(item.locked),
        lockScalingX: Boolean(item.locked),
        lockScalingY: Boolean(item.locked),
      })
      img.ttSticker = true
      img.ttPdfSourceId = item.id
      applyStickerAppearance(img)
      live.add(img)
    }

    if (!stillCurrent()) return
    live.discardActiveObject()
    live.requestRenderAll()
    history.reset(history.snapshot(live))
    setInteractive(isInteractiveMode())
    fitToView()
    if (!stillCurrent()) return
    await setPdfWatermarkOverlay(pdfConvert.watermarkRecipe(), { isCurrent: stillCurrent })
  }

  const COMPOSE_EDIT_PROPS = [
    'ttMain',
    'ttAnnotateKind',
    'ttSticker',
    'ttStickerRemovedBg',
    'ttStickerBgColor',
    'ttStickerShape',
    'ttStickerCornerRadius',
    'ttStickerFill',
    'ttPdfSourceId',
    'ttWatermark',
    'ttGhost',
  ]

  function snapshotComposeEdits(): ComposeSheetEdit {
    const canvas = canvasRef.value
    if (!canvas || !isComposeMode(workspace.mode)) return emptyComposeSheetEdit()
    const raw = canvas.toObject(COMPOSE_EDIT_PROPS) as {
      objects?: Array<Record<string, unknown>>
    }
    const overlays = (raw.objects ?? []).filter((obj) => {
      return !obj.ttMain && !obj.ttGhost && !obj.ttWatermark && !obj.ttPdfSourceId
    })
    const source = pdfSourceImages()[0]
    const filters = (source?.filters ?? []).map((filter) =>
      (filter as { toObject?: () => Record<string, unknown> }).toObject
        ? ((filter as { toObject: () => Record<string, unknown> }).toObject() as Record<
            string,
            unknown
          >)
        : ({ type: (filter as { type?: string }).type } as Record<string, unknown>),
    )
    return { overlays, filters }
  }

  function hasComposeSourceImages() {
    return pdfSourceImages().length > 0
  }

  async function applyComposeEdits(edit: ComposeSheetEdit) {
    const canvas = canvasRef.value
    if (!canvas || !isComposeMode(workspace.mode)) return
    for (const obj of annotationObjects()) canvas.remove(obj)
    const restored = (await restoreComposeFilters(edit.filters)) as FabricImage['filters']
    for (const source of pdfSourceImages()) {
      source.filters = (restored ?? []).map((filter) => filter) as FabricImage['filters']
      applyFabricImageFilters(source)
    }
    if (edit.overlays.length) {
      const objects = await util.enlivenObjects<FabricObject>(edit.overlays)
      for (const obj of objects) canvas.add(obj)
    }
    for (const mark of watermarkObjects()) canvas.bringObjectToFront(mark)
    canvas.requestRenderAll()
  }

  let watermarkPreviewSeq = 0
  let watermarkPreviewTimer: ReturnType<typeof setTimeout> | null = null

  function invalidatePdfComposeOverlays() {
    watermarkPreviewSeq += 1
    if (watermarkPreviewTimer) {
      clearTimeout(watermarkPreviewTimer)
      watermarkPreviewTimer = null
    }
    const canvas = canvasRef.value
    if (!canvas) return
    for (const mark of watermarkObjects()) canvas.remove(mark)
    canvas.requestRenderAll()
  }

  function schedulePdfWatermarkPreviewRefresh() {
    if (watermarkPreviewTimer) clearTimeout(watermarkPreviewTimer)
    watermarkPreviewTimer = setTimeout(() => {
      watermarkPreviewTimer = null
      if (!isComposeMode(workspace.mode)) return
      void setPdfWatermarkOverlay(pdfConvert.watermarkRecipe())
    }, 48)
  }

  async function setPdfWatermarkOverlay(
    recipe: PdfWatermarkRecipe,
    opts?: { isCurrent?: () => boolean },
  ) {
    const canvas = canvasRef.value
    if (!canvas) return

    const seq = ++watermarkPreviewSeq
    const stillCurrent = () =>
      seq === watermarkPreviewSeq &&
      isComposeMode(workspace.mode) &&
      opts?.isCurrent?.() !== false

    for (const mark of watermarkObjects()) canvas.remove(mark)

    if (!stillCurrent()) {
      canvas.requestRenderAll()
      return
    }

    if (recipe.style === 'none' || !recipe.text.trim()) {
      canvas.requestRenderAll()
      return
    }

    const pageW = Math.max(
      1,
      Math.round(workspace.meta?.width || workspace.canvasWidth || canvas.getWidth()),
    )
    const pageH = Math.max(
      1,
      Math.round(workspace.meta?.height || workspace.canvasHeight || canvas.getHeight()),
    )
    const scope = recipe.scope ?? 'page'

    const markProps = {
      selectable: false,
      evented: false,
      hasControls: false,
      hasBorders: false,
      hoverCursor: 'default',
      moveCursor: 'default',
    } as const

    const addMark = async (
      dataUrl: string,
      props: {
        left: number
        top: number
        originX: 'left' | 'center'
        originY: 'top' | 'center'
        angle?: number
      },
    ) => {
      const img = await FabricImage.fromURL(dataUrl)
      // Leave compose may have restored browse — never paint marks onto it.
      if (!stillCurrent() || canvasRef.value !== canvas) return null
      const overlay = img as OverlayObject
      overlay.ttWatermark = true
      overlay.set({ ...markProps, ...props })
      canvas.add(overlay)
      return overlay
    }

    if (scope === 'page') {
      // One full-page mark on top (object layer, or visual stand-in for baked+page).
      const dataUrl = renderPdfWatermarkDataUrl(pageW, pageH, recipe)
      if (!dataUrl) {
        canvas.requestRenderAll()
        return
      }
      const overlay = await addMark(dataUrl, {
        left: 0,
        top: 0,
        originX: 'left',
        originY: 'top',
      })
      if (!overlay || !stillCurrent()) return
      canvas.bringObjectToFront(overlay)
      canvas.requestRenderAll()
      return
    }

    // Image scope: marks only on content images (no full-page layer).
    const stickers = canvas
      .getObjects()
      .filter((obj): obj is StickerObject => isStickerObject(obj) && Boolean(obj.ttPdfSourceId))

    for (const sticker of stickers) {
      if (!stillCurrent()) return
      const dispW = Math.max(1, (sticker.width || 1) * (sticker.scaleX || 1))
      const dispH = Math.max(1, (sticker.height || 1) * (sticker.scaleY || 1))
      const angleDeg = sticker.angle ?? 0
      const rad = (angleDeg * Math.PI) / 180
      // Match export AABB after rotation bake (axis-aligned mark over the placed image).
      const cos = Math.abs(Math.cos(rad))
      const sin = Math.abs(Math.sin(rad))
      const tileW = Math.max(1, Math.round(dispW * cos + dispH * sin))
      const tileH = Math.max(1, Math.round(dispW * sin + dispH * cos))
      const left = (sticker.left ?? 0) - tileW / 2
      const top = (sticker.top ?? 0) - tileH / 2
      // Crop from page-sized pattern so glyph scale matches the underlay.
      const dataUrl = renderPdfWatermarkCropDataUrl(pageW, pageH, { left, top, width: tileW, height: tileH }, recipe)
      if (!dataUrl) continue
      const overlay = await addMark(dataUrl, {
        left: sticker.left ?? 0,
        top: sticker.top ?? 0,
        originX: 'center',
        originY: 'center',
        angle: 0,
      })
      if (overlay) canvas.bringObjectToFront(overlay)
    }

    if (!stillCurrent()) return
    canvas.requestRenderAll()
  }

  /**
   * System clipboard / screenshot → sticker on the document.
   * Opens 添加, lands on 选择, and selects the pasted sticker.
   */
  async function pasteClipboardImageAsSticker(blob: Blob) {
    const canvas = canvasRef.value
    if (!canvas || !blob || !isInteractiveMode()) return false
    if (isEditingAnnotationText()) return false

    // Finish crop before overlays land (§0 / A).
    if (isCropping()) await applyCrop()

    if (editor.activeTool !== 'annotate') {
      editor.setTool('annotate')
    }
    if (editor.stickerEditing) editor.endStickerEdit()
    editor.setAnnotateLayout('select')
    await nextTick()
    // Tool watch may still be applying; wait for crop if a race left it open.
    if (isCropping()) await applyCrop()
    if (!canvasRef.value) return false

    let url = ''
    try {
      const file =
        blob instanceof File
          ? blob
          : new File([blob], 'paste.png', { type: blob.type || 'image/png' })
      const decoded = await decodeToDisplayBlob(file)
      url = URL.createObjectURL(decoded.blob)
      const img = (await FabricImage.fromURL(url, {
        crossOrigin: 'anonymous',
      })) as StickerObject

      const docW = Math.max(
        1,
        Math.round(workspace.meta?.width || workspace.canvasWidth || canvas.getWidth()),
      )
      const docH = Math.max(
        1,
        Math.round(workspace.meta?.height || workspace.canvasHeight || canvas.getHeight()),
      )
      // Keep native pixel size — user scales manually after paste.
      img.set({
        left: docW / 2,
        top: docH / 2,
        originX: 'center',
        originY: 'center',
        scaleX: 1,
        scaleY: 1,
      })
      img.ttSticker = true
      editor.stickerOpacity = 100
      editor.stickerFill = ''
      editor.stickerShape = 'rect'
      applyStickerAppearance(img)
      img.set({ selectable: true, evented: true })
      canvas.add(img)

      const id = `sticker-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const name =
        catalogs[locale.locale]?.['annotate.pasteSticker'] ??
        catalogs.zh['annotate.pasteSticker']
      editor.appendStickerToPalette({ id, name, url })

      // Stay on 选择 with the pasted sticker active (detail = 贴图).
      editor.setAnnotateLayout('select')
      canvas.setActiveObject(img)
      syncSelectionDetail()
      refreshShapeBleed({ allowShrink: false })
      canvas.requestRenderAll()
      history.push()
      markEditDirty()
      return true
    } catch (err) {
      console.warn('[tututool] clipboard image paste failed', err)
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      return false
    }
  }

  /**
   * Rasterize the main image into a canvas whose pixels map 1:1 to object local
   * coords (and document space when the main sits at 0,0 scale 1).
   * Avoid FabricImage.toCanvasElement — it centers into getBoundingRect and can
   * pad the bitmap so scene coords no longer match pixel indices.
   */
  function mainImagePixelCanvas(main: FabricImage): HTMLCanvasElement | null {
    const el = main.getElement() as CanvasImageSource | undefined
    if (!el) return null
    const naturalW =
      el instanceof HTMLImageElement
        ? el.naturalWidth || el.width
        : el instanceof HTMLCanvasElement
          ? el.width
          : typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap
            ? el.width
            : 0
    const naturalH =
      el instanceof HTMLImageElement
        ? el.naturalHeight || el.height
        : el instanceof HTMLCanvasElement
          ? el.height
          : typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap
            ? el.height
            : 0
    // Prefer the bitmap's true pixel size so a truncated filter buffer cannot be
    // stretched to the logical Fabric width/height during bake.
    const srcW = Math.max(1, Math.round(naturalW || main.width || 1))
    const srcH = Math.max(1, Math.round(naturalH || main.height || 1))
    const out = document.createElement('canvas')
    out.width = srcW
    out.height = srcH
    const ctx = out.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(el, 0, 0, srcW, srcH)
    return out
  }

  /** Scene-space region → main-image local pixels (annotate: usually identity). */
  function sceneRegionToMainLocal(
    main: FabricImage,
    region: CutoutRegion,
  ): CutoutRegion {
    const originLeft = main.left ?? 0
    const originTop = main.top ?? 0
    const scaleX = Math.abs(main.scaleX || 1) || 1
    const scaleY = Math.abs(main.scaleY || 1) || 1
    const toLocal = (x: number, y: number) => ({
      x: (x - originLeft) / scaleX,
      y: (y - originTop) / scaleY,
    })
    if (region.kind === 'rect') {
      const tl = toLocal(region.left, region.top)
      return {
        kind: 'rect',
        left: tl.x,
        top: tl.y,
        width: region.width / scaleX,
        height: region.height / scaleY,
      }
    }
    return {
      kind: 'free',
      points: region.points.map((p) => toLocal(p.x, p.y)),
    }
  }

  /**
   * Paint-like selection: cut pixels from the main image into a sticker,
   * append to the palette, keep the cut tool armed (continuous create — do not select).
   */
  async function commitCutoutSelection(region: CutoutRegion) {
    const canvas = canvasRef.value
    const main = getMainImage()
    if (!canvas || !main || isCropping()) return false

    const srcEl = mainImagePixelCanvas(main)
    if (!srcEl) return false
    const srcW = srcEl.width
    const srcH = srcEl.height
    const localRegion = sceneRegionToMainLocal(main, region)
    const result = extractAndPunchCutout(srcEl, srcW, srcH, localRegion)
    if (!result) return false

    const cutoutUrl = canvasToPngDataUrl(result.cutout)
    const punchedUrl = canvasToPngDataUrl(result.punched)
    const { bounds } = result
    const scaleX = Math.abs(main.scaleX || 1) || 1
    const scaleY = Math.abs(main.scaleY || 1) || 1
    const sceneLeft = (main.left ?? 0) + bounds.left * scaleX
    const sceneTop = (main.top ?? 0) + bounds.top * scaleY

    const nextMain = await FabricImage.fromURL(punchedUrl)
    ;(nextMain as FabricObject & { ttMain?: boolean }).ttMain = true
    lockMainImage(nextMain)
    nextMain.set({
      originX: 'left',
      originY: 'top',
      left: main.left ?? 0,
      top: main.top ?? 0,
      scaleX: main.scaleX ?? 1,
      scaleY: main.scaleY ?? 1,
      angle: main.angle ?? 0,
      flipX: Boolean(main.flipX),
      flipY: Boolean(main.flipY),
    })
    canvas.remove(main)
    canvas.add(nextMain)
    canvas.sendObjectToBack(nextMain)

    const sticker = (await FabricImage.fromURL(cutoutUrl, {
      crossOrigin: 'anonymous',
    })) as StickerObject
    sticker.set({
      left: sceneLeft,
      top: sceneTop,
      originX: 'left',
      originY: 'top',
      scaleX,
      scaleY,
    })
    sticker.ttSticker = true
    // Cutout already encodes free-form alpha — start as a plain bitmap sticker.
    editor.stickerOpacity = 100
    editor.stickerFill = ''
    editor.stickerShape = 'rect'
    applyStickerAppearance(sticker)
    canvas.add(sticker)

    const id = `sticker-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const name =
      catalogs[locale.locale]?.['annotate.cutoutSticker'] ??
      catalogs.zh['annotate.cutoutSticker']
    editor.appendStickerToPalette({ id, name, url: cutoutUrl })
    // Stay on the cut tool so the next drag can cut again; select the new
    // sticker so detail shows 贴图 controls until the next cut / move starts.
    sticker.set({ selectable: true, evented: true })
    canvas.setActiveObject(sticker)
    syncSelectionDetail()
    refreshShapeBleed({ allowShrink: false })
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
    return true
  }

  /**
   * Magic-wand cut: flood-select same-color pixels on the main image (fill
   * tolerance), punch them out, and drop a sticker — same outcome as rect/free.
   */
  async function commitWandCutout(sceneX: number, sceneY: number) {
    const canvas = canvasRef.value
    const main = getMainImage()
    if (!canvas || !main || isCropping()) return false

    const srcEl = mainImagePixelCanvas(main)
    if (!srcEl) return false
    const srcW = srcEl.width
    const srcH = srcEl.height
    const scaleX = Math.abs(main.scaleX || 1) || 1
    const scaleY = Math.abs(main.scaleY || 1) || 1
    const localX = (sceneX - (main.left ?? 0)) / scaleX
    const localY = (sceneY - (main.top ?? 0)) / scaleY
    const x = Math.floor(localX)
    const y = Math.floor(localY)
    if (x < 0 || y < 0 || x >= srcW || y >= srcH) return false

    const ctx = srcEl.getContext('2d', { willReadFrequently: true })
    if (!ctx) return false
    let source: ImageData
    try {
      source = ctx.getImageData(0, 0, srcW, srcH)
    } catch {
      return false
    }

    const startA = source.data[(y * srcW + x) * 4 + 3] ?? 0
    // Already empty — punching transparency yields nothing useful.
    if (startA < 8) return false

    const region = floodSelectRegion(
      source,
      x,
      y,
      toleranceToMaxDistance(editor.fillTolerance),
    )
    if (!region) return false

    const result = extractAndPunchMaskCutout(srcEl, srcW, srcH, region.mask, region.bounds)
    if (!result) return false

    const cutoutUrl = canvasToPngDataUrl(result.cutout)
    const punchedUrl = canvasToPngDataUrl(result.punched)
    const { bounds } = result
    const sceneLeft = (main.left ?? 0) + bounds.left * scaleX
    const sceneTop = (main.top ?? 0) + bounds.top * scaleY

    const nextMain = await FabricImage.fromURL(punchedUrl)
    ;(nextMain as FabricObject & { ttMain?: boolean }).ttMain = true
    lockMainImage(nextMain)
    nextMain.set({
      originX: 'left',
      originY: 'top',
      left: main.left ?? 0,
      top: main.top ?? 0,
      scaleX: main.scaleX ?? 1,
      scaleY: main.scaleY ?? 1,
      angle: main.angle ?? 0,
      flipX: Boolean(main.flipX),
      flipY: Boolean(main.flipY),
    })
    canvas.remove(main)
    canvas.add(nextMain)
    canvas.sendObjectToBack(nextMain)

    const sticker = (await FabricImage.fromURL(cutoutUrl, {
      crossOrigin: 'anonymous',
    })) as StickerObject
    sticker.set({
      left: sceneLeft,
      top: sceneTop,
      originX: 'left',
      originY: 'top',
      scaleX,
      scaleY,
    })
    sticker.ttSticker = true
    editor.stickerOpacity = 100
    editor.stickerFill = ''
    editor.stickerShape = 'rect'
    applyStickerAppearance(sticker)
    canvas.add(sticker)

    const id = `sticker-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const name =
      catalogs[locale.locale]?.['annotate.cutoutSticker'] ??
      catalogs.zh['annotate.cutoutSticker']
    editor.appendStickerToPalette({ id, name, url: cutoutUrl })
    sticker.set({ selectable: true, evented: true })
    canvas.setActiveObject(sticker)
    syncSelectionDetail()
    refreshShapeBleed({ allowShrink: false })
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
    return true
  }

  function freePathData(points: CutoutPoint[], closed = false) {
    if (points.length === 0) return ''
    let d = `M ${points[0].x} ${points[0].y}`
    for (let i = 1; i < points.length; i++) {
      d += ` L ${points[i].x} ${points[i].y}`
    }
    if (closed && points.length >= 3) d += ' Z'
    return d
  }

  function styleActiveSticker() {
    const canvas = canvasRef.value
    if (!canvas) return
    const active = canvas.getActiveObject()
    if (isStickerObject(active)) {
      applyStickerAppearance(active)
      history.push()
      markEditDirty()
    }
    // Keep cursor-follow ghost in sync with detail toolbar.
    if (stickerGhost) applyStickerAppearance(stickerGhost as StickerObject)
    canvas.requestRenderAll()
  }

  function removeActiveStickerBackground() {
    const canvas = canvasRef.value
    if (!canvas) return false
    const active = canvas.getActiveObject()
    if (!isStickerObject(active)) return false
    active.ttStickerRemovedBg = true
    active.ttStickerBgColor = sampleStickerBgColor(active)
    applyStickerAppearance(active)
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
    return true
  }

  function styleActiveText(patch: Record<string, unknown>) {
    const canvas = canvasRef.value
    if (!canvas) return
    const active = canvas.getActiveObject()
    if (!active || (active.type !== 'i-text' && active.type !== 'textbox')) return
    active.set(patch)
    active.setCoords()
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
  }

  function styleActiveShape(patch: Record<string, unknown>) {
    const canvas = canvasRef.value
    if (!canvas) return
    const active = canvas.getActiveObject()
    if (!active) return
    const type = active.type
    if (
      type !== 'rect' &&
      type !== 'circle' &&
      type !== 'ellipse' &&
      type !== 'triangle' &&
      type !== 'polygon' &&
      type !== 'path' &&
      type !== 'line'
    ) {
      return
    }
    active.set(patch)
    active.setCoords()
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
  }

  function buildFabricFilter(name: string, value: number | number[] = 0) {
    const num = typeof value === 'number' ? value : 0
    const map: Record<string, () => unknown> = {
      Grayscale: () => new filters.Grayscale(),
      Invert: () => new filters.Invert(),
      Sepia: () => new filters.Sepia(),
      BlackWhite: () => new filters.BlackWhite(),
      Vintage: () => new filters.Vintage(),
      Kodachrome: () => new filters.Kodachrome(),
      Polaroid: () => new filters.Polaroid(),
      Brownie: () => new filters.Brownie(),
      Technicolor: () => new filters.Technicolor(),
      Brightness: () => new filters.Brightness({ brightness: num }),
      Contrast: () => new filters.Contrast({ contrast: num }),
      Noise: () => new filters.Noise({ noise: Math.round(num * 400) }),
      Pixelate: () => new filters.Pixelate({ blocksize: Math.max(2, Math.round(num * 20)) }),
      Blur: () => new filters.Blur({ blur: Math.max(0, num) }),
      Saturation: () => new filters.Saturation({ saturation: num }),
      Vibrance: () => new filters.Vibrance({ vibrance: num }),
      HueRotation: () => new filters.HueRotation({ rotation: num }),
      Gamma: () =>
        new filters.Gamma({
          gamma: Array.isArray(value) && value.length === 3
            ? (value as [number, number, number])
            : [1, 1, 1],
        }),
      ColorMatrix: () =>
        new filters.ColorMatrix({
          matrix: Array.isArray(value) ? value : undefined,
        }),
      Convolute: () =>
        new filters.Convolute({
          matrix: Array.isArray(value) ? value : [0, 0, 0, 0, 1, 0, 0, 0, 0],
        }),
    }
    return map[name]?.() ?? null
  }

  function applyFilter(
    name: string,
    value: number | number[] = 0,
    opts?: { history?: boolean },
  ) {
    const canvas = canvasRef.value
    const targets = composeFilterTargets()
    const img = targets[0]
    if (!img || !canvas) return
    const zeroable = new Set([
      'Brightness',
      'Contrast',
      'Saturation',
      'Vibrance',
      'HueRotation',
      'Blur',
      'Noise',
      'Pixelate',
    ])
    const list = (img.filters || []).filter((f) => f && (f as { type?: string }).type !== name)
    const isZeroNumber = typeof value === 'number' && value === 0 && zeroable.has(name)
    const isIdentityGamma =
      name === 'Gamma' &&
      Array.isArray(value) &&
      value.length === 3 &&
      value.every((v) => Math.abs(Number(v) - 1) < 0.001)
    if (!isZeroNumber && !isIdentityGamma) {
      const next = buildFabricFilter(name, value)
      if (!next) return
      list.push(next as (typeof list)[number])
    }
    const compose = isComposeMode(workspace.mode)
    for (const target of targets) {
      target.filters = list.map((filter) => filter)
      applyFabricImageFilters(target)
      if (!compose) syncMainImageSizeFromElement(target)
    }
    if (!compose) {
      syncMainImageSizeFromElement(img)
      const { width, height } = imageSourceSize(img)
      if (
        workspace.meta &&
        (workspace.meta.width !== width || workspace.meta.height !== height)
      ) {
        workspace.updateMeta({ width, height })
        if (!isCropping()) syncDocumentSize(width, height)
      }
    }
    canvas.requestRenderAll()
    if (opts?.history !== false) history.push()
    markEditDirty()
  }

  function applyFilterPreset(ops: FilterOp[], opts?: { history?: boolean }) {
    const canvas = canvasRef.value
    const targets = composeFilterTargets()
    const img = targets[0]
    if (!img || !canvas) return
    const list: NonNullable<FabricImage['filters']> = []
    for (const op of ops) {
      const value =
        'value' in op ? op.value : 'matrix' in op ? op.matrix : 0
      const next = buildFabricFilter(op.type, value as number | number[])
      if (next) list.push(next as (typeof list)[number])
    }
    const compose = isComposeMode(workspace.mode)
    for (const target of targets) {
      target.filters = list.map((filter) => filter)
      applyFabricImageFilters(target)
      if (!compose) syncMainImageSizeFromElement(target)
    }
    if (!compose) {
      // Keep workspace meta on the live bitmap so Adjust opens a matching frame.
      const { width, height } = imageSourceSize(img)
      if (
        workspace.meta &&
        (workspace.meta.width !== width || workspace.meta.height !== height)
      ) {
        workspace.updateMeta({ width, height })
        if (!isCropping()) syncDocumentSize(width, height)
      }
    }
    canvas.requestRenderAll()
    if (opts?.history !== false) history.push()
    markEditDirty()
  }

  function applyCommonPreset(id: string) {
    const preset = getFilterPreset(id)
    if (!preset || preset.comingSoon) return
    applyFilterPreset(preset.ops)
  }

  async function applyMatting(action: MattingAction) {
    const canvas = canvasRef.value
    const img = getMainImage()
    if (!canvas || !img) return false

    // Bake live Fabric filters into a bitmap (no object transform).
    if (img.filters?.length) applyFabricImageFilters(img)
    const filteredEl = mainImagePixelCanvas(img)
    if (!filteredEl) return false
    const srcW = Math.max(1, filteredEl.width)
    const srcH = Math.max(1, filteredEl.height)

    // Yield so the loading toast can paint before the CPU-heavy pass.
    await new Promise<void>((resolve) => setTimeout(resolve, 0))

    const input = imageSourceToImageData(filteredEl, srcW, srcH)
    const output = applyMattingAction(input, action)
    const pngUrl = imageDataToPngDataUrl(output)
    const next = await FabricImage.fromURL(pngUrl)
    ;(next as FabricObject & { ttMain?: boolean }).ttMain = true
    lockMainImage(next)
    next.set({
      originX: 'left',
      originY: 'top',
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
    })

    const docW = Math.max(1, Math.round(next.width || srcW))
    const docH = Math.max(1, Math.round(next.height || srcH))
    canvas.remove(img)
    syncDocumentSize(docW, docH)
    canvas.add(next)
    canvas.sendObjectToBack(next)
    fitToView()
    history.push()
    markEditDirty()
    workspace.updateMeta({ width: docW, height: docH })
    canvas.requestRenderAll()
    return true
  }

  function commitFilters() {
    history.push()
    markEditDirty()
  }

  function clearFilters() {
    const canvas = canvasRef.value
    const targets = composeFilterTargets()
    if (!targets.length || !canvas) return
    for (const img of targets) {
      img.filters = []
      applyFabricImageFilters(img)
    }
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
  }

  function deleteActive() {
    const canvas = canvasRef.value
    if (!canvas) return
    const active = canvas.getActiveObjects()
    active.forEach((obj) => {
      if ((obj as FabricObject & { ttMain?: boolean }).ttMain) return
      canvas.remove(obj)
    })
    canvas.discardActiveObject()
    refreshShapeBleed({ allowShrink: true })
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
  }

  function isAnnotationObject(obj: FabricObject) {
    const tag = obj as OverlayObject
    return !tag.ttMain && !tag.ttWatermark
  }

  function isEditingAnnotationText() {
    const active = canvasRef.value?.getActiveObject() as
      | (FabricObject & { isEditing?: boolean })
      | undefined
      | null
    return Boolean(active && active.isEditing)
  }

  function hasCopyableAnnotations() {
    const canvas = canvasRef.value
    if (!canvas || isCropping() || editor.activeTool !== 'annotate') return false
    if (isEditingAnnotationText()) return false
    return canvas.getActiveObjects().some(isAnnotationObject)
  }

  function hasAnnotationClipboard() {
    return Boolean(annotationClipboard?.templates.length)
  }

  async function copyActiveAnnotations() {
    const canvas = canvasRef.value
    if (!canvas || isCropping() || editor.activeTool !== 'annotate') return false
    if (isEditingAnnotationText()) return false
    const targets = canvas.getActiveObjects().filter(isAnnotationObject)
    if (targets.length === 0) return false
    const templates = await Promise.all(targets.map((obj) => obj.clone()))
    annotationClipboard = { templates, pasteCount: 0 }
    return true
  }

  async function pasteAnnotations() {
    const canvas = canvasRef.value
    if (!canvas || !annotationClipboard?.templates.length) return false
    if (isCropping() || editor.activeTool !== 'annotate') return false
    if (isEditingAnnotationText()) return false

    annotationClipboard.pasteCount += 1
    const z = Math.max(workspace.zoom, 0.05)
    const dx =
      (ANNOTATION_PASTE_OFFSET_SCREEN_PX * annotationClipboard.pasteCount) / z
    const dy =
      (ANNOTATION_PASTE_OFFSET_SCREEN_PX * annotationClipboard.pasteCount) / z

    const clones: FabricObject[] = []
    for (const tmpl of annotationClipboard.templates) {
      const clone = await tmpl.clone()
      clone.set({
        left: (tmpl.left ?? 0) + dx,
        top: (tmpl.top ?? 0) + dy,
        evented: true,
        selectable: true,
      })
      clone.setCoords()
      canvas.add(clone)
      clones.push(clone)
    }

    if (clones.length === 1) {
      canvas.setActiveObject(clones[0])
    } else {
      canvas.setActiveObject(new ActiveSelection(clones, { canvas }))
    }
    refreshShapeBleed({ allowShrink: false })
    canvas.requestRenderAll()
    history.push()
    markEditDirty()
    return true
  }

  async function exportBlob(mime: ExportFormat, quality = 0.92) {
    const canvas = canvasRef.value
    if (!canvas) throw new Error('画布未就绪')

    // While cropping the Fabric canvas is a larger pasteboard — export the
    // selection hole (and fixed output size), never the padded pasteboard.
    if (cropSession?.active) {
      const captured = await captureCropSelectionDataUrl()
      if (!captured) throw new Error('裁剪选区无效')
      const res = await fetch(captured.dataUrl)
      const pngBlob = await res.blob()
      if (mime === 'image/png') return pngBlob
      return convertImageBlob(pngBlob, mime, quality)
    }

    const crop = exportCropFromCanvasSize(
      canvas.getWidth(),
      canvas.getHeight(),
      workspace.meta?.width || workspace.canvasWidth || 1,
      workspace.meta?.height || workspace.canvasHeight || 1,
    )
    const nativeFormat =
      mime === 'image/png'
        ? 'png'
        : mime === 'image/webp'
          ? 'webp'
          : mime === 'image/jpeg'
            ? 'jpeg'
            : null

    if (nativeFormat) {
      const dataUrl = canvas.toDataURL({
        format: nativeFormat,
        quality,
        multiplier: 1,
        left: crop.left,
        top: crop.top,
        width: crop.width,
        height: crop.height,
        enableRetinaScaling: false,
      })
      const res = await fetch(dataUrl)
      return res.blob()
    }

    const pngUrl = canvas.toDataURL({
      format: 'png',
      quality: 1,
      multiplier: 1,
      left: crop.left,
      top: crop.top,
      width: crop.width,
      height: crop.height,
      enableRetinaScaling: false,
    })
    const pngBlob = await (await fetch(pngUrl)).blob()
    return convertImageBlob(pngBlob, mime, quality)
  }

  function dispose() {
    unlockEditViewportScrollForAnnotationDrag()
    annotateHoverTarget = null
    annotationClipboard = null
    window.removeEventListener('resize', onViewportResize)
    window.removeEventListener('keydown', onAnnotateCreateKeydown)
    canvasRef.value?.upperCanvasEl?.removeEventListener('contextmenu', onAnnotateCreateContextMenu)
    draftAnnotateObject = null
    clearStickerGhost()
    if (watermarkPreviewTimer) {
      clearTimeout(watermarkPreviewTimer)
      watermarkPreviewTimer = null
    }
    watermarkPreviewSeq += 1
    stageResizeObserver?.disconnect()
    stageResizeObserver = null
    if (stageResizeRaf) cancelAnimationFrame(stageResizeRaf)
    stageResizeRaf = 0
    canvasRef.value?.dispose()
    canvasRef.value = null
    appliedEditPaintScale = 1
    clearAllCropSnapState()
    cropSession = null
    straightenSession = null
    workspace.setCropping(false)
  }

  watch(containerRef, () => observeStageSize(), { immediate: true })

  watch(
    () =>
      [workspace.cropping, workspace.cropScaleMode, workspace.viewScaleMode] as const,
    () => syncScaleRendering(),
  )

  watch(
    () => workspace.zoom,
    () => {
      if (!canvasRef.value || isCropping()) return
      syncFabricDisplaySize()
      // paintScale buffer rebuilds on zoom — re-apply nearest/smooth sampling.
      syncScaleRendering()
      // Control chrome is screen-sized → doc-space padding changes with zoom.
      refreshShapeBleed({ allowShrink: true })
    },
  )

  watch(
    () => editor.activeTool,
    () => {
      // Right-rail panel toggles stage width; refit after layout settles.
      scheduleFitToView()
    },
  )

  watch(
    () => [
      editor.activeTool,
      editor.annotateLayout,
      editor.drawMode,
      editor.brushColor,
      editor.brushWidth,
      editor.brushOpacity,
      editor.brushHardness,
      editor.brushDensity,
      editor.fillTolerance,
    ],
    () => applyToolEffects(),
  )

  watch(
    () => [editor.activeTool, editor.annotateLayout, editor.activeStickerId] as const,
    ([tool, layout]) => {
      const canvas = canvasRef.value
      if (!canvas) return
      const annotateLike =
        tool === 'annotate' ||
        (tool === 'common' && isCommonAnnotateLayout(layout))
      canvas.off('mouse:down')
      canvas.off('mouse:down:before')
      canvas.off('mouse:move')
      canvas.off('mouse:up')
      canvas.off('mouse:out')
      const el = canvas.upperCanvasEl
      el?.removeEventListener('contextmenu', onAnnotateCreateContextMenu)
      el?.removeEventListener('mouseleave', hideStickerGhost)
      window.removeEventListener('keydown', onAnnotateCreateKeydown)
      clearAnnotateHoverHighlight()
      if (layout !== 'sticker') clearStickerGhost()
      if (isPointerSelectFamily(layout) || !annotateLike) {
        if (draftAnnotateObject) {
          canvas.remove(draftAnnotateObject)
          draftAnnotateObject = null
        }
      }
      canvas.defaultCursor = 'default'
      canvas.hoverCursor = 'move'
      if (!annotateLike) {
        clearStickerGhost()
        return
      }

      const dashFor = (style: 'solid' | 'dashed' | 'dotted', width: number) => {
        if (style === 'dashed') return [Math.max(8, width * 3), Math.max(4, width * 2)]
        if (style === 'dotted') return [Math.max(1, width), Math.max(4, width * 2)]
        return undefined
      }

      // Select: transform only — never create. No Esc/right-click create-cancel.
      if (layout === 'select') {
        canvas.selection = true
        canvas.defaultCursor = 'default'
        canvas.hoverCursor = 'move'
        return
      }

      // Brush / shape / sticker / cutout tools: Esc or right-click → select.
      el?.addEventListener('contextmenu', onAnnotateCreateContextMenu)
      window.addEventListener('keydown', onAnnotateCreateKeydown)

      // Paint-like cutout: drag a rect / free path, punch main → sticker.
      // Unlike continuous create, hit existing annotation → select/move, keep cut tool.
      if (layout === 'selectRect' || layout === 'selectFree') {
        canvas.selection = false
        canvas.defaultCursor = 'crosshair'
        canvas.hoverCursor = 'move'
        let originX = 0
        let originY = 0
        let lastX = 0
        let lastY = 0
        let marquee: Rect | null = null
        let freeDraft: Path | null = null
        const freePoints: CutoutPoint[] = []

        const syncMarquee = () => {
          if (!marquee) return
          marquee.set({
            left: Math.min(originX, lastX),
            top: Math.min(originY, lastY),
            width: Math.max(1, Math.abs(lastX - originX)),
            height: Math.max(1, Math.abs(lastY - originY)),
          })
          marquee.setCoords()
        }

        canvas.on('mouse:down', (opt) => {
          if (isAnnotateCreateRightClick(opt.e)) {
            opt.e.preventDefault()
            returnToAnnotateSelect()
            return
          }
          if ((opt.e as MouseEvent).button !== 0) return
          // Hit existing annotation → select/move it, but KEEP the cut tool.
          if (pointerOnAnnotation(canvas, opt.e, opt.target)) {
            clearAnnotateHoverHighlight()
            const hit = opt.target
            if (hit && !(hit as { ttMain?: boolean }).ttMain) {
              canvas.setActiveObject(hit)
              syncSelectionDetail()
              canvas.requestRenderAll()
            }
            return
          }
          clearAnnotateHoverHighlight()
          const p = documentScenePointFromEvent(opt.e)
          originX = p.x
          originY = p.y
          lastX = p.x
          lastY = p.y
          canvas.discardActiveObject()
          if (layout === 'selectRect') {
            // strokeWidth 0: fill box == cut box (dashed stroke would inflate perception).
            marquee = new Rect({
              left: p.x,
              top: p.y,
              originX: 'left',
              originY: 'top',
              width: 1,
              height: 1,
              fill: 'rgba(0, 120, 215, 0.18)',
              stroke: '#0078d7',
              strokeWidth: 0,
              strokeDashArray: undefined,
              selectable: false,
              evented: false,
              objectCaching: false,
              excludeFromExport: true,
            })
            draftAnnotateObject = marquee
            canvas.add(marquee)
          } else {
            freePoints.length = 0
            freePoints.push({ x: p.x, y: p.y })
            freeDraft = new Path(freePathData(freePoints, true), {
              fill: 'rgba(0, 120, 215, 0.18)',
              stroke: '#0078d7',
              strokeWidth: 1,
              strokeDashArray: [4, 3],
              strokeUniform: true,
              selectable: false,
              evented: false,
              objectCaching: false,
              excludeFromExport: true,
            })
            draftAnnotateObject = freeDraft
            canvas.add(freeDraft)
          }
          canvas.requestRenderAll()
        })
        canvas.on('mouse:move', (opt) => {
          const cutting = Boolean(marquee || freeDraft)
          if (cutting) {
            syncAnnotateHoverHighlight(canvas, null, { drawing: true })
            const p = documentScenePointFromEvent(opt.e)
            lastX = p.x
            lastY = p.y
            if (marquee) {
              syncMarquee()
              canvas.requestRenderAll()
              return
            }
            if (freeDraft) {
              const last = freePoints[freePoints.length - 1]
              if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 2) {
                freePoints.push({ x: p.x, y: p.y })
                const next = new Path(freePathData(freePoints, true), {
                  fill: 'rgba(0, 120, 215, 0.18)',
                  stroke: '#0078d7',
                  strokeWidth: 1,
                  strokeDashArray: [4, 3],
                  strokeUniform: true,
                  selectable: false,
                  evented: false,
                  objectCaching: false,
                  excludeFromExport: true,
                })
                canvas.remove(freeDraft)
                freeDraft = next
                draftAnnotateObject = next
                canvas.add(next)
                canvas.requestRenderAll()
              }
            }
            return
          }
          trackCutoutDrawHover(canvas, opt.e, false)
        })
        canvas.on('mouse:up', (opt) => {
          if (layout === 'selectRect') {
            const box = marquee
            marquee = null
            draftAnnotateObject = null
            if (!box || !canvas.getObjects().includes(box)) return
            // Prefer live pointer corners over Fabric rect props (stroke/cache quirks).
            if (opt?.e) {
              const p = documentScenePointFromEvent(opt.e)
              lastX = p.x
              lastY = p.y
            }
            const left = Math.min(originX, lastX)
            const top = Math.min(originY, lastY)
            const width = Math.abs(lastX - originX)
            const height = Math.abs(lastY - originY)
            canvas.remove(box)
            void commitCutoutSelection({ kind: 'rect', left, top, width, height }).then(
              (ok) => {
                if (!ok) canvas.requestRenderAll()
              },
            )
            return
          }
          const draft = freeDraft
          freeDraft = null
          draftAnnotateObject = null
          if (opt?.e) {
            const p = documentScenePointFromEvent(opt.e)
            const last = freePoints[freePoints.length - 1]
            if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 1) {
              freePoints.push({ x: p.x, y: p.y })
            }
          }
          const points = freePoints.slice()
          freePoints.length = 0
          if (!draft || !canvas.getObjects().includes(draft)) return
          canvas.remove(draft)
          void commitCutoutSelection({ kind: 'free', points }).then((ok) => {
            if (!ok) canvas.requestRenderAll()
          })
        })
        return
      }

      // Magic-wand cut: click connected same-color on main → sticker (fill tolerance).
      if (layout === 'selectWand') {
        canvas.selection = false
        canvas.defaultCursor = 'crosshair'
        canvas.hoverCursor = 'move'
        canvas.on('mouse:move', (opt) => {
          trackCutoutDrawHover(canvas, opt.e, false)
        })
        canvas.on('mouse:down', (opt) => {
          if (isAnnotateCreateRightClick(opt.e)) {
            opt.e.preventDefault()
            returnToAnnotateSelect()
            return
          }
          if ((opt.e as MouseEvent).button !== 0) return
          if (pointerOnAnnotation(canvas, opt.e, opt.target)) {
            clearAnnotateHoverHighlight()
            const hit = opt.target
            if (hit && !(hit as { ttMain?: boolean }).ttMain) {
              canvas.setActiveObject(hit)
              syncSelectionDetail()
              canvas.requestRenderAll()
            }
            return
          }
          clearAnnotateHoverHighlight()
          const p = documentScenePointFromEvent(opt.e)
          canvas.discardActiveObject()
          void commitWandCutout(p.x, p.y).then((ok) => {
            if (!ok) canvas.requestRenderAll()
          })
        })
        return
      }

      // Sticker: ghost follows pointer; left-click places; Esc / right-click → select.
      if (layout === 'sticker') {
        canvas.selection = false
        canvas.defaultCursor = 'copy'
        canvas.hoverCursor = 'copy'
        const sticker = editor.stickerPalette.find((s) => s.id === editor.activeStickerId)
        if (sticker) void ensureStickerGhost(sticker.url)
        else clearStickerGhost()

        canvas.on('mouse:move', (opt) => {
          canvas.setCursor('copy')
          const p = documentScenePointFromEvent(opt.e)
          moveStickerGhost(p.x, p.y)
        })
        // Pointer left the canvas element — hide so the ghost doesn't linger.
        el?.addEventListener('mouseleave', hideStickerGhost)
        canvas.on('mouse:down', (opt) => {
          if (isAnnotateCreateRightClick(opt.e)) {
            opt.e.preventDefault()
            returnToAnnotateSelect()
            return
          }
          if ((opt.e as MouseEvent).button !== 0) return
          const active = editor.stickerPalette.find((s) => s.id === editor.activeStickerId)
          if (!active) return
          const p = documentScenePointFromEvent(opt.e)
          canvas.discardActiveObject()
          void addSticker(active.url, p).then(() => {
            // Keep ghost on top for the next placement.
            if (stickerGhost && canvas.getObjects().includes(stickerGhost)) {
              canvas.bringObjectToFront(stickerGhost)
            }
            moveStickerGhost(p.x, p.y)
          })
        })
        return
      }

      // Brush: continuous strokes; Esc / right-click → select.
      if (isBrushLayout(layout)) {
        canvas.defaultCursor = 'crosshair'
        canvas.freeDrawingCursor = 'crosshair'
        canvas.hoverCursor = 'crosshair'
        canvas.on('mouse:down:before', (opt) => {
          if (isAnnotateCreateRightClick(opt.e)) {
            opt.e.preventDefault()
            returnToAnnotateSelect()
          }
        })
        return
      }

      // Paint bucket: click to flood-fill; ignore existing overlays until select.
      if (layout === 'fill') {
        canvas.selection = false
        canvas.defaultCursor = 'crosshair'
        canvas.hoverCursor = 'crosshair'
        canvas.on('mouse:down', (opt) => {
          if (isAnnotateCreateRightClick(opt.e)) {
            opt.e.preventDefault()
            returnToAnnotateSelect()
            return
          }
          if ((opt.e as MouseEvent).button !== 0) return
          clearAnnotateHoverHighlight()
          const p = documentScenePointFromEvent(opt.e)
          void commitPaintBucketFill(p.x, p.y)
        })
        return
      }

      // Line: two endpoints (not a bounding-box diagonal).
      if (layout === 'line') {
        canvas.selection = false
        canvas.defaultCursor = 'crosshair'
        canvas.hoverCursor = 'crosshair'
        let line: Line | null = null
        canvas.on('mouse:down', (opt) => {
          if (isAnnotateCreateRightClick(opt.e)) {
            opt.e.preventDefault()
            returnToAnnotateSelect()
            return
          }
          if ((opt.e as MouseEvent).button !== 0) return
          clearAnnotateHoverHighlight()
          const p = documentScenePointFromEvent(opt.e)
          line = new Line([p.x, p.y, p.x, p.y], {
            stroke: editor.brushColor,
            strokeWidth: editor.brushWidth,
            strokeDashArray: dashFor(editor.brushStrokeStyle, editor.brushWidth),
            selectable: false,
            evented: false,
          })
          tagAnnotateKind(line, 'line')
          draftAnnotateObject = line
          canvas.discardActiveObject()
          canvas.add(line)
        })
        canvas.on('mouse:move', (opt) => {
          if (!line) return
          const p = documentScenePointFromEvent(opt.e)
          line.set({ x2: p.x, y2: p.y })
          canvas.requestRenderAll()
        })
        canvas.on('mouse:up', () => {
          if (!line) return
          const drawn = line
          line = null
          draftAnnotateObject = null
          if (!canvas.getObjects().includes(drawn)) return
          const x1 = drawn.x1 ?? 0
          const y1 = drawn.y1 ?? 0
          const x2 = drawn.x2 ?? 0
          const y2 = drawn.y2 ?? 0
          if (Math.hypot(x2 - x1, y2 - y1) < 2) {
            canvas.remove(drawn)
            canvas.requestRenderAll()
            return
          }
          sealCreatedAnnotation(drawn)
          refreshShapeBleed({ allowShrink: false })
          canvas.requestRenderAll()
          history.push()
          markEditDirty()
        })
        return
      }

      // Shape group: two-point diagonal drag sets size (rect/circle/…/text/icons/arrow).
      const boxLayouts = new Set([
        'rect',
        'circle',
        'triangle',
        'text',
        'arrow',
        'star',
        'heart',
        'location',
        'polygon',
      ])
      if (!boxLayouts.has(layout)) return

      canvas.selection = false
      canvas.defaultCursor = layout === 'text' ? 'text' : 'crosshair'
      canvas.hoverCursor = layout === 'text' ? 'text' : 'crosshair'
      let shape: FabricObject | null = null
      let originX = 0
      let originY = 0

      const shapeStrokeCommon = {
        fill: editor.shapeFill,
        stroke: editor.shapeStroke || undefined,
        strokeWidth: editor.shapeStrokeWidth,
        strokeUniform: true as const,
        strokeDashArray: shapeDashArray(editor.shapeStrokeStyle, editor.shapeStrokeWidth),
      }

      const placeShape = (x1: number, y1: number): FabricObject => {
        const common = {
          left: x1,
          top: y1,
          originX: 'left' as const,
          originY: 'top' as const,
          selectable: false,
          evented: false,
        }
        if (layout === 'circle') {
          return new Ellipse({ ...common, ...shapeStrokeCommon, rx: 0.5, ry: 0.5 })
        }
        if (layout === 'triangle') {
          return new Triangle({ ...common, ...shapeStrokeCommon, width: 1, height: 1 })
        }
        if (layout === 'rect') {
          const radius = Math.max(0, editor.shapeCornerRadius)
          return new Rect({ ...common, ...shapeStrokeCommon, width: 1, height: 1, rx: radius, ry: radius })
        }
        if (layout === 'text') {
          return new Textbox('', {
            ...common,
            fill: editor.textColor,
            fontSize: editor.textSize,
            fontFamily: editor.textFontFamily,
            fontWeight: editor.textBold ? 'bold' : 'normal',
            fontStyle: editor.textItalic ? 'italic' : 'normal',
            underline: editor.textUnderline,
            textAlign: editor.textAlign,
            lineHeight: editor.textLineHeight,
            textBackgroundColor: editor.textBackground || undefined,
            stroke: editor.textStrokeWidth > 0 ? editor.textStroke : undefined,
            strokeWidth: editor.textStrokeWidth,
            width: 1,
          })
        }
        if (layout === 'arrow') {
          const width = editor.brushWidth
          const style = editor.brushStrokeStyle
          return new Path('M4 12 H16 M12 6 L18 12 L12 18', {
            ...common,
            fill: '',
            stroke: editor.brushColor,
            strokeWidth: width,
            strokeDashArray: dashFor(style, width),
            strokeLineCap: 'round',
            strokeLineJoin: 'round',
            scaleX: 0.01,
            scaleY: 0.01,
          })
        }
        if (layout === 'heart') {
          return new Path(
            'M 12 21 S 2 15.5 2.5 9.5 A 5.5 5.5 0 0 1 12 6.5 A 5.5 5.5 0 0 1 21.5 9.5 C 22 15.5 12 21 12 21 Z',
            { ...common, ...shapeStrokeCommon, scaleX: 0.01, scaleY: 0.01 },
          )
        }
        if (layout === 'location') {
          return new Path(
            'M12 22s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12zm0-9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
            { ...common, ...shapeStrokeCommon, scaleX: 0.01, scaleY: 0.01 },
          )
        }
        if (layout === 'polygon') {
          return new Polygon(
            [
              { x: 50, y: 0 },
              { x: 100, y: 38 },
              { x: 82, y: 100 },
              { x: 18, y: 100 },
              { x: 0, y: 38 },
            ],
            { ...common, ...shapeStrokeCommon, scaleX: 0.01, scaleY: 0.01 },
          )
        }
        // star
        return new Polygon(
          [
            { x: 50, y: 0 },
            { x: 61, y: 35 },
            { x: 98, y: 35 },
            { x: 68, y: 57 },
            { x: 79, y: 91 },
            { x: 50, y: 70 },
            { x: 21, y: 91 },
            { x: 32, y: 57 },
            { x: 2, y: 35 },
            { x: 39, y: 35 },
          ],
          { ...common, ...shapeStrokeCommon, scaleX: 0.01, scaleY: 0.01 },
        )
      }

      const makeShape = (x1: number, y1: number) => {
        const obj = placeShape(x1, y1)
        tagAnnotateKind(obj, layout as AnnotateLayout)
        return obj
      }

      const resizeShape = (obj: FabricObject, x1: number, y1: number) => {
        const left = Math.min(originX, x1)
        const top = Math.min(originY, y1)
        const width = Math.max(1, Math.abs(x1 - originX))
        const height = Math.max(1, Math.abs(y1 - originY))
        if (obj instanceof Ellipse) {
          obj.set({ left, top, rx: width / 2, ry: height / 2 })
        } else if (obj instanceof Textbox) {
          const fontSize = Math.max(12, Math.round(height * 0.65))
          obj.set({ left, top, width, fontSize })
        } else if (obj instanceof Rect || obj instanceof Triangle) {
          obj.set({ left, top, width, height, scaleX: 1, scaleY: 1 })
        } else {
          // Path / Polygon: fit by scale to the drag box.
          const baseW = Math.max(1, obj.width ?? 1)
          const baseH = Math.max(1, obj.height ?? 1)
          obj.set({
            left,
            top,
            scaleX: width / baseW,
            scaleY: height / baseH,
          })
        }
        obj.setCoords()
      }

      const dragSize = (obj: FabricObject) => {
        if (obj instanceof Ellipse) return { w: obj.rx * 2, h: obj.ry * 2 }
        if (obj instanceof Textbox) return { w: obj.width ?? 0, h: obj.fontSize ?? 0 }
        return { w: obj.getScaledWidth(), h: obj.getScaledHeight() }
      }

      canvas.on('mouse:down', (opt) => {
        if (isAnnotateCreateRightClick(opt.e)) {
          opt.e.preventDefault()
          returnToAnnotateSelect()
          return
        }
        if ((opt.e as MouseEvent).button !== 0) return
        // Editing text, or the click that just exited edit — don't open a new box.
        if (isEditingAnnotationText()) return
        if (suppressTextCreateUntilMouseUp) return
        clearAnnotateHoverHighlight()
        const p = documentScenePointFromEvent(opt.e)
        originX = p.x
        originY = p.y
        shape = makeShape(p.x, p.y)
        draftAnnotateObject = shape
        canvas.discardActiveObject()
        canvas.add(shape)
        canvas.requestRenderAll()
      })
      canvas.on('mouse:move', (opt) => {
        if (!shape) return
        const p = documentScenePointFromEvent(opt.e)
        resizeShape(shape, p.x, p.y)
        canvas.requestRenderAll()
      })
      canvas.on('mouse:up', () => {
        if (suppressTextCreateUntilMouseUp) {
          suppressTextCreateUntilMouseUp = false
          return
        }
        if (!shape) return
        const drawn = shape
        shape = null
        draftAnnotateObject = null
        // Cancelled mid-drag (Esc/right-click) already removed the draft.
        if (!canvas.getObjects().includes(drawn)) return
        const { w: dragW, h: dragH } = dragSize(drawn)
        if (dragW < 3 && dragH < 3) {
          canvas.remove(drawn)
          refreshShapeBleed({ allowShrink: true })
          canvas.requestRenderAll()
          return
        }
        drawn.setCoords()
        // Text: enter edit now; history commits when editing exits.
        if (layout === 'text' && drawn instanceof Textbox) {
          beginCreatedTextEdit(drawn)
          refreshShapeBleed({ allowShrink: true })
          canvas.requestRenderAll()
          return
        }
        // Continuous create: leave unselected / non-evented until select tool.
        sealCreatedAnnotation(drawn)
        refreshShapeBleed({ allowShrink: true })
        canvas.requestRenderAll()
        history.push()
        markEditDirty()
      })
    },
  )

  onBeforeUnmount(() => dispose())

  return {
    canvas: canvasRef,
    history,
    mount,
    loadFromUrl,
    replaceMainFromUrl,
    swapMainForPlayback,
    swapMainFromPixels,
    commitPendingEdits,
    bakeFiltersIntoMain,
    hasAnnotationOverlays,
    captureAdjustRecipe,
    takePendingAdjustRecipe,
    isCropSessionDirty,
    abortCropSession,
    setInteractive,
    fitToView,
    setZoom,
    applyToolEffects,
    flip,
    rotateBy,
    setAngle,
    beginCropStraighten,
    endCropStraighten,
    resizeImage,
    startCrop,
    setCropCornerRadius,
    applyCrop,
    isCropping,
    beginCropImagePan,
    panMainImageToOffset,
    endCropImagePan,
    beginCropHandleSnap,
    endCropHandleSnap,
    scaleMainImageBy,
    setCropFrameBox,
    commitCropFrameBox,
    snapCropImageToFrame,
    addText,
    addShape,
    addIcon,
    addSticker,
    styleActiveSticker,
    removeActiveStickerBackground,
    clearAnnotateSelection,
    styleActiveText,
    styleActiveShape,
    applyFilter,
    applyFilterPreset,
    applyCommonPreset,
    applyMatting,
    bakeAnnotations: flattenAnnotationsIntoMain,
    commitFilters,
    clearFilters,
    deleteActive,
    hasCopyableAnnotations,
    hasAnnotationClipboard,
    isEditingAnnotationText,
    copyActiveAnnotations,
    pasteAnnotations,
    pasteClipboardImageAsSticker,
    composePdfSheet,
    snapshotComposeEdits,
    hasComposeSourceImages,
    applyComposeEdits,
    setPdfWatermarkOverlay,
    invalidatePdfComposeOverlays,
    exportBlob,
    getMainImage,
    dispose,
  }
}
