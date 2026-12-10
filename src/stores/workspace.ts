import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type {
  CropRotateMode,
  CropScaleMode,
  ImageMeta,
  ViewScaleMode,
  WorkspaceMode,
} from '@/types'
import { SHAPE_CANVAS_BLEED } from '@/utils/editCanvasBleed'

export const useWorkspaceStore = defineStore('workspace', () => {
  const mode = ref<WorkspaceMode>('preview')
  const fileName = ref('')
  const meta = ref<ImageMeta | null>(null)
  /** Display scale of the document canvas inside the pasteboard */
  const zoom = ref(1)
  /** How the next zoom change should anchor the viewport */
  const zoomAnchor = ref<'viewport' | 'fit'>('fit')
  /** Incremented on fitToView so the stage recenters even if zoom is unchanged. */
  const fitLayoutNonce = ref(0)
  const dirty = ref(false)
  /**
   * Monotonic content stamp for navigator thumbs / exporters.
   * `dirty` alone stays `true` after the first edit, so watchers must not key
   * off that boolean — bump this whenever canvas content actually changes.
   */
  const contentRevision = ref(0)
  const hasImage = computed(() => Boolean(meta.value))
  const objectUrl = ref<string | null>(null)
  /** Fabric document size in image pixels */
  const canvasWidth = ref(0)
  const canvasHeight = ref(0)
  /**
   * Edit-mode symmetric margin (document px) around the image so annotations /
   * selection controls past the edge stay on the Fabric bitmap. Grows with
   * overhanging objects; crop mode ignores this (bleed forced to 0).
   */
  const shapeBleed = ref(SHAPE_CANVAS_BLEED)
  /** Crop compose mode */
  const cropping = ref(false)
  /** Shape preview is CSS on the stage (not Fabric), so it stays aligned. */
  const cropShape = ref<'rect' | 'roundRect' | 'ellipse'>('rect')
  const cropCornerRadius = ref(32)
  /**
   * Selection rect in pasteboard (Fabric) coordinates.
   * meta.width/height is the real document; canvasWidth/Height may be a larger pasteboard
   * so overflow outside the selection stays visible under the dim mask.
   */
  const cropFrame = ref<{ left: number; top: number; width: number; height: number } | null>(
    null,
  )
  /** True when crop is free (not a locked size/ratio preset). */
  const cropIsFree = ref(true)
  /** Absolute image scale while cropping (1 = 100% natural pixels). */
  const cropImageZoom = ref(1)
  /** Which selection edges are flush-aligned with the image (yellow chrome — not “snapping”). */
  const cropSnapEdges = ref({ left: false, right: false, top: false, bottom: false })
  /** Straighten angle (degrees) while cropping — shared by dial + adjust panel. */
  const cropAngle = ref(0)
  /**
   * Crop rotate tool (always on while cropping; default match):
   * - match: center-pivot; auto cover-scale so the crop stays filled by the image
   * - free: center-pivot; keep image scale; no cover/contain auto-scale
   * - internal: center-pivot; crop size fixed; contain-scale so the image fits inside
   * - size: image scale fixed; expand the crop frame so the image fits inside
   */
  const cropRotateMode = ref<CropRotateMode>('match')
  /**
   * Crop image resample mode while adjusting (preview matches apply result).
   * Persists across crop sessions in this run; defaults to smooth.
   */
  const cropScaleMode = ref<CropScaleMode>('smooth')
  /**
   * Viewport zoom display resample (status bar). Display-only — never baked into
   * document / export pixels. Independent from cropScaleMode.
   */
  const viewScaleMode = ref<ViewScaleMode>('smooth')

  function setMode(next: WorkspaceMode) {
    mode.value = next
  }

  function setCropping(next: boolean) {
    const entering = next && !cropping.value
    cropping.value = next
    if (entering) {
      // Only reset rotate mode on false→true; preset changes while cropping keep it.
      cropRotateMode.value = 'match'
    } else if (!next) {
      cropShape.value = 'rect'
      cropCornerRadius.value = 32
      cropFrame.value = null
      cropIsFree.value = true
      cropImageZoom.value = 1
      cropSnapEdges.value = { left: false, right: false, top: false, bottom: false }
      cropAngle.value = 0
      cropRotateMode.value = 'match'
    }
  }

  function setCropAngle(next: number) {
    const n = Number(next)
    const v = Number.isFinite(n) ? Math.min(180, Math.max(-180, n)) : 0
    if (cropAngle.value === v) return
    cropAngle.value = v
  }

  function setCropRotateMode(next: CropRotateMode) {
    cropRotateMode.value = next
  }

  function setCropScaleMode(next: CropScaleMode) {
    if (next !== 'smooth' && next !== 'nearest') return
    if (cropScaleMode.value === next) return
    cropScaleMode.value = next
  }

  function setViewScaleMode(next: ViewScaleMode) {
    if (next !== 'smooth' && next !== 'nearest') return
    if (viewScaleMode.value === next) return
    viewScaleMode.value = next
  }

  function setCropSnapEdges(next: {
    left?: boolean
    right?: boolean
    top?: boolean
    bottom?: boolean
  }) {
    const left = Boolean(next.left)
    const right = Boolean(next.right)
    const top = Boolean(next.top)
    const bottom = Boolean(next.bottom)
    const cur = cropSnapEdges.value
    if (
      cur.left === left &&
      cur.right === right &&
      cur.top === top &&
      cur.bottom === bottom
    ) {
      return
    }
    cropSnapEdges.value = { left, right, top, bottom }
  }

  function setCropImageZoom(next: number) {
    const v = Math.min(8, Math.max(0.05, next))
    if (cropImageZoom.value === v) return
    cropImageZoom.value = v
  }

  function setCropIsFree(next: boolean) {
    if (cropIsFree.value === next) return
    cropIsFree.value = next
  }

  function setCropStyle(shape: 'rect' | 'roundRect' | 'ellipse', cornerRadius?: number) {
    cropShape.value = shape
    if (typeof cornerRadius === 'number' && Number.isFinite(cornerRadius)) {
      cropCornerRadius.value = Math.max(0, cornerRadius)
    }
  }

  function setCropFrame(frame: { left: number; top: number; width: number; height: number } | null) {
    const cur = cropFrame.value
    if (
      cur === frame ||
      (cur &&
        frame &&
        cur.left === frame.left &&
        cur.top === frame.top &&
        cur.width === frame.width &&
        cur.height === frame.height)
    ) {
      return
    }
    cropFrame.value = frame
  }

  function setZoom(next: number, anchor: 'viewport' | 'fit' = 'viewport') {
    zoomAnchor.value = anchor
    zoom.value = Math.min(8, Math.max(0.05, next))
  }

  function bumpFitLayout() {
    fitLayoutNonce.value += 1
  }

  function setCanvasSize(width: number, height: number) {
    const w = Math.max(0, Math.round(width))
    const h = Math.max(0, Math.round(height))
    if (canvasWidth.value === w && canvasHeight.value === h) return
    canvasWidth.value = w
    canvasHeight.value = h
  }

  function setShapeBleed(next: number) {
    const v = Math.max(0, Math.round(next))
    if (shapeBleed.value === v) return
    shapeBleed.value = v
  }

  function setImage(info: ImageMeta, url: string | null) {
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
    meta.value = info
    fileName.value = info.name
    objectUrl.value = url
    dirty.value = false
    contentRevision.value = 0
    setCanvasSize(info.width, info.height)
  }

  function clearImage() {
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = null
    meta.value = null
    fileName.value = ''
    dirty.value = false
    contentRevision.value = 0
    mode.value = 'preview'
    zoom.value = 1
    zoomAnchor.value = 'fit'
    canvasWidth.value = 0
    canvasHeight.value = 0
    shapeBleed.value = SHAPE_CANVAS_BLEED
    cropping.value = false
    cropShape.value = 'rect'
    cropCornerRadius.value = 32
    cropFrame.value = null
    cropIsFree.value = true
    cropImageZoom.value = 1
    cropSnapEdges.value = { left: false, right: false, top: false, bottom: false }
    cropAngle.value = 0
    cropRotateMode.value = 'match'
    cropScaleMode.value = 'smooth'
    viewScaleMode.value = 'smooth'
  }

  function markDirty(value = true) {
    dirty.value = value
    if (value) contentRevision.value += 1
  }

  /** Content changed without flipping dirty (e.g. undo back to last saved). */
  function bumpContentRevision() {
    contentRevision.value += 1
  }

  function updateMeta(partial: Partial<ImageMeta>) {
    if (!meta.value) return
    const cur = meta.value
    let changed = false
    for (const key of Object.keys(partial) as (keyof ImageMeta)[]) {
      if (partial[key] !== undefined && cur[key] !== partial[key]) {
        changed = true
        break
      }
    }
    if (!changed) return
    meta.value = { ...cur, ...partial }
    // During crop, canvas size is owned by layoutCropStage (pasteboard ≥ selection).
    if (!cropping.value && (partial.width != null || partial.height != null)) {
      setCanvasSize(meta.value.width, meta.value.height)
    }
  }

  return {
    mode,
    fileName,
    meta,
    zoom,
    zoomAnchor,
    fitLayoutNonce,
    dirty,
    contentRevision,
    hasImage,
    objectUrl,
    canvasWidth,
    canvasHeight,
    shapeBleed,
    cropping,
    cropShape,
    cropCornerRadius,
    cropFrame,
    cropIsFree,
    cropImageZoom,
    cropSnapEdges,
    cropAngle,
    cropRotateMode,
    cropScaleMode,
    viewScaleMode,
    setMode,
    setCropping,
    setCropStyle,
    setCropFrame,
    setCropIsFree,
    setCropImageZoom,
    setCropSnapEdges,
    setCropAngle,
    setCropRotateMode,
    setCropScaleMode,
    setViewScaleMode,
    setZoom,
    bumpFitLayout,
    setCanvasSize,
    setShapeBleed,
    setImage,
    clearImage,
    markDirty,
    bumpContentRevision,
    updateMeta,
  }
})
