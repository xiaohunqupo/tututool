<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import { useWorkspaceStore } from '@/stores/workspace'
import NavigatorMinimap from '@/components/editor/NavigatorMinimap.vue'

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
const navThumb = ref('')
const navView = ref({ x: 0, y: 0, w: 1, h: 1 })

const cropDrag = ref<{
  mode: 'move' | HandleDir
  startX: number
  startY: number
  lastX: number
  lastY: number
  origin: { left: number; top: number; width: number; height: number }
  /**
   * Pasteboard origin in viewport-local px at pointer-down.
   * During handle drag the pasteboard stays fixed here; only the hole moves.
   */
  pasteboardScreen: { left: number; top: number }
  /** Hole edges in viewport-local px at pointer-down — keeps the pinned edge rock-steady. */
  pinScreen: { left: number; top: number; right: number; bottom: number }
  /** True after a handle-edge snap acquire; cleared when that snap releases. */
  snapLatched: boolean
} | null>(null)

const hasDocument = computed(() => workspace.canvasWidth > 0 && workspace.canvasHeight > 0)
const handleDragging = computed(
  () => Boolean(cropDrag.value && cropDrag.value.mode !== 'move'),
)
const docAspect = computed(() => {
  if (workspace.cropping && workspace.cropFrame) {
    return workspace.cropFrame.width / Math.max(1, workspace.cropFrame.height)
  }
  return workspace.canvasHeight > 0 ? workspace.canvasWidth / workspace.canvasHeight : 1
})

/** Layout box = crop selection while cropping; full pasteboard otherwise. */
const layoutWidth = computed(() => {
  if (handleDragging.value) return workspace.canvasWidth
  if (workspace.cropping && workspace.cropFrame) return workspace.cropFrame.width
  return workspace.canvasWidth
})
const layoutHeight = computed(() => {
  if (handleDragging.value) return workspace.canvasHeight
  if (workspace.cropping && workspace.cropFrame) return workspace.cropFrame.height
  return workspace.canvasHeight
})

const scalerStyle = computed(() => {
  if (!hasDocument.value) return { width: '0px', height: '0px' }
  const z = workspace.zoom
  const w = Math.round(layoutWidth.value * z)
  const h = Math.round(layoutHeight.value * z)
  const style: Record<string, string> = {
    width: `${w}px`,
    height: `${h}px`,
  }
  if (!workspace.cropping) return style

  // Handle drag: freeze pasteboard on screen — hole moves over a still image (no shimmer).
  const drag = cropDrag.value
  if (drag && drag.mode !== 'move') {
    style.position = 'absolute'
    style.left = `${Math.round(drag.pasteboardScreen.left)}px`
    style.top = `${Math.round(drag.pasteboardScreen.top)}px`
    style.transform = 'none'
    return style
  }

  style.position = 'absolute'
  style.left = '50%'
  style.top = '50%'
  style.transform = 'translate(-50%, -50%)'
  return style
})

const frameStyle = computed(() => {
  if (!hasDocument.value) return {}
  const z = workspace.zoom
  if (workspace.cropping && workspace.cropFrame) {
    // During handle drag pasteboard is 1:1 with the scaler — no live -frame offset.
    if (handleDragging.value) {
      return {
        width: `${workspace.canvasWidth}px`,
        height: `${workspace.canvasHeight}px`,
        left: '0px',
        top: '0px',
        transform: `scale(${z})`,
      }
    }
    const { left, top } = workspace.cropFrame
    return {
      width: `${workspace.canvasWidth}px`,
      height: `${workspace.canvasHeight}px`,
      left: `${Math.round(-left * z)}px`,
      top: `${Math.round(-top * z)}px`,
      transform: `scale(${z})`,
    }
  }
  return {
    width: `${workspace.canvasWidth}px`,
    height: `${workspace.canvasHeight}px`,
    left: '0px',
    top: '0px',
    transform: `scale(${z})`,
  }
})

/**
 * Checker lives under the scaled frame, so counter-scale tile size to keep a
 * fixed ~16px screen density (like PS / Figma transparency cloth).
 */
const checkerStyle = computed(() => {
  const z = Math.max(workspace.zoom, 0.0001)
  const cell = 16 / z
  const half = cell / 2
  return {
    backgroundSize: `${cell}px ${cell}px`,
    backgroundPosition: `0 0, 0 ${half}px, ${half}px ${-half}px, ${-half}px 0`,
  }
})

