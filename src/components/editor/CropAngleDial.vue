<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    /** Current straighten angle in degrees. */
    modelValue?: number
    min?: number
    max?: number
  }>(),
  {
    modelValue: 0,
    min: -180,
    max: 180,
  },
)

const emit = defineEmits<{
  'update:modelValue': [angle: number]
  /** Pointer-down / gesture begin — remember pre-rotate scale for match mode. */
  start: []
  change: [angle: number]
  commit: [angle: number]
}>()

/** Pixels per degree along the dial track. */
const PX_PER_DEG = 4
const MAJOR_STEP = 15
const MINOR_STEP = 3

const dragging = ref(false)
const angle = ref(sanitize(props.modelValue))

watch(
  () => props.modelValue,
  (v) => {
    if (dragging.value) return
    angle.value = sanitize(v)
  },
)

const ticks = computed(() => {
  const list: { deg: number; major: boolean }[] = []
  const lo = props.min
  const hi = props.max
  for (let deg = hi; deg >= lo - 1e-6; deg -= MINOR_STEP) {
    const rounded = Math.round(deg * 1000) / 1000
    list.push({ deg: rounded, major: Math.abs(rounded % MAJOR_STEP) < 1e-6 })
  }
  return list
})

/** Translate so that `angle` sits under the fixed center pointer. */
const trackStyle = computed(() => ({
  transform: `translateY(${angle.value * PX_PER_DEG}px)`,
}))

function sanitize(n: unknown) {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return 0
  return Math.min(props.max, Math.max(props.min, v))
}

function roundAngle(n: number) {
  return Math.round(n * 10) / 10
}

function applyAngle(next: number, commit: boolean) {
  const v = roundAngle(sanitize(next))
  angle.value = v
  emit('update:modelValue', v)
  emit('change', v)
  if (commit) emit('commit', v)
}

let dragStartY = 0
let dragStartAngle = 0

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  e.stopPropagation()
  dragging.value = true
  dragStartY = e.clientY
  dragStartAngle = angle.value
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  emit('start')
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(e: PointerEvent) {
  if (!dragging.value) return
  // Drag up → positive angle (scale moves down under fixed pointer).
  const dy = e.clientY - dragStartY
  applyAngle(dragStartAngle + dy / PX_PER_DEG, false)
}

function onPointerUp() {
  if (!dragging.value) return
  dragging.value = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
  applyAngle(angle.value, true)
}

function onWheel(e: WheelEvent) {
  e.preventDefault()
  e.stopPropagation()
  const step = e.deltaY > 0 ? -0.5 : 0.5
  applyAngle(angle.value + step, true)
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
})
</script>

<template>
  <div
    class="dial"
    :class="{ dragging }"
    role="slider"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="angle"
    :aria-label="`${angle}°`"
    tabindex="0"
    @pointerdown="onPointerDown"
    @wheel="onWheel"
  >
    <div class="axis" aria-hidden="true" />
    <div class="pointer" aria-hidden="true" />
    <div class="track" :style="trackStyle">
      <div
        v-for="tick in ticks"
        :key="tick.deg"
        class="tick"
        :class="{ major: tick.major, zero: tick.deg === 0 }"
        :style="{ top: `${(max - tick.deg) * PX_PER_DEG}px` }"
      >
        <span v-if="tick.major" class="label">{{ tick.deg }}°</span>
        <i class="mark"></i>
      </div>
    </div>
    <div class="value">{{ angle }}°</div>
  </div>
</template>

<style scoped>
.dial {
  position: relative;
  width: 72px;
  height: min(420px, 70vh);
  overflow: hidden;
  pointer-events: auto;
  cursor: ns-resize;
  user-select: none;
  touch-action: none;
  border-radius: var(--td-radius-large);
  /* Always dark so the dial stays visible on light & dark themes. */
  background: rgba(28, 28, 30, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
}

.dial.dragging {
  cursor: grabbing;
}

.axis {
  position: absolute;
  top: 12px;
  bottom: 28px;
  right: 17px;
  width: 1px;
  z-index: 1;
  background: rgba(255, 255, 255, 0.22);
  pointer-events: none;
}

.pointer {
  position: absolute;
  left: 26px;
  top: 50%;
  z-index: 3;
  width: 0;
  height: 0;
  transform: translateY(-50%);
  border-style: solid;
  border-width: 5px 7px 5px 0;
  border-color: transparent #e8e8e8 transparent transparent;
  filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.5));
}

.track {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 0;
  will-change: transform;
}

.tick {
  position: absolute;
  left: 0;
  right: 0;
  height: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-right: 10px;
  gap: 6px;
  transform: translateY(-50%);
}

.label {
  flex: 1;
  text-align: right;
  font-size: 11px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.45);
}

.tick.zero .label {
  color: rgba(255, 255, 255, 0.92);
}

.mark {
  display: block;
  width: 10px;
  height: 1px;
  background: rgba(255, 255, 255, 0.38);
  flex-shrink: 0;
}

.tick.major .mark {
  width: 16px;
  height: 1.5px;
  background: rgba(255, 255, 255, 0.58);
}

.tick.zero .mark {
  width: 18px;
  height: 2px;
  background: rgba(255, 255, 255, 0.92);
}

.value {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 8px;
  z-index: 3;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.85);
  pointer-events: none;
}
</style>
