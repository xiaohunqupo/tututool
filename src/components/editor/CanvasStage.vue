<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import { useWorkspaceStore } from '@/stores/workspace'
import NavigatorMinimap from '@/components/editor/NavigatorMinimap.vue'
import {
  documentCardOverflowsViewport,
  editCanvasBleedLayout,
  editHostOverflowsViewport,
  exportCropFromCanvasSize,
  navigatorScrollTarget,
  scrollDeltaToCenterCard,
} from '@/utils/editCanvasBleed'
import { snapEnabled, watchSnapModifier } from '@/utils/snapModifier'

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

const canvasEl = ref<HTMLCanvasElement | null>(null)
const viewportRef = ref<HTMLElement | null>(null)
const scalerRef = ref<HTMLElement | null>(null)
const api = inject(fabricApiKey)
const workspace = useWorkspaceStore()
const panning = ref(false)
const imageDragging = ref(false)
const panLast = ref({ x: 0, y: 0 })
const showNavigator = ref(false)
/** True when the document card fits the viewport (ignore bleed overhang). */
const documentCardFits = ref(true)
/**
 * True when the edit host (card + bleed) fits the viewport.
 * Large overhang annotations grow bleed past the viewport even while the card
 * still fits — scroll snap / pan must follow the host, not only the card.
 */
const editHostFits = ref(true)
const navThumb = ref('')
const navView = ref({ x: 0, y: 0, w: 1, h: 1 })
/** Reactive viewport client box so crop scaler absolute-center tracks resize. */
const viewportClient = ref({ width: 0, height: 0 })

const cropDrag = ref<{
  mode: 'move' | HandleDir
  startX: number
  startY: number
  origin: { left: number; top: number; width: number; height: number }
  /** Pasteboard origin in viewport px; scaler screen pos = this + frameEdges. */
  pasteboardScreen: { left: number; top: number }
  /** Frozen scaler CSS size (px) so mid-drag board sync cannot resize the layer. */
  pasteboardScreenSize: { width: number; height: number }
  /** False until the pointer actually moves — click must not freeze/commit. */
  moved: boolean
  /** True after a handle-edge snap acquire; cleared when that snap releases. */
  snapLatched: boolean
  /** Max screen-px travel after pan threshold (rebased); skip stage rebuild if tiny. */
  travelSq: number
} | null>(null)

const hasDocument = computed(() => workspace.canvasWidth > 0 && workspace.canvasHeight > 0)
const docAspect = computed(() => {
  if (workspace.cropping && workspace.cropFrame) {
    return workspace.cropFrame.width / Math.max(1, workspace.cropFrame.height)
  }
  return workspace.canvasHeight > 0 ? workspace.canvasWidth / workspace.canvasHeight : 1
})

/** Shared bleed layout: document-sized card + overhanging Fabric frame. */
const bleedLayout = computed(() =>
  editCanvasBleedLayout({
    width: workspace.canvasWidth,
    height: workspace.canvasHeight,
    zoom: workspace.zoom,
    cropping: workspace.cropping,
    bleed: workspace.shapeBleed,
  }),
)

/** Doc box → screen edges via consistent rounding (not round(w*z)). */
function screenEdges(
  left: number,
  top: number,
  width: number,
  height: number,
  z: number,
) {
  const l = Math.round(left * z)
  const t = Math.round(top * z)
  const r = Math.round((left + width) * z)
  const b = Math.round((top + height) * z)
  return { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t }
}

/**
 * Grid item: includes control bleed so a centered overflow:auto viewport cannot
 * clip top/left handles (start-edge overhang is unreachable when scrolling).
 * Crop: host === pasteboard (absolute-centered).
 */
const hostStyle = computed(() => {
  if (!hasDocument.value) return { width: '0px', height: '0px' }
  const z = workspace.zoom
  const frame = workspace.cropFrame
  const drag = cropDrag.value
  const freezingPasteboard = Boolean(drag && drag.moved && frame)

  let w: number
  let h: number
  if (freezingPasteboard && drag) {
    w = drag.pasteboardScreenSize.width
    h = drag.pasteboardScreenSize.height
  } else if (workspace.cropping) {
    const board = screenEdges(0, 0, workspace.canvasWidth, workspace.canvasHeight, z)
    w = Math.max(1, board.width)
    h = Math.max(1, board.height)
  } else {
    w = bleedLayout.value.host.width
    h = bleedLayout.value.host.height
  }

  const style: Record<string, string> = {
    width: `${w}px`,
    height: `${h}px`,
  }
  if (!workspace.cropping) return style

  if (freezingPasteboard && drag) {
    style.position = 'absolute'
    style.left = `${drag.pasteboardScreen.left}px`
    style.top = `${drag.pasteboardScreen.top}px`
    style.transform = 'none'
    return style
  }

  void viewportClient.value
  const center = centeredPasteboardScreen()
  style.position = 'absolute'
  style.left = `${center.left}px`
  style.top = `${center.top}px`
  style.transform = 'none'
  return style
})

/** Document card inside the host — sized to the image for nav/fit measure. */
const scalerStyle = computed(() => {
  if (!hasDocument.value) return { width: '0px', height: '0px' }
  if (workspace.cropping) {
    // Crop: host IS the pasteboard; card fills it.
    return { width: '100%', height: '100%', left: '0px', top: '0px' }
  }
  const { scaler, card } = bleedLayout.value
  return {
    width: `${scaler.width}px`,
    height: `${scaler.height}px`,
    left: `${card.left}px`,
    top: `${card.top}px`,
  }
})

/**
 * Fabric frame inside the host.
 * Edit: fills host (bleed included), transform none.
 * Crop: doc-px + scale(zoom) shared with crop chrome.
 */
const frameStyle = computed(() => {
  if (!hasDocument.value) return {}
  const { frame } = bleedLayout.value
  return {
    width: `${frame.width}px`,
    height: `${frame.height}px`,
    left: `${frame.left}px`,
    top: `${frame.top}px`,
    transform: frame.transform,
  }
})

/**
 * Checker at the image origin inside the frame.
 * Edit: screen px (frame already screen-sized). Crop: doc px under scale(zoom).
 */