const cropHoleStyle = computed(() => {
  const frame = workspace.cropFrame
  if (!workspace.cropping || !frame) return null
  const z = workspace.zoom
  const drag = cropDrag.value

  let style: Record<string, string>
  if (drag && drag.mode !== 'move') {
    // Derive hole from the pinned screen edge so round(l*z)+round(w*z) can't
    // jitter the opposite side by 1px while left+width stays constant in doc space.
    const dir = drag.mode
    const pb = drag.pasteboardScreen
    const pin = drag.pinScreen
    const w = Math.max(1, Math.round(frame.width * z))
    const h = Math.max(1, Math.round(frame.height * z))
    let left: number
    let top: number
    if (dir.includes('w')) left = Math.round(pin.right - pb.left) - w
    else if (dir.includes('e')) left = Math.round(pin.left - pb.left)
    else left = Math.round(frame.left * z)
    if (dir.includes('n')) top = Math.round(pin.bottom - pb.top) - h
    else if (dir.includes('s')) top = Math.round(pin.top - pb.top)
    else top = Math.round(frame.top * z)
    style = {
      left: `${left}px`,
      top: `${top}px`,
      width: `${w}px`,
      height: `${h}px`,
    }
  } else {
    style = {
      left: '0px',
      top: '0px',
      width: '100%',
      height: '100%',
    }
  }
  if (workspace.cropShape === 'ellipse') {
    style.borderRadius = '50%'
  } else if (workspace.cropShape === 'roundRect') {
    const r =
      Math.min(workspace.cropCornerRadius, frame.width / 2, frame.height / 2) * z
    style.borderRadius = `${Math.max(0, r)}px`
  }
  return style
})

const cropSizeLabel = computed(() => {
  const meta = workspace.meta
  if (!meta) return ''
  return `宽: ${Math.round(meta.width)}px 高: ${Math.round(meta.height)}px`
})

const handles: HandleDir[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

function centerContentInViewport() {
  const vp = viewportRef.value
  if (!vp) return
  // Crop scaler is absolutely centered; scrolling would shift it off-center.
  if (workspace.cropping) {
    vp.scrollLeft = 0
    vp.scrollTop = 0
    syncNavigator()
    return
  }
  vp.scrollLeft = Math.max(0, (vp.scrollWidth - vp.clientWidth) / 2)
  vp.scrollTop = Math.max(0, (vp.scrollHeight - vp.clientHeight) / 2)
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
    return
  }

  const overflow =
    vp.scrollWidth > vp.clientWidth + 1 || vp.scrollHeight > vp.clientHeight + 1
  showNavigator.value = overflow && !workspace.cropping
  if (!showNavigator.value) return

  const vpR = vp.getBoundingClientRect()
  const scR = scaler.getBoundingClientRect()
  if (scR.width <= 0 || scR.height <= 0) return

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
  try {
    const canvas = api?.canvas.value
    if (canvas) {
      navThumb.value = canvas.toDataURL({
        format: 'jpeg',
        quality: 0.72,
        multiplier: Math.min(1, 240 / Math.max(workspace.canvasWidth, 1)),
      })
      return
    }
  } catch {
    // fall through
  }
  navThumb.value = workspace.objectUrl || ''
}

function onNavUpdateView(next: { x: number; y: number }) {
  const vp = viewportRef.value
  const scaler = scalerRef.value
  if (!vp || !scaler) return
  const vpR = vp.getBoundingClientRect()
  const scR = scaler.getBoundingClientRect()
  const targetLeft = scR.left + next.x * scR.width
  const targetTop = scR.top + next.y * scR.height
  vp.scrollLeft += targetLeft - vpR.left
  vp.scrollTop += targetTop - vpR.top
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
  () => [workspace.objectUrl, workspace.canvasWidth, workspace.canvasHeight, workspace.dirty],
  () => {
    nextTick(() => {
      refreshNavThumb()
      syncNavigator()
    })
  },
)

/** Middle-button crop pan start in screen px (cursor-anchored offset). */
const imagePanStart = ref<{ x: number; y: number } | null>(null)

function stopPan() {
  const wasImageDrag = imageDragging.value
  if (!panning.value && !imageDragging.value) return
  panning.value = false
  imageDragging.value = false
  imagePanStart.value = null
  window.removeEventListener('pointermove', onPanMove)
  window.removeEventListener('pointerup', stopPan)
  window.removeEventListener('pointercancel', stopPan)
  if (wasImageDrag) {
    api?.endCropImagePan()
    api?.snapCropImageToFrame()
  }
  syncNavigator()
}

