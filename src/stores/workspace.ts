import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { CropRotateMode, ImageMeta, WorkspaceMode } from '@/types'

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
  const hasImage = computed(() => Boolean(meta.value))
  const objectUrl = ref<string | null>(null)
  /** Fabric document size in image pixels */
  const canvasWidth = ref(0)
  const canvasHeight = ref(0)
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
  /** Which selection edges are currently snapped to the image. */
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
    cropAngle.value = Number.isFinite(n) ? Math.min(180, Math.max(-180, n)) : 0
  }

  function setCropRotateMode(next: CropRotateMode) {
    cropRotateMode.value = next
  }

  function setCropSnapEdges(next: {
    left?: boolean
    right?: boolean
    top?: boolean
    bottom?: boolean
  }) {
    cropSnapEdges.value = {
      left: Boolean(next.left),
      right: Boolean(next.right),
      top: Boolean(next.top),
      bottom: Boolean(next.bottom),
    }
  }

  function setCropImageZoom(next: number) {
    cropImageZoom.value = Math.min(8, Math.max(0.05, next))
  }

  function setCropIsFree(next: boolean) {
    cropIsFree.value = next
  }

  function setCropStyle(shape: 'rect' | 'roundRect' | 'ellipse', cornerRadius?: number) {
    cropShape.value = shape
    if (typeof cornerRadius === 'number' && Number.isFinite(cornerRadius)) {
      cropCornerRadius.value = Math.max(0, cornerRadius)
    }
  }

  function setCropFrame(frame: { left: number; top: number; width: number; height: number } | null) {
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
    canvasWidth.value = Math.max(0, Math.round(width))
    canvasHeight.value = Math.max(0, Math.round(height))
  }

  function setImage(info: ImageMeta, url: string | null) {
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
    meta.value = info
    fileName.value = info.name
    objectUrl.value = url
    dirty.value = false
    setCanvasSize(info.width, info.height)
  }

  function clearImage() {
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = null
    meta.value = null
    fileName.value = ''
    dirty.value = false
    mode.value = 'preview'
    zoom.value = 1
    zoomAnchor.value = 'fit'
    canvasWidth.value = 0
    canvasHeight.value = 0
    cropping.value = false
    cropShape.value = 'rect'
    cropCornerRadius.value = 32
    cropFrame.value = null
    cropIsFree.value = true
    cropImageZoom.value = 1
    cropSnapEdges.value = { left: false, right: false, top: false, bottom: false }
    cropAngle.value = 0
    cropRotateMode.value = 'match'
  }

  function markDirty(value = true) {
    dirty.value = value
  }

  function updateMeta(partial: Partial<ImageMeta>) {
    if (!meta.value) return
    meta.value = { ...meta.value, ...partial }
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
    hasImage,
    objectUrl,
    canvasWidth,
    canvasHeight,
    cropping,
    cropShape,
    cropCornerRadius,
    cropFrame,
    cropIsFree,
    cropImageZoom,
    cropSnapEdges,
    cropAngle,
    cropRotateMode,
    setMode,
    setCropping,
    setCropStyle,
    setCropFrame,
    setCropIsFree,
    setCropImageZoom,
    setCropSnapEdges,
    setCropAngle,
    setCropRotateMode,
    setZoom,
    bumpFitLayout,
    setCanvasSize,
    setImage,
    clearImage,
    markDirty,
    updateMeta,
  }
})