const checkerStyle = computed(() => {
  const layout = bleedLayout.value
  const z = Math.max(workspace.zoom, 0.0001)
  const screenSpace = layout.frame.transform === 'none'
  const bleed = screenSpace ? layout.bleed * z : layout.bleed
  const width = screenSpace ? layout.scaler.width : workspace.canvasWidth
  const height = screenSpace ? layout.scaler.height : workspace.canvasHeight
  const cell = screenSpace ? 16 : 16 / z
  const half = cell / 2
  return {
    left: `${bleed}px`,
    top: `${bleed}px`,
    width: `${width}px`,
    height: `${height}px`,
    backgroundSize: `${cell}px ${cell}px`,
    backgroundPosition: `0 0, 0 ${half}px, ${half}px ${-half}px, ${-half}px 0`,
  }
})

/**
 * Crop chrome lives in a layer that uses the SAME doc-px box + scale(zoom) as
 * `.canvas-frame`. Hole/dim use raw pasteboard coordinates (not pre-rounded
 * screen edges) so they stay pixel-locked to the Fabric image.
 *
 * `--crop-ui` (= 1/zoom) counter-scales stroke / handle / label sizes so the
 * chrome stays fixed in screen pixels while geometry tracks the bitmap.
 */
const cropChromeStyle = computed(() => {
  if (!workspace.cropping || !hasDocument.value) return null
  const z = Math.max(workspace.zoom, 0.0001)
  return {
    ...frameStyle.value,
    '--crop-ui': String(1 / z),
  }
})

const cropHoleStyle = computed(() => {
  const frame = workspace.cropFrame
  if (!workspace.cropping || !frame) return null
  const style: Record<string, string> = {
    left: `${frame.left}px`,
    top: `${frame.top}px`,
    width: `${Math.max(1, frame.width)}px`,
    height: `${Math.max(1, frame.height)}px`,
  }
  if (workspace.cropShape === 'ellipse') {
    style.borderRadius = '50%'
  } else if (workspace.cropShape === 'roundRect') {
    const r = Math.min(workspace.cropCornerRadius, frame.width / 2, frame.height / 2)
    style.borderRadius = `${Math.max(0, r)}px`
  }
  return style
})

/** Solid 4-bar dim in document px (no 9999px shadow). */
const cropDimBars = computed(() => {
  const frame = workspace.cropFrame
  if (!workspace.cropping || !frame) return null
  const bw = Math.max(1, workspace.canvasWidth)
  const bh = Math.max(1, workspace.canvasHeight)
  const l = frame.left
  const t = frame.top
  const r = frame.left + frame.width
  const b = frame.top + frame.height
  return {
    top: { left: '0px', top: '0px', width: `${bw}px`, height: `${Math.max(0, t)}px` },
    bottom: {
      left: '0px',
      top: `${Math.min(bh, Math.max(0, b))}px`,
      width: `${bw}px`,
      height: `${Math.max(0, bh - b)}px`,
    },
    left: {
      left: '0px',
      top: `${Math.max(0, t)}px`,
      width: `${Math.max(0, l)}px`,
      height: `${Math.max(0, b - t)}px`,
    },
    right: {
      left: `${Math.min(bw, Math.max(0, r))}px`,
      top: `${Math.max(0, t)}px`,
      width: `${Math.max(0, bw - r)}px`,
      height: `${Math.max(0, b - t)}px`,
    },
  }
})

const cropSizeLabel = computed(() => {
  const meta = workspace.meta
  if (!meta) return ''
  return `宽: ${Math.round(meta.width)}px 高: ${Math.round(meta.height)}px`
})