function onPanMove(e: PointerEvent) {
  if (!panning.value && !imageDragging.value) return
  const dx = e.clientX - panLast.value.x
  const dy = e.clientY - panLast.value.y
  panLast.value = { x: e.clientX, y: e.clientY }

  if (imageDragging.value) {
    const zoom = Math.max(workspace.zoom, 0.0001)
    const start = imagePanStart.value
    if (start) {
      api?.panMainImageToOffset((e.clientX - start.x) / zoom, (e.clientY - start.y) / zoom)
    }
    return
  }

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
    api.beginCropImagePan()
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
  // Crop: wheel zooms the image; selection stays fixed. Otherwise Ctrl/Meta+wheel zooms the view.
  if (api?.isCropping()) {
    e.preventDefault()
    e.stopPropagation()
    const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08
    api.scaleMainImageBy(factor)
    return
  }
  if (!(e.ctrlKey || e.metaKey)) return
  e.preventDefault()
  e.stopPropagation()
  const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08
  api?.setZoom(workspace.zoom * factor)
}

function onViewportScroll() {
  syncNavigator()
}

function stopCropDrag() {
  const drag = cropDrag.value
  const wasHandle = Boolean(drag && drag.mode !== 'move')
  const wasMove = drag?.mode === 'move'
  const anchor = wasHandle && drag ? drag.mode : undefined
  cropDrag.value = null
  window.removeEventListener('pointermove', onCropDragMove)
  window.removeEventListener('pointerup', stopCropDrag)
  window.removeEventListener('pointercancel', stopCropDrag)
  if (wasHandle) api?.commitCropFrameBox(anchor)
  else if (wasMove) {
    api?.endCropImagePan()
    api?.snapCropImageToFrame()
  }
}

function onCropDragMove(e: PointerEvent) {
  const drag = cropDrag.value
  const origin = drag?.origin
  if (!drag || !origin) return

  const z = Math.max(workspace.zoom, 0.0001)

  if (drag.mode === 'move') {
    // Cursor-anchored total travel → live snap with release hysteresis.
    const dx = (e.clientX - drag.startX) / z
    const dy = (e.clientY - drag.startY) / z
    drag.lastX = e.clientX
    drag.lastY = e.clientY
    api?.panMainImageToOffset(dx, dy)
    return
  }

  // Edge-anchored over a frozen pasteboard: only the hole rect changes.
  const dx = (e.clientX - drag.startX) / z
  const dy = (e.clientY - drag.startY) / z
  let width = origin.width
  let height = origin.height
  const dir = drag.mode

  if (dir.includes('e')) width = origin.width + dx
  if (dir.includes('w')) width = origin.width - dx
  if (dir.includes('s')) height = origin.height + dy
  if (dir.includes('n')) height = origin.height - dy
  if (dir === 'e' || dir === 'w') height = origin.height
  if (dir === 'n' || dir === 's') width = origin.width

  const snap = api?.setCropFrameBox(
    { left: 0, top: 0, width, height },
    { fromHandle: true, relayout: false, anchor: dir, origin },
  )

  // Pasteboard grew upward/left: content shifted in doc space — keep screen pins.
  const boardShift = snap?.pasteboardShift
  if (boardShift && (boardShift.dx || boardShift.dy)) {
    const sx = boardShift.dx * z
    const sy = boardShift.dy * z
    drag.pasteboardScreen.left -= sx
    drag.pasteboardScreen.top -= sy
    drag.pinScreen.left -= sx
    drag.pinScreen.top -= sy
    drag.pinScreen.right -= sx
    drag.pinScreen.bottom -= sy
    drag.origin.left += boardShift.dx
    drag.origin.top += boardShift.dy
  }

  // Rebaseline only on acquire (not every held frame). Keep the pinned edge from
  // the pre-move origin so it stays aligned with pinScreen (CSS hole).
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
      drag.startX = e.clientX
      drag.startY = e.clientY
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
  const vp = viewportRef.value
  const scaler = scalerRef.value
  const frame = workspace.cropFrame
  const z = workspace.zoom
  let pasteboardScreen = { left: 0, top: 0 }
  let pinScreen = { left: 0, top: 0, right: 0, bottom: 0 }
  if (vp && scaler && frame) {
    const vpR = vp.getBoundingClientRect()
    const holeR = scaler.getBoundingClientRect()
    pinScreen = {
      left: holeR.left - vpR.left,
      top: holeR.top - vpR.top,
      right: holeR.right - vpR.left,
      bottom: holeR.bottom - vpR.top,
    }
    // Hole aligns with frame; back out pasteboard origin in viewport space.
    pasteboardScreen = {
      left: pinScreen.left - frame.left * z,
      top: pinScreen.top - frame.top * z,
    }
  }
  cropDrag.value = {
    mode,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    origin: { ...frame },
    pasteboardScreen,
    pinScreen,
    snapLatched: false,
  }
  if (mode === 'move') api?.beginCropImagePan()
  else api?.beginCropHandleSnap(mode)
  window.addEventListener('pointermove', onCropDragMove)
  window.addEventListener('pointerup', stopCropDrag)
  window.addEventListener('pointercancel', stopCropDrag)
}

