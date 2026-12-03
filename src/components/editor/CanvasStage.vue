<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import { useWorkspaceStore } from '@/stores/workspace'
import NavigatorMinimap from '@/components/editor/NavigatorMinimap.vue'

const canvasEl = ref<HTMLCanvasElement | null>(null)
const viewportRef = ref<HTMLElement | null>(null)
const scalerRef = ref<HTMLElement | null>(null)
const api = inject(fabricApiKey)
const workspace = useWorkspaceStore()
const panning = ref(false)
const panLast = ref({ x: 0, y: 0 })
const showNavigator = ref(false)
const navThumb = ref('')
const navView = ref({ x: 0, y: 0, w: 1, h: 1 })

const hasDocument = computed(() => workspace.canvasWidth > 0 && workspace.canvasHeight > 0)
const docAspect = computed(() =>
  workspace.canvasHeight > 0 ? workspace.canvasWidth / workspace.canvasHeight : 1,
)

const scalerStyle = computed(() => {
  if (!hasDocument.value) return { width: '0px', height: '0px' }
  return {
    width: `${workspace.canvasWidth * workspace.zoom}px`,
    height: `${workspace.canvasHeight * workspace.zoom}px`,
  }
})

const frameStyle = computed(() => {
  if (!hasDocument.value) return {}
  return {
    width: `${workspace.canvasWidth}px`,
    height: `${workspace.canvasHeight}px`,
    transform: `scale(${workspace.zoom})`,
  }
})

function centerContentInViewport() {
  const vp = viewportRef.value
  if (!vp) return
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
  showNavigator.value = overflow
  if (!overflow) return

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
    if (workspace.zoomAnchor === 'fit' || prev == null) {
      nextTick(() => centerContentInViewport())
      return
    }
    if (prev > 0 && Math.abs(next - prev) > 1e-6) {
      zoomAroundViewportCenter(prev, next)
    }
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

function stopPan() {
  if (!panning.value) return
  panning.value = false
  window.removeEventListener('pointermove', onPanMove)
  window.removeEventListener('pointerup', stopPan)
  window.removeEventListener('pointercancel', stopPan)
  syncNavigator()
}

function onPanMove(e: PointerEvent) {
  if (!panning.value) return
  const vp = viewportRef.value
  if (!vp) return
  const dx = e.clientX - panLast.value.x
  const dy = e.clientY - panLast.value.y
  panLast.value = { x: e.clientX, y: e.clientY }
  vp.scrollLeft -= dx
  vp.scrollTop -= dy
  syncNavigator()
}

function onViewportPointerDown(e: PointerEvent) {
  if (e.button !== 1 || !hasDocument.value) return
  e.preventDefault()
  e.stopPropagation()
  if (!viewportRef.value) return
  panning.value = true
  panLast.value = { x: e.clientX, y: e.clientY }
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

function onViewportScroll() {
  syncNavigator()
}

onMounted(() => {
  if (canvasEl.value && api) {
    api.mount(canvasEl.value)
    api.setInteractive(workspace.mode === 'edit')
  }
  viewportRef.value?.addEventListener('scroll', onViewportScroll, { passive: true })
  window.addEventListener('resize', syncNavigator)
  nextTick(() => {
    refreshNavThumb()
    syncNavigator()
  })
})

onBeforeUnmount(() => {
  stopPan()
  viewportRef.value?.removeEventListener('scroll', onViewportScroll)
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
      :class="{ panning }"
      @pointerdown.capture="onViewportPointerDown"
      @auxclick.capture="onViewportAuxClick"
    >
      <div
        ref="scalerRef"
        class="canvas-scaler"
        :class="{ ready: hasDocument }"
        :style="scalerStyle"
      >
        <div class="canvas-frame" :style="frameStyle">
          <div class="canvas-checker" aria-hidden="true" />
          <canvas ref="canvasEl" />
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

.viewport.panning :deep(.canvas-container),
.viewport.panning :deep(canvas) {
  pointer-events: none !important;
}

.canvas-scaler {
  position: relative;
  flex-shrink: 0;
  visibility: hidden;
  pointer-events: none;
  border-radius: 3px;
  outline: 1px solid color-mix(in srgb, var(--tt-text) 28%, transparent);
  box-shadow:
    0 0 0 10px color-mix(in srgb, var(--tt-chrome-bg) 88%, #000 12%),
    0 18px 48px color-mix(in srgb, #000 38%, transparent);
}

.canvas-scaler.ready {
  visibility: visible;
  pointer-events: auto;
}

.canvas-frame {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
  border-radius: 2px;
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
  background-size: 16px 16px;
  background-position:
    0 0,
    0 8px,
    8px -8px,
    -8px 0;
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
</style>