const handles: HandleDir[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

function centerContentInViewport() {
  const vp = viewportRef.value
  const scaler = scalerRef.value
  if (!vp) return
  // Crop scaler is absolutely centered; scrolling would shift it off-center.
  if (workspace.cropping) {
    vp.scrollLeft = 0
    vp.scrollTop = 0
    syncNavigator()
    return
  }
  if (!scaler) {
    syncNavigator()
    return
  }
  // Always center the document card. Pinning scroll to 0 when the bled host
  // overflows left the image stuck in the top-left (safe-center → start).
  const vr = vp.getBoundingClientRect()
  const sc = scaler.getBoundingClientRect()
  const delta = scrollDeltaToCenterCard({
    cardLeft: sc.left,
    cardTop: sc.top,
    cardWidth: sc.width,
    cardHeight: sc.height,
    viewportLeft: vr.left,
    viewportTop: vr.top,
    viewportWidth: vr.width,
    viewportHeight: vr.height,
  })
  vp.scrollLeft += delta.dx
  vp.scrollTop += delta.dy
  syncNavigator()
}

function zoomAroundViewportCenter(oldZoom: number, nextZoom: number) {
  const vp = viewportRef.value
  const scaler = scalerRef.value
  if (!vp || !scaler || oldZoom <= 0 || nextZoom <= 0) return

  const vpRect = vp.getBoundingClientRect()
  const scalerRect = scaler.getBoundingClientRect()
  const centerX = vpRect.left + vpRect.width / 2
  const centerY = vpRect.top + vpRect.height / 2
  const docX = (centerX - scalerRect.left) / oldZoom
  const docY = (centerY - scalerRect.top) / oldZoom

  nextTick(() => {
    const nextScalerRect = scaler.getBoundingClientRect()
    const nextVpRect = vp.getBoundingClientRect()
    const nowX = nextScalerRect.left + docX * nextZoom
    const nowY = nextScalerRect.top + docY * nextZoom
    const desiredX = nextVpRect.left + nextVpRect.width / 2
    const desiredY = nextVpRect.top + nextVpRect.height / 2
    vp.scrollLeft += nowX - desiredX
    vp.scrollTop += nowY - desiredY
    syncNavigator()
  })
}

function syncNavigator() {
  const vp = viewportRef.value
  const scaler = scalerRef.value
  if (!vp || !scaler || !hasDocument.value) {
    showNavigator.value = false
    documentCardFits.value = true
    editHostFits.value = true
    return
  }

  // Scaler === document card. Do not use scrollWidth — bleed overhang inflates it
  // and falsely shows the navigator at 100% when the card still fits.
  const vpR = vp.getBoundingClientRect()
  const scR = scaler.getBoundingClientRect()
  if (scR.width <= 0 || scR.height <= 0) {
    showNavigator.value = false
    documentCardFits.value = true
    editHostFits.value = true
    return
  }

  const overflows = documentCardOverflowsViewport({
    cardWidth: scR.width,
    cardHeight: scR.height,
    viewportWidth: vp.clientWidth,
    viewportHeight: vp.clientHeight,
  })
  const host = bleedLayout.value.host
  const hostOverflows = editHostOverflowsViewport({
    hostWidth: host.width,
    hostHeight: host.height,
    viewportWidth: vp.clientWidth,
    viewportHeight: vp.clientHeight,
  })
  documentCardFits.value = !overflows && !workspace.cropping
  editHostFits.value = !hostOverflows && !workspace.cropping
  showNavigator.value = overflows && !workspace.cropping
  if (!showNavigator.value) return

  const interLeft = Math.max(vpR.left, scR.left)
  const interTop = Math.max(vpR.top, scR.top)
  const interRight = Math.min(vpR.right, scR.right)
  const interBottom = Math.min(vpR.bottom, scR.bottom)

  const viewW = Math.max(0, interRight - interLeft)
  const viewH = Math.max(0, interBottom - interTop)
  navView.value = {
    x: Math.min(1, Math.max(0, (interLeft - scR.left) / scR.width)),
    y: Math.min(1, Math.max(0, (interTop - scR.top) / scR.height)),
    w: Math.min(1, Math.max(0.02, viewW / scR.width)),
    h: Math.min(1, Math.max(0.02, viewH / scR.height)),
  }
}

function refreshNavThumb() {
  if (!hasDocument.value) {
    navThumb.value = ''
    return
  }
  // Crop pasteboard is often multi‑megapixel (straighten prealloc). Snapshotting it
  // on every canvasWidth change is a main-thread freeze — navigator is hidden anyway.
  if (workspace.cropping) return
  try {
    const canvas = api?.canvas.value
    if (canvas) {
      const crop = exportCropFromCanvasSize(
        canvas.getWidth(),
        canvas.getHeight(),
        workspace.canvasWidth,
        workspace.canvasHeight,
      )
      navThumb.value = canvas.toDataURL({
        format: 'jpeg',
        quality: 0.72,
        multiplier: Math.min(1, 240 / Math.max(crop.width, 1)),
        left: crop.left,
        top: crop.top,
        width: crop.width,
        height: crop.height,
      })
      return
    }
  } catch {
    // fall through
  }
  navThumb.value = workspace.objectUrl || ''
}

/** Coalesce rapid contentRevision bumps (history restore + markDirty). */
let navThumbRefreshTimer = 0
function scheduleNavThumbRefresh() {
  if (workspace.cropping) return
  window.clearTimeout(navThumbRefreshTimer)
  navThumbRefreshTimer = window.setTimeout(() => {
    navThumbRefreshTimer = 0
    refreshNavThumb()
  }, 48)
}

function onNavUpdateView(next: { x: number; y: number }) {
  const vp = viewportRef.value
  const scaler = scalerRef.value
  if (!vp || !scaler) return
  const vpR = vp.getBoundingClientRect()
  const scR = scaler.getBoundingClientRect()
  const nextScroll = navigatorScrollTarget({
    viewX: next.x,
    viewY: next.y,
    docLeft: scR.left,
    docTop: scR.top,
    docWidth: scR.width,
    docHeight: scR.height,
    viewportLeft: vpR.left,
    viewportTop: vpR.top,
    scrollLeft: vp.scrollLeft,
    scrollTop: vp.scrollTop,
  })
  vp.scrollLeft = nextScroll.scrollLeft
  vp.scrollTop = nextScroll.scrollTop
  syncNavigator()
}

watch(
  () => workspace.zoom,
  (next, prev) => {
    if (!hasDocument.value) return
    if (workspace.cropping || workspace.zoomAnchor === 'fit' || prev == null) {
      nextTick(() => centerContentInViewport())
      return
    }
    if (prev > 0 && Math.abs(next - prev) > 1e-6) {
      zoomAroundViewportCenter(prev, next)
    }
  },
)

watch(
  () => workspace.fitLayoutNonce,
  () => {
    if (!hasDocument.value) return
    nextTick(() => centerContentInViewport())
  },
)

watch(
  () => [
    workspace.objectUrl,
    workspace.canvasWidth,
    workspace.canvasHeight,
    workspace.contentRevision,
  ],
  () => {
    if (workspace.cropping) return
    nextTick(() => {
      // contentRevision keeps the thumb in sync after every edit; dirty alone
      // sticks at true and would never re-fire.
      scheduleNavThumbRefresh()
      syncNavigator()
    })
  },
)

watch(
  () => workspace.shapeBleed,
  () => {
    if (workspace.cropping || !hasDocument.value) return
    // Scroll compensation for bleed growth lives in refreshShapeBleed (keeps
    // left/right drag follow symmetric). Here only remeasure navigator fit.
    nextTick(() => syncNavigator())
  },
)

/** Middle-button crop pan start in screen px (cursor-anchored offset). */
const imagePanStart = ref<{ x: number; y: number } | null>(null)
/** Last pointer sample during middle-button image pan (for Ctrl/Cmd toggle). */
let imagePanPointer = { x: 0, y: 0 }
let stopImagePanSnapWatch: (() => void) | null = null

function stopPan() {
  const wasImageDrag = imageDragging.value
  if (!panning.value && !imageDragging.value) return
  panning.value = false
  imageDragging.value = false
  imagePanStart.value = null
  stopImagePanSnapWatch?.()
  stopImagePanSnapWatch = null
  window.removeEventListener('pointermove', onPanMove)
  window.removeEventListener('pointerup', stopPan)
  window.removeEventListener('pointercancel', stopPan)
  if (wasImageDrag) {
    api?.endCropImagePan()
    api?.snapCropImageToFrame()
  }
  syncNavigator()
}

function panImageAt(clientX: number, clientY: number, enableSnap: boolean) {
  const zoom = Math.max(workspace.zoom, 0.0001)
  const start = imagePanStart.value
  if (!start) return
  api?.panMainImageToOffset((clientX - start.x) / zoom, (clientY - start.y) / zoom, {
    snap: enableSnap,
  })
}

function onPanMove(e: PointerEvent) {
  if (!panning.value && !imageDragging.value) return
  const dx = e.clientX - panLast.value.x
  const dy = e.clientY - panLast.value.y
  panLast.value = { x: e.clientX, y: e.clientY }

  if (imageDragging.value) {
    imagePanPointer = { x: e.clientX, y: e.clientY }
    panImageAt(e.clientX, e.clientY, snapEnabled(e))
    return
  }

  // Host fits: keep centered — panning would only fight residual scroll chrome.
  // When bleed grows past the viewport (card may still fit), allow pan to reveal.
  if (editHostFits.value) return

  const vp = viewportRef.value
  if (!vp) return
  vp.scrollLeft -= dx
  vp.scrollTop -= dy
  syncNavigator()
}

function onViewportPointerDown(e: PointerEvent) {
  if (e.button !== 1 || !hasDocument.value) return
  e.preventDefault()
  e.stopPropagation()
  if (!viewportRef.value) return
  panLast.value = { x: e.clientX, y: e.clientY }
  if (api?.isCropping()) {
    imageDragging.value = true
    imagePanStart.value = { x: e.clientX, y: e.clientY }
    imagePanPointer = { x: e.clientX, y: e.clientY }
    api.beginCropImagePan()
    stopImagePanSnapWatch?.()
    // Ctrl/Cmd down: release magnet now. Up: only re-arm snap (no yank).
    stopImagePanSnapWatch = watchSnapModifier((enabled) => {
      if (!imageDragging.value || enabled) return
      panImageAt(imagePanPointer.x, imagePanPointer.y, false)
    }, snapEnabled(e))
  } else panning.value = true
  window.addEventListener('pointermove', onPanMove)
  window.addEventListener('pointerup', stopPan)
  window.addEventListener('pointercancel', stopPan)
}

function onViewportAuxClick(e: MouseEvent) {
  if (e.button === 1) {
    e.preventDefault()
    e.stopPropagation()
  }
}

function onViewportWheel(e: WheelEvent) {
  if (!hasDocument.value) return
  // Crop: wheel zooms the image; selection stays fixed. Otherwise wheel zooms the view.
  e.preventDefault()
  e.stopPropagation()
  const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08
  if (api?.isCropping()) {
    api.scaleMainImageBy(factor, { snap: snapEnabled(e) })
    return
  }
  api?.setZoom(workspace.zoom * factor)
}

let centeringScroll = false
function onViewportScroll() {
  // Snap only when the whole host fits. Initial/fit centering always targets
  // the document card (see centerContentInViewport); do not pin scroll to 0.
  if (centeringScroll) return
  // Annotation transform pins scroll in useFabricCanvas — do not fight it.
  if (viewportRef.value?.dataset.ttAnnotationDrag === '1') {
    syncNavigator()
    return
  }
  if (editHostFits.value && !workspace.cropping) {
    const vp = viewportRef.value
    const scaler = scalerRef.value
    if (vp && scaler) {
      const vr = vp.getBoundingClientRect()
      const sc = scaler.getBoundingClientRect()
      const delta = scrollDeltaToCenterCard({
        cardLeft: sc.left,
        cardTop: sc.top,
        cardWidth: sc.width,
        cardHeight: sc.height,
        viewportLeft: vr.left,
        viewportTop: vr.top,
        viewportWidth: vr.width,
        viewportHeight: vr.height,
      })
      if (Math.abs(delta.dx) > 0.5 || Math.abs(delta.dy) > 0.5) {
        centeringScroll = true
        vp.scrollLeft += delta.dx
        vp.scrollTop += delta.dy
        centeringScroll = false
      }
    }
    syncNavigator()
    return
  }
  syncNavigator()
}

function syncViewportClient() {
  const vp = viewportRef.value
  if (!vp) return
  const w = vp.clientWidth
  const h = vp.clientHeight
  if (viewportClient.value.width === w && viewportClient.value.height === h) return
  viewportClient.value = { width: w, height: h }
}

/** Match idle/freeze scaler origin from the same rounded center (no calc drift). */
function centeredPasteboardScreen(): { left: number; top: number } {
  const board = screenEdges(0, 0, workspace.canvasWidth, workspace.canvasHeight, workspace.zoom)
  const vw = viewportClient.value.width || viewportRef.value?.clientWidth || 0
  const vh = viewportClient.value.height || viewportRef.value?.clientHeight || 0
  return {
    left: Math.round((vw - board.width) / 2),
    top: Math.round((vh - board.height) / 2),
  }
}

/**
 * Freeze at the scaler's live screen box so a same-turn board grow / stale
 * absolute center cannot jump the hole on first pointer move.
 */
function capturePasteboardScreen(): { left: number; top: number } {
  syncViewportClient()
  const scaler = scalerRef.value
  const vp = viewportRef.value
  if (!scaler || !vp) return centeredPasteboardScreen()
  const sr = scaler.getBoundingClientRect()
  const vr = vp.getBoundingClientRect()
  return {
    left: sr.left - vr.left - vp.clientLeft,
    top: sr.top - vr.top - vp.clientTop,
  }
}

/** Ignore click jitter / accidental moves (were soft-snapping the image). */
const CROP_DRAG_THRESHOLD_PX = 8
/** After threshold, require real travel before pasteboard rebuild + fitView (A.6.3). */
const CROP_PAN_COMMIT_PX = 3

/** Last pointer sample during crop hole/handle drag (for Ctrl/Cmd toggle). */
let cropDragPointer = { x: 0, y: 0 }
let stopCropSnapWatch: (() => void) | null = null

function stopCropDrag() {
  const drag = cropDrag.value
  const wasHandle = Boolean(drag && drag.mode !== 'move')
  const wasMove = drag?.mode === 'move'
  const handleMoved = Boolean(wasHandle && drag?.moved)
  const panMoved = Boolean(wasMove && drag?.moved)
  const panTravelSq = wasMove && drag ? drag.travelSq : 0
  const anchor = wasHandle && drag ? drag.mode : undefined
  cropDrag.value = null
  stopCropSnapWatch?.()
  stopCropSnapWatch = null
  window.removeEventListener('pointermove', onCropDragMove)
  window.removeEventListener('pointerup', stopCropDrag)
  window.removeEventListener('pointercancel', stopCropDrag)
  if (wasHandle) {
    // Click with no drag: nothing to tear down (snap begins on first move only).
    if (handleMoved) api?.commitCropFrameBox(anchor)
  } else if (wasMove) {
    // Pan session only starts after threshold; end only if it began.
    if (panMoved) {
      api?.endCropImagePan()
      // Threshold-only "pans" must not fitView/relayout — that nudges hole+image.
      if (panTravelSq >= CROP_PAN_COMMIT_PX * CROP_PAN_COMMIT_PX) {
        api?.snapCropImageToFrame()
      }
    }
  }
}

function onCropDragMove(e: PointerEvent) {
  cropDragPointer = { x: e.clientX, y: e.clientY }
  applyCropDragMoveAt(e.clientX, e.clientY, snapEnabled(e), false)
}

function applyCropDragMoveAt(
  clientX: number,
  clientY: number,
  enableSnap: boolean,
  snapReacquire: boolean,
) {
  const drag = cropDrag.value
  const origin = drag?.origin
  if (!drag || !origin) return

  const z = Math.max(workspace.zoom, 0.0001)
  const slopX = clientX - drag.startX
  const slopY = clientY - drag.startY

  // Ctrl/Cmd free-drag: no click-slop dead zone — edge must track the pointer now.
  // With snap on, keep a small threshold so a bare click does not soft-snap-yank.
  const engagePx = enableSnap ? CROP_DRAG_THRESHOLD_PX : 0
  const engageSq = engagePx * engagePx

  if (drag.mode === 'move') {
    // First real move past threshold: begin pan + freeze pasteboard.
    if (!drag.moved) {
      if (slopX * slopX + slopY * slopY < engageSq) {
        return
      }
      api?.beginCropImagePan()
      drag.pasteboardScreen = capturePasteboardScreen()
      const board = screenEdges(
        0,
        0,
        workspace.canvasWidth,
        workspace.canvasHeight,
        workspace.zoom,
      )
      drag.pasteboardScreenSize = {
        width: Math.max(1, board.width),
        height: Math.max(1, board.height),
      }
      // Snap path: rebaseline so threshold travel does not jump.
      // Ctrl path: keep pointerdown as start so the first pixels are not eaten.
      if (enableSnap) {
        drag.startX = clientX
        drag.startY = clientY
      }
      drag.moved = true
      drag.travelSq = 0
    }
    // Cursor-anchored total travel → live snap with release hysteresis.
    const tdx = clientX - drag.startX
    const tdy = clientY - drag.startY
    drag.travelSq = Math.max(drag.travelSq, tdx * tdx + tdy * tdy)
    const dx = tdx / z
    const dy = tdy / z
    const pan = api?.panMainImageToOffset(dx, dy, { snap: enableSnap })
    const boardShift = pan?.pasteboardShift
    if (boardShift && (boardShift.dx || boardShift.dy)) {
      drag.pasteboardScreen.left -= Math.round(boardShift.dx * z)
      drag.pasteboardScreen.top -= Math.round(boardShift.dy * z)
    }
    return
  }

  // Ignore click jitter before committing to a handle resize (snap path only).
  if (!drag.moved) {
    if (slopX * slopX + slopY * slopY < engageSq) {
      return
    }
  }

  const dir = drag.mode

  // First real move: unclip full image, start snap, freeze pasteboard.
  // Use computed center (not getBoundingClientRect) so a same-turn board grow
  // doesn't freeze the pre-Vue-layout origin.
  if (!drag.moved) {
    const fit = api?.beginCropHandleSnap(dir)
    if (fit && (fit.dx || fit.dy)) {
      drag.origin.left += fit.dx
      drag.origin.top += fit.dy
    }
    // Prealloc may grow the board before Vue paints — derive center from new size
    // (live getBoundingClientRect would still reflect the pre-grow scaler).
    drag.pasteboardScreen = centeredPasteboardScreen()
    // Capture size AFTER prealloc so freeze matches the reserved board.
    const board = screenEdges(
      0,
      0,
      workspace.canvasWidth,
      workspace.canvasHeight,
      workspace.zoom,
    )
    drag.pasteboardScreenSize = {
      width: Math.max(1, board.width),
      height: Math.max(1, board.height),
    }
    // Snap path: eat click-slop. Ctrl path: keep pointerdown start for instant follow.
    if (enableSnap) {
      drag.startX = clientX
      drag.startY = clientY
    }
    drag.moved = true
  }

  const dx = (clientX - drag.startX) / z
  const dy = (clientY - drag.startY) / z
  let width = origin.width
  let height = origin.height

  if (dir.includes('e')) width = origin.width + dx
  if (dir.includes('w')) width = origin.width - dx
  if (dir.includes('s')) height = origin.height + dy
  if (dir.includes('n')) height = origin.height - dy
  if (dir === 'e' || dir === 'w') height = origin.height
  if (dir === 'n' || dir === 's') width = origin.width

  const snap = api?.setCropFrameBox(
    { left: 0, top: 0, width, height },
    {
      fromHandle: true,
      relayout: false,
      anchor: dir,
      origin,
      snap: enableSnap,
      snapReacquire,
    },
  )

  const boardShift = snap?.pasteboardShift
  if (boardShift && (boardShift.dx || boardShift.dy)) {
    drag.pasteboardScreen.left -= Math.round(boardShift.dx * z)
    drag.pasteboardScreen.top -= Math.round(boardShift.dy * z)
    drag.origin.left += boardShift.dx
    drag.origin.top += boardShift.dy
  }

  // Rebaseline once when snap first acquires so the magnet pull doesn't rubber-band.
  const frame = workspace.cropFrame
  const pinOrigin = drag.origin
  if (snap?.held) {
    if (snap.acquired && frame && !drag.snapLatched) {
      const next = {
        left: frame.left,
        top: frame.top,
        width: frame.width,
        height: frame.height,
      }
      if (dir.includes('s')) {
        next.top = pinOrigin.top
        next.height = frame.top + frame.height - pinOrigin.top
      } else if (dir.includes('n')) {
        const pinBottom = pinOrigin.top + pinOrigin.height
        next.height = pinBottom - frame.top
        next.top = frame.top
      }
      if (dir.includes('e')) {
        next.left = pinOrigin.left
        next.width = frame.left + frame.width - pinOrigin.left
      } else if (dir.includes('w')) {
        const pinRight = pinOrigin.left + pinOrigin.width
        next.width = pinRight - frame.left
        next.left = frame.left
      }
      drag.origin = next
      drag.startX = clientX
      drag.startY = clientY
      drag.snapLatched = true
    }
  } else {
    drag.snapLatched = false
  }
}

function onCropPointerDown(e: PointerEvent, mode: 'move' | HandleDir) {
  if (e.button !== 0 || !workspace.cropFrame) return
  e.preventDefault()
  e.stopPropagation()
  const frame = workspace.cropFrame
  const board = screenEdges(0, 0, workspace.canvasWidth, workspace.canvasHeight, workspace.zoom)
  cropDrag.value = {
    mode,
    startX: e.clientX,
    startY: e.clientY,
    origin: { ...frame },
    pasteboardScreen: { left: 0, top: 0 },
    pasteboardScreenSize: { width: Math.max(1, board.width), height: Math.max(1, board.height) },
    moved: false,
    snapLatched: false,
    travelSq: 0,
  }
  cropDragPointer = { x: e.clientX, y: e.clientY }
  stopCropSnapWatch?.()
  // Like tone sliders: Ctrl/Cmd down reapplies the raw pointer pose (edge jumps
  // to the hand). Do NOT absorb/rebaseline — that zeroed the suppressed delta
  // and made the handle feel stuck. Ctrl/Cmd up only re-arms snap (no yank).
  stopCropSnapWatch = watchSnapModifier((enabled) => {
    const drag = cropDrag.value
    if (!drag?.moved || enabled) return
    drag.snapLatched = false
    applyCropDragMoveAt(cropDragPointer.x, cropDragPointer.y, false, false)
  }, snapEnabled(e))
  // Pan/handle sessions start only after movement threshold (click stays inert).
  window.addEventListener('pointermove', onCropDragMove)
  window.addEventListener('pointerup', stopCropDrag)
  window.addEventListener('pointercancel', stopCropDrag)
}

let viewportResizeObserver: ResizeObserver | null = null

onMounted(() => {
  if (canvasEl.value && api) {
    api.mount(canvasEl.value)
    api.setInteractive(workspace.mode === 'edit')
  }
  viewportRef.value?.addEventListener('scroll', onViewportScroll, { passive: true })
  viewportRef.value?.addEventListener('wheel', onViewportWheel, { passive: false })
  window.addEventListener('resize', syncNavigator)
  syncViewportClient()
  if (viewportRef.value && typeof ResizeObserver !== 'undefined') {
    viewportResizeObserver = new ResizeObserver(() => syncViewportClient())
    viewportResizeObserver.observe(viewportRef.value)
  }
  nextTick(() => {
    syncViewportClient()
    refreshNavThumb()
    syncNavigator()
  })
})

onBeforeUnmount(() => {
  stopPan()
  stopCropDrag()
  if (navThumbRefreshTimer) {
    window.clearTimeout(navThumbRefreshTimer)
    navThumbRefreshTimer = 0
  }
  viewportResizeObserver?.disconnect()
  viewportResizeObserver = null
  viewportRef.value?.removeEventListener('scroll', onViewportScroll)
  viewportRef.value?.removeEventListener('wheel', onViewportWheel)
  window.removeEventListener('resize', syncNavigator)
})

watch(
  () => workspace.mode,
  (mode) => {
    api?.setInteractive(mode === 'edit')
    nextTick(() => {
      refreshNavThumb()
      syncNavigator()
    })
  },
)

watch(
  () => workspace.cropping,
  (cropping, wasCropping) => {
    nextTick(() => {
      syncViewportClient()
      // Rebuild nav thumb once after leaving crop (skipped mid-crop for perf).
      if (wasCropping && !cropping) refreshNavThumb()
    })
  },
)
</script>

<template>
  <div class="stage-root">
    <div
      ref="viewportRef"
      class="viewport"
      :class="{
        panning: panning || imageDragging,
        cropping: workspace.cropping,
        fit: editHostFits && !workspace.cropping,
      }"
      @pointerdown.capture="onViewportPointerDown"
      @auxclick.capture="onViewportAuxClick"
      @contextmenu.prevent
    >
      <div
        class="canvas-host"
        :class="{
          ready: hasDocument,
          cropping: workspace.cropping,
          'pixel-scale':
            (workspace.cropping && workspace.cropScaleMode === 'nearest') ||
            (!workspace.cropping && workspace.viewScaleMode === 'nearest'),
        }"
        :style="hostStyle"
      >
        <!--
          Host = grid item including bleed (avoids start-edge clip in a centered
          scrollport). Scaler = document card for chrome + nav/fit measure.
        -->
        <div
          ref="scalerRef"
          class="canvas-scaler"
          :class="{ cropping: workspace.cropping }"
          :style="scalerStyle"
        >
          <div v-if="!workspace.cropping" class="canvas-plate" aria-hidden="true" />
        </div>
        <div class="canvas-frame" :style="frameStyle">
          <div
            v-if="!workspace.cropping"
            class="canvas-checker"
            aria-hidden="true"
            :style="checkerStyle"
          />
          <canvas ref="canvasEl" />
        </div>

        <!--
          Same doc-px box + scale(zoom) as .canvas-frame so hole locks to the bitmap.
          (Screen-rounded hole coords vs CSS-transformed canvas was the misalignment.)
        -->
        <div v-if="cropChromeStyle" class="crop-chrome" :style="cropChromeStyle">
          <div v-if="cropDimBars" class="crop-dim" aria-hidden="true">
            <div class="crop-dim-bar" :style="cropDimBars.top" />
            <div class="crop-dim-bar" :style="cropDimBars.bottom" />
            <div class="crop-dim-bar" :style="cropDimBars.left" />
            <div class="crop-dim-bar" :style="cropDimBars.right" />
          </div>
          <div
            v-if="cropHoleStyle"
            class="crop-hole"
            :class="{
              dragging: Boolean(
                cropDrag && (cropDrag.mode === 'move' || cropDrag.moved),
              ),
              // Class names kept as snap-* for e2e; semantics = edge **alignment**.
              'snap-l': workspace.cropSnapEdges.left,
              'snap-r': workspace.cropSnapEdges.right,
              'snap-t': workspace.cropSnapEdges.top,
              'snap-b': workspace.cropSnapEdges.bottom,
            }"
            :style="cropHoleStyle"
            @pointerdown="onCropPointerDown($event, 'move')"
          >
            <span
              v-if="workspace.cropSnapEdges.left"
              class="crop-snap-edge is-l"
              aria-hidden="true"
            />
            <span
              v-if="workspace.cropSnapEdges.right"
              class="crop-snap-edge is-r"
              aria-hidden="true"
            />
            <span
              v-if="workspace.cropSnapEdges.top"
              class="crop-snap-edge is-t"
              aria-hidden="true"
            />
            <span
              v-if="workspace.cropSnapEdges.bottom"
              class="crop-snap-edge is-b"
              aria-hidden="true"
            />
            <div class="crop-label">{{ cropSizeLabel }}</div>
            <button
              v-for="dir in handles"
              :key="dir"
              type="button"
              class="crop-handle"
              :class="`is-${dir}`"
              tabindex="-1"
              aria-hidden="true"
              @pointerdown.stop="onCropPointerDown($event, dir)"
            />
          </div>
        </div>
      </div>
    </div>

    <NavigatorMinimap
      v-if="showNavigator && navThumb"
      :image-src="navThumb"
      :view="navView"
      :doc-aspect="docAspect"
      @update:view="onNavUpdateView"
    />
  </div>