onMounted(() => {
  if (canvasEl.value && api) {
    api.mount(canvasEl.value)
    api.setInteractive(workspace.mode === 'edit')
  }
  viewportRef.value?.addEventListener('scroll', onViewportScroll, { passive: true })
  viewportRef.value?.addEventListener('wheel', onViewportWheel, { passive: false })
  window.addEventListener('resize', syncNavigator)
  nextTick(() => {
    refreshNavThumb()
    syncNavigator()
  })
})

onBeforeUnmount(() => {
  stopPan()
  stopCropDrag()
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
</script>

<template>
  <div class="stage-root">
    <div
      ref="viewportRef"
      class="viewport"
      :class="{ panning: panning || imageDragging, cropping: workspace.cropping }"
      @pointerdown.capture="onViewportPointerDown"
      @auxclick.capture="onViewportAuxClick"
    >
      <div
        ref="scalerRef"
        class="canvas-scaler"
        :class="{
          ready: hasDocument,
          cropping: workspace.cropping,
          'handle-dragging': handleDragging,
        }"
        :style="scalerStyle"
      >
        <div class="canvas-frame" :style="frameStyle">
          <div
            v-if="!workspace.cropping"
            class="canvas-checker"
            aria-hidden="true"
            :style="checkerStyle"
          />
          <canvas ref="canvasEl" />
        </div>

        <div
          v-if="cropHoleStyle"
          class="crop-hole"
          :class="{
            dragging: Boolean(cropDrag),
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
  overflow: auto;
  display: grid;
  place-items: center;
  padding: 36px;
  background:
    radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--tt-brand) 8%, transparent), transparent 55%),
    var(--tt-workspace-bg);
  overscroll-behavior: contain;
  pointer-events: auto;
}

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

