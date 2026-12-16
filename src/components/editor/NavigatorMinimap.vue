<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from '@/composables/useI18n'

const props = defineProps<{
  imageSrc: string
  /** Viewport rect in document-normalized coords [0,1] */
  view: { x: number; y: number; w: number; h: number }
  docAspect: number
}>()

const { t } = useI18n()

const emit = defineEmits<{
  'update:view': [next: { x: number; y: number }]
}>()

const rootRef = ref<HTMLElement | null>(null)
const dragging = ref(false)
const dragOffset = ref({ x: 0, y: 0 })

/** Longer side cap; shorter side follows image aspect exactly. */
const MAP_MAX = 180

const mapSize = computed(() => {
  const aspect = props.docAspect > 0 ? props.docAspect : 1
  if (aspect >= 1) {
    const width = MAP_MAX
    const height = Math.max(1, Math.round(width / aspect))
    return { width, height }
  }
  const height = MAP_MAX
  const width = Math.max(1, Math.round(height * aspect))
  return { width, height }
})

const rectStyle = computed(() => {
  const { width, height } = mapSize.value
  const x = Math.min(1, Math.max(0, props.view.x)) * width
  const y = Math.min(1, Math.max(0, props.view.y)) * height
  const w = Math.min(width - x, Math.max(8, props.view.w * width))
  const h = Math.min(height - y, Math.max(8, props.view.h * height))
  return {
    left: `${x}px`,
    top: `${y}px`,
    width: `${w}px`,
    height: `${h}px`,
  }
})

function clientToNorm(clientX: number, clientY: number) {
  const root = rootRef.value
  if (!root) return { x: 0, y: 0 }
  const rect = root.getBoundingClientRect()
  const { width, height } = mapSize.value
  return {
    x: (clientX - rect.left) / width,
    y: (clientY - rect.top) / height,
  }
}

function clampViewTopLeft(x: number, y: number) {
  const maxX = Math.max(0, 1 - props.view.w)
  const maxY = Math.max(0, 1 - props.view.h)
  return {
    x: Math.min(maxX, Math.max(0, x)),
    y: Math.min(maxY, Math.max(0, y)),
  }
}

function onPointerMove(e: PointerEvent) {
  if (!dragging.value) return
  const pos = clientToNorm(e.clientX, e.clientY)
  emit('update:view', clampViewTopLeft(pos.x - dragOffset.value.x, pos.y - dragOffset.value.y))
}

function stopDrag() {
  if (!dragging.value) return
  dragging.value = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', stopDrag)
  window.removeEventListener('pointercancel', stopDrag)
}

function onRectPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  e.stopPropagation()
  const pos = clientToNorm(e.clientX, e.clientY)
  dragOffset.value = {
    x: pos.x - props.view.x,
    y: pos.y - props.view.y,
  }
  dragging.value = true
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', stopDrag)
  window.addEventListener('pointercancel', stopDrag)
}

function onMapPointerDown(e: PointerEvent) {
  if (e.button !== 0 || dragging.value) return
  // Click empty area: center viewport on click point
  e.preventDefault()
  const pos = clientToNorm(e.clientX, e.clientY)
  emit(
    'update:view',
    clampViewTopLeft(pos.x - props.view.w / 2, pos.y - props.view.h / 2),
  )
}

onBeforeUnmount(() => stopDrag())

watch(
  () => props.imageSrc,
  () => stopDrag(),
)
</script>

<template>
  <!-- Host keeps absolute placement; t-tooltip must not own the positioned node. -->
  <div class="nav-host">
    <t-tooltip :content="t('navigator.hint')" placement="left">
      <div
        ref="rootRef"
        class="nav"
        :class="{ dragging }"
        :style="{ width: `${mapSize.width}px`, height: `${mapSize.height}px` }"
        @pointerdown="onMapPointerDown"
      >
        <img class="thumb" :src="imageSrc" alt="" draggable="false" />
        <div
          class="view-rect"
          :style="rectStyle"
          @pointerdown="onRectPointerDown"
        />
      </div>
    </t-tooltip>
  </div>
</template>

<style scoped>
.nav-host {
  /* absolute: stay inside stage; do not use relative (overrides parent .navigator) */
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 8;
  pointer-events: auto;
}
.nav {
  box-sizing: content-box;
  border-radius: var(--td-radius-medium);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--tt-text) 24%, transparent);
  box-shadow: 0 10px 28px color-mix(in srgb, #000 28%, transparent);
  background: var(--tt-chrome-bg);
  user-select: none;
  touch-action: none;
  pointer-events: auto;
  position: relative;
}

.thumb {
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center;
  display: block;
  pointer-events: none;
}

.view-rect {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 18%, transparent);
  cursor: grab;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, #fff 35%, transparent);
}

.dragging .view-rect,
.view-rect:active {
  cursor: grabbing;
}
</style>