</template>

<style scoped>
.stage-root {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.viewport {
  position: absolute;
  inset: 0;
  /* Keep programmatic / middle-button pan; hide native scrollbar chrome. */
  overflow: auto;
  scrollbar-width: none;
  display: grid;
  /* safe: if host overflows, prefer start so top/left bleed stays reachable. */
  place-items: center;
  place-items: safe center;
  padding: 36px;
  background:
    radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--tt-brand) 8%, transparent), transparent 55%),
    var(--tt-workspace-bg);
  overscroll-behavior: contain;
  pointer-events: auto;
}

.viewport::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

/*
 * Do NOT set overflow:hidden while .fit — that clips selection controls in the
 * edit bleed that overhang the document card into the viewport margin.
 * Scroll is snapped back to center in onViewportScroll when the host fits.
 * (Card-only fit is wrong once dynamic bleed exceeds the viewport.)
 */
.viewport.panning {
  cursor: grabbing;
  user-select: none;
}

.viewport.cropping {
  overflow: hidden;
  /* Scaler is absolutely centered while cropping; grid placement would fight pasteboard overflow. */
  place-items: stretch;
}

.viewport.panning :deep(.canvas-container),
.viewport.panning :deep(canvas) {
  pointer-events: none !important;
}

/*
 * Grid item = document + 2×bleed. Bleed is inside this box so a centered
 * overflow:auto viewport cannot clip top/left selection controls.
 */