.canvas-scaler {
  position: relative;
  flex-shrink: 0;
  visibility: hidden;
  pointer-events: none;
  border-radius: var(--td-radius-default);
  outline: 1px solid color-mix(in srgb, var(--tt-text) 28%, transparent);
  box-shadow:
    0 0 0 10px color-mix(in srgb, var(--tt-chrome-bg) 88%, #000 12%),
    0 18px 48px color-mix(in srgb, #000 38%, transparent);
}

.canvas-scaler.ready {
  visibility: visible;
  pointer-events: auto;
}

/*
 * Layout box === selection. Pasteboard is larger and offset underneath so
 * image overflow stays visible outside the hole (dimmed by .crop-hole).
 */
.canvas-scaler.cropping {
  outline: none;
  box-shadow: none;
  border-radius: 0;
  overflow: visible;
  /* position/left/top/transform come from scalerStyle */
}

.canvas-scaler.cropping .canvas-frame {
  /* Hole + handles own all crop pointers; Fabric must not receive overflow drags. */
  pointer-events: none;
  border-radius: 0;
  background: transparent;
  overflow: visible;
}

[theme-mode='dark'] .canvas-scaler.cropping {
  outline: none;
  box-shadow: none;
}

[theme-mode='dark'] .canvas-scaler.cropping .canvas-frame {
  background: transparent;
}

.canvas-frame {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
  border-radius: var(--td-radius-small);
  overflow: hidden;
  background: #fff;
}

.canvas-checker {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-color: #f3f3f3;
  background-image:
    linear-gradient(45deg, #cacaca 25%, transparent 25%),
    linear-gradient(-45deg, #cacaca 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #cacaca 75%),
    linear-gradient(-45deg, transparent 75%, #cacaca 75%);
  /* background-size / position set in checkerStyle to cancel zoom */
}

[theme-mode='dark'] .canvas-scaler {
  outline-color: color-mix(in srgb, #fff 22%, transparent);
  box-shadow:
    0 0 0 10px color-mix(in srgb, var(--tt-chrome-bg) 92%, #000 8%),
    0 22px 56px color-mix(in srgb, #000 65%, transparent);
}

[theme-mode='dark'] .canvas-frame {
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

.canvas-frame :deep(.canvas-container) {
  position: relative !important;
  z-index: 1;
  width: 100% !important;
  height: 100% !important;
}

.crop-hole {
  position: absolute;
  z-index: 2;
  box-sizing: border-box;
  overflow: visible;
  cursor: grab;
  border: 0;
  /*
   * Frame rings via box-shadow sit OUTSIDE the hole box, so they never cover
   * 1–2px of the crop pixels (unlike border with border-box).
   */
  box-shadow:
    0 0 0 1.5px rgba(255, 255, 255, 0.95),
    0 0 0 2.5px rgba(0, 0, 0, 0.35),
    0 0 0 9999px rgba(18, 18, 18, 0.55);
  touch-action: none;
}

.crop-hole.dragging {
  cursor: grabbing;
}

.crop-snap-edge {
  position: absolute;
  pointer-events: none;
  z-index: 4;
  background: #ff8a1f;
  box-shadow: 0 0 0 1px rgba(255, 138, 31, 0.35);
}

.crop-snap-edge.is-l,
.crop-snap-edge.is-r {
  top: -2px;
  bottom: -2px;
  width: 2px;
}

.crop-snap-edge.is-t,
.crop-snap-edge.is-b {
  left: -2px;
  right: -2px;
  height: 2px;
}

.crop-snap-edge.is-l {
  left: -2px;
}
.crop-snap-edge.is-r {
  right: -2px;
}
.crop-snap-edge.is-t {
  top: -2px;
}
.crop-snap-edge.is-b {
  bottom: -2px;
}

.crop-label {
  position: absolute;
  left: 0;
  top: calc(100% + 12px);
  padding: 2px 6px;
  border-radius: var(--td-radius-default);
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 11px;
  line-height: 1.3;
  pointer-events: none;
  white-space: nowrap;
  z-index: 3;
}

/*
 * Outside L-brackets (美图 / Photos style): fully outside the hole so they
 * don't cover crop pixels. L vertex sits on the corner; arms run outward.
 */
.crop-handle {
  position: absolute;
  width: 14px;
  height: 14px;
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
  border: 3px solid #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35);
}

.crop-handle.is-nw {
  left: -14px;
  top: -14px;
  cursor: nwse-resize;
}
.crop-handle.is-nw::before {
  border-left: 0;
  border-top: 0;
}

.crop-handle.is-ne {
  right: -14px;
  top: -14px;
  cursor: nesw-resize;
}
.crop-handle.is-ne::before {
  border-right: 0;
  border-top: 0;
}

.crop-handle.is-sw {
  left: -14px;
  bottom: -14px;
  cursor: nesw-resize;
}
.crop-handle.is-sw::before {
  border-left: 0;
  border-bottom: 0;
}

.crop-handle.is-se {
  right: -14px;
  bottom: -14px;
  cursor: nwse-resize;
}
.crop-handle.is-se::before {
  border-right: 0;
  border-bottom: 0;
}

.crop-handle.is-n {
  left: 50%;
  top: -10px;
  width: 22px;
  height: 10px;
  transform: translateX(-50%);
  cursor: ns-resize;
}
.crop-handle.is-n::before {
  left: 3px;
  right: 3px;
  top: 0;
  bottom: 4px;
  border-left: 0;
  border-right: 0;
  border-bottom: 0;
}

.crop-handle.is-s {
  left: 50%;
  bottom: -10px;
  width: 22px;
  height: 10px;
  transform: translateX(-50%);
  cursor: ns-resize;
}
.crop-handle.is-s::before {
  left: 3px;
  right: 3px;
  top: 4px;
  bottom: 0;
  border-left: 0;
  border-right: 0;
  border-top: 0;
}

.crop-handle.is-w {
  left: -10px;
  top: 50%;
  width: 10px;
  height: 22px;
  transform: translateY(-50%);
  cursor: ew-resize;
}
.crop-handle.is-w::before {
  top: 3px;
  bottom: 3px;
  left: 0;
  right: 4px;
  border-top: 0;
  border-bottom: 0;
  border-right: 0;
}

.crop-handle.is-e {
  right: -10px;
  top: 50%;
  width: 10px;
  height: 22px;
  transform: translateY(-50%);
  cursor: ew-resize;
}
.crop-handle.is-e::before {
  top: 3px;
  bottom: 3px;
  left: 4px;
  right: 0;
  border-top: 0;
  border-bottom: 0;
  border-left: 0;
}
</style>