.canvas-host {
  position: relative;
  flex-shrink: 0;
  visibility: hidden;
  pointer-events: none;
  overflow: visible;
  background: transparent;
}

.canvas-host.ready {
  visibility: visible;
  pointer-events: auto;
}

/* Document card (chrome + nav/fit measure). Positioned inside the host. */
.canvas-scaler {
  position: absolute;
  z-index: 0;
  overflow: visible;
  border-radius: 0;
  background: transparent;
  pointer-events: none;
}

/* Document card chrome (does not wrap the bled Fabric frame). */
.canvas-plate {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  border-radius: var(--td-radius-default);
  outline: 1px solid color-mix(in srgb, var(--tt-text) 28%, transparent);
  box-shadow:
    0 0 0 10px color-mix(in srgb, var(--tt-chrome-bg) 88%, #000 12%),
    0 18px 48px color-mix(in srgb, #000 38%, transparent);
  background: #fff;
}

/*
 * Crop: host === pasteboard. Hole is inset; image overflow stays visible.
 */
.canvas-host.cropping {
  outline: none;
  box-shadow: none;
  border-radius: 0;
  background: transparent;
  overflow: visible;
}

.canvas-host.cropping .canvas-frame {
  /* Hole + handles own all crop pointers; Fabric must not receive overflow drags. */
  pointer-events: none;
  border-radius: 0;
  background: transparent;
  overflow: visible;
}

[theme-mode='dark'] .canvas-host.cropping {
  outline: none;
  box-shadow: none;
  background: transparent;
}

.canvas-frame {
  position: absolute;
  transform-origin: top left;
  z-index: 1;
  /*
   * Edit: fills host (includes bleed), transform:none — no CSS overflow clip.
   * Must not use negative left/top on the grid item (start-edge clip).
   */
  overflow: visible;
  background: transparent;
  border-radius: 0;
  pointer-events: auto;
}

.canvas-checker {
  position: absolute;
  z-index: 0;
  pointer-events: none;
  background-color: #f3f3f3;
  background-image:
    linear-gradient(45deg, #cacaca 25%, transparent 25%),
    linear-gradient(-45deg, #cacaca 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #cacaca 75%),
    linear-gradient(-45deg, transparent 75%, #cacaca 75%);
}

[theme-mode='dark'] .canvas-plate {
  outline-color: color-mix(in srgb, #fff 22%, transparent);
  box-shadow:
    0 0 0 10px color-mix(in srgb, var(--tt-chrome-bg) 92%, #000 8%),
    0 22px 56px color-mix(in srgb, #000 65%, transparent);
  background: #1a1a1a;
}

[theme-mode='dark'] .canvas-checker {
  background-color: #2b2b2b;
  background-image:
    linear-gradient(45deg, #3b3b3b 25%, transparent 25%),
    linear-gradient(-45deg, #3b3b3b 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #3b3b3b 75%),
    linear-gradient(-45deg, transparent 75%, #3b3b3b 75%);
}

.canvas-frame :deep(canvas) {
  position: relative;
  z-index: 1;
  display: block;
}

/* Crop nearest mode: keep CSS scale(zoom) crisp so preview matches pixel apply. */
.canvas-host.pixel-scale .canvas-frame :deep(canvas) {
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.canvas-frame :deep(.canvas-container) {
  position: absolute !important;
  top: 0 !important;
  left: 0 !important;
  z-index: 1;
}

.crop-chrome {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
  z-index: 2;
  pointer-events: none;
  overflow: visible;
}

.crop-dim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.crop-dim-bar {
  position: absolute;
  background: rgba(18, 18, 18, 0.55);
}

.crop-hole {
  position: absolute;
  z-index: 3;
  box-sizing: border-box;
  overflow: visible;
  cursor: grab;
  border: 0;
  pointer-events: auto;
  /* Rings only — dimming is `.crop-dim` bars (no 9999px shadow).
   * Sizes × --crop-ui so they stay ~1.5/2.5 screen px under scale(zoom). */
  box-shadow:
    0 0 0 calc(1.5px * var(--crop-ui, 1)) rgba(255, 255, 255, 0.95),
    0 0 0 calc(2.5px * var(--crop-ui, 1)) rgba(0, 0, 0, 0.35);
  touch-action: none;
}

.crop-hole.dragging {
  cursor: grabbing;
}

/* Yellow edge = flush alignment with the image (A.6.3), not “magnet active”. */
.crop-snap-edge {
  position: absolute;
  pointer-events: none;
  z-index: 4;
  background: #ff8a1f;
  box-shadow: 0 0 0 calc(1px * var(--crop-ui, 1)) rgba(255, 138, 31, 0.35);
}

.crop-snap-edge.is-l,
.crop-snap-edge.is-r {
  top: calc(-2px * var(--crop-ui, 1));
  bottom: calc(-2px * var(--crop-ui, 1));
  width: calc(2px * var(--crop-ui, 1));
}

.crop-snap-edge.is-t,
.crop-snap-edge.is-b {
  left: calc(-2px * var(--crop-ui, 1));
  right: calc(-2px * var(--crop-ui, 1));
  height: calc(2px * var(--crop-ui, 1));
}

.crop-snap-edge.is-l {
  left: calc(-2px * var(--crop-ui, 1));
}
.crop-snap-edge.is-r {
  right: calc(-2px * var(--crop-ui, 1));
}
.crop-snap-edge.is-t {
  top: calc(-2px * var(--crop-ui, 1));
}
.crop-snap-edge.is-b {
  bottom: calc(-2px * var(--crop-ui, 1));
}

.crop-label {
  position: absolute;
  left: 0;
  top: calc(100% + 12px * var(--crop-ui, 1));
  padding: calc(2px * var(--crop-ui, 1)) calc(6px * var(--crop-ui, 1));
  border-radius: calc(var(--td-radius-default) * var(--crop-ui, 1));
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: calc(11px * var(--crop-ui, 1));
  line-height: 1.3;
  pointer-events: none;
  white-space: nowrap;
  z-index: 3;
}

/*
 * Outside L-brackets (美图 / Photos style): fully outside the hole so they
 * don't cover crop pixels. L vertex sits on the corner; arms run outward.
 * All lengths × --crop-ui so brackets stay fixed screen size under zoom.
 */
.crop-handle {
  position: absolute;
  width: calc(14px * var(--crop-ui, 1));
  height: calc(14px * var(--crop-ui, 1));
  padding: 0;
  border: 0;
  background: transparent;
  appearance: none;
  touch-action: none;
  z-index: 5;
}

.crop-handle::before {
  content: '';
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  border: calc(3px * var(--crop-ui, 1)) solid #fff;
  box-shadow: 0 0 0 calc(1px * var(--crop-ui, 1)) rgba(0, 0, 0, 0.35);
}

.crop-handle.is-nw {
  left: calc(-14px * var(--crop-ui, 1));
  top: calc(-14px * var(--crop-ui, 1));
  cursor: nwse-resize;
}
.crop-handle.is-nw::before {
  border-left: 0;
  border-top: 0;
}

.crop-handle.is-ne {
  right: calc(-14px * var(--crop-ui, 1));
  top: calc(-14px * var(--crop-ui, 1));
  cursor: nesw-resize;
}
.crop-handle.is-ne::before {
  border-right: 0;
  border-top: 0;
}

.crop-handle.is-sw {
  left: calc(-14px * var(--crop-ui, 1));
  bottom: calc(-14px * var(--crop-ui, 1));
  cursor: nesw-resize;
}
.crop-handle.is-sw::before {
  border-left: 0;
  border-bottom: 0;
}

.crop-handle.is-se {
  right: calc(-14px * var(--crop-ui, 1));
  bottom: calc(-14px * var(--crop-ui, 1));
  cursor: nwse-resize;
}
.crop-handle.is-se::before {
  border-right: 0;
  border-bottom: 0;
}

.crop-handle.is-n {
  left: 50%;
  top: calc(-10px * var(--crop-ui, 1));
  width: calc(22px * var(--crop-ui, 1));
  height: calc(10px * var(--crop-ui, 1));
  transform: translateX(-50%);
  cursor: ns-resize;
}
.crop-handle.is-n::before {
  left: calc(3px * var(--crop-ui, 1));
  right: calc(3px * var(--crop-ui, 1));
  top: 0;
  bottom: calc(4px * var(--crop-ui, 1));
  border-left: 0;
  border-right: 0;
  border-bottom: 0;
}

.crop-handle.is-s {
  left: 50%;
  bottom: calc(-10px * var(--crop-ui, 1));
  width: calc(22px * var(--crop-ui, 1));
  height: calc(10px * var(--crop-ui, 1));
  transform: translateX(-50%);
  cursor: ns-resize;
}
.crop-handle.is-s::before {
  left: calc(3px * var(--crop-ui, 1));
  right: calc(3px * var(--crop-ui, 1));
  top: calc(4px * var(--crop-ui, 1));
  bottom: 0;
  border-left: 0;
  border-right: 0;
  border-top: 0;
}

.crop-handle.is-w {
  left: calc(-10px * var(--crop-ui, 1));
  top: 50%;
  width: calc(10px * var(--crop-ui, 1));
  height: calc(22px * var(--crop-ui, 1));
  transform: translateY(-50%);
  cursor: ew-resize;
}
.crop-handle.is-w::before {
  top: calc(3px * var(--crop-ui, 1));
  bottom: calc(3px * var(--crop-ui, 1));
  left: 0;
  right: calc(4px * var(--crop-ui, 1));
  border-top: 0;
  border-bottom: 0;
  border-right: 0;
}

.crop-handle.is-e {
  right: calc(-10px * var(--crop-ui, 1));
  top: 50%;
  width: calc(10px * var(--crop-ui, 1));
  height: calc(22px * var(--crop-ui, 1));
  transform: translateY(-50%);
  cursor: ew-resize;
}
.crop-handle.is-e::before {
  top: calc(3px * var(--crop-ui, 1));
  bottom: calc(3px * var(--crop-ui, 1));
  left: calc(4px * var(--crop-ui, 1));
  right: 0;
  border-top: 0;
  border-bottom: 0;
  border-left: 0;
}
</style>
