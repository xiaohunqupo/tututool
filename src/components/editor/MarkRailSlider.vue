<script setup lang="ts">
import { computed, ref } from 'vue'
import TtTooltip from '@/components/TtTooltip.vue'
import { snapEnabled, snapToMarks, watchSnapModifier } from '@/utils/snapModifier'

const props = withDefaults(
  defineProps<{
    modelValue: number
    min: number
    max: number
    /** Tick / soft-snap interval on the integer lattice (0, step, 2·step…). */
    markStep?: number
    /** Soft-snap band around each mark while dragging. */
    snapThreshold?: number
    /** Optional fixed marks; overrides markStep when provided. */
    marks?: number[]
    ariaLabel?: string
    inputTitle?: string
  }>(),
  {
    markStep: 5,
    // Match tone/filter feel: ±2 on step 10 → ±1 on step 5 (leave free integers).
    snapThreshold: 1,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
  change: [value: number]
}>()

const sliding = ref(false)

/** Keep thumb/marks inside the rail; must match track inset below. */
const RAIL_INSET_PCT = 3

/**
 * Marks on k·step within [min, max], always including endpoints.
 * Avoids buildMarks(1,40,5) → 1,6,11… which drifts off the visible ruler.
 */
function buildGridMarks(min: number, max: number, step: number): number[] {
  if (!(step > 0) || max < min) return []
  const out: number[] = []
  const seen = new Set<number>()
  const add = (v: number) => {
    const n = Math.round(Math.min(max, Math.max(min, v)))
    if (seen.has(n)) return
    seen.add(n)
    out.push(n)
  }
  add(min)
  const first = Math.ceil(min / step) * step
  for (let v = first; v < max; v += step) add(v)
  add(max)
  return out
}

const markList = computed(() => {
  if (props.marks?.length) return props.marks
  return buildGridMarks(props.min, props.max, props.markStep)
})

function clampRound(raw: number) {
  return Math.max(props.min, Math.min(props.max, Math.round(raw)))
}

/** 0..1 progress along the value range. */
function valueT(ui: number) {
  const span = props.max - props.min
  if (span <= 0) return 0
  const clamped = Math.min(props.max, Math.max(props.min, ui))
  return (clamped - props.min) / span
}

/**
 * Map value → CSS left % with thumb-radius inset so endpoint marks stay
 * under the thumb center (full-bleed 0%/100% clips the end ticks).
 */
function toPercent(ui: number) {
  const inset = thumbInsetPercent()
  return inset + valueT(ui) * (100 - 2 * inset)
}

function thumbInsetPercent() {
  return RAIL_INSET_PCT
}

function fromClientX(el: HTMLElement, clientX: number) {
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return props.modelValue
  const insetPx = (thumbInsetPercent() / 100) * rect.width
  const usable = rect.width - 2 * insetPx
  if (usable <= 0) return props.modelValue
  const pct = Math.min(1, Math.max(0, (clientX - rect.left - insetPx) / usable))
  return props.min + pct * (props.max - props.min)
}

function applyLive(raw: number, enableSnap: boolean) {
  const snapped = enableSnap
    ? snapToMarks(raw, markList.value, props.snapThreshold)
    : Math.round(raw)
  const next = clampRound(snapped)
  if (sliding.value && props.modelValue === next) return
  sliding.value = true
  emit('update:modelValue', next)
  emit('change', next)
}

function commitExact(raw: number) {
  const next = clampRound(raw)
  emit('update:modelValue', next)
  emit('change', next)
  sliding.value = false
}

function onNumber(value: unknown) {
  if (value === null || value === undefined || value === '') {
    commitExact(props.min)
    return
  }
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return
  commitExact(n)
}

function onRailPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  const el = e.currentTarget as HTMLElement
  e.preventDefault()
  el.setPointerCapture(e.pointerId)

  let lastX = e.clientX
  let pendingSnap = snapEnabled(e)
  applyLive(fromClientX(el, lastX), pendingSnap)

  let moveRaf = 0
  let pendingX: number | null = null

  const applyAt = (x: number, enableSnap: boolean) => {
    applyLive(fromClientX(el, x), enableSnap)
  }

  const flushMove = () => {
    moveRaf = 0
    if (pendingX == null) return
    lastX = pendingX
    pendingX = null
    applyAt(lastX, pendingSnap)
  }

  const stopWatch = watchSnapModifier((enableSnap) => {
    pendingSnap = enableSnap
    if (moveRaf) {
      cancelAnimationFrame(moveRaf)
      moveRaf = 0
    }
    pendingX = null
    applyAt(lastX, enableSnap)
  }, pendingSnap)

  const onMove = (ev: PointerEvent) => {
    pendingX = ev.clientX
    lastX = ev.clientX
    pendingSnap = snapEnabled(ev)
    if (moveRaf) return
    moveRaf = requestAnimationFrame(flushMove)
  }
  const onUp = (ev: PointerEvent) => {
    stopWatch()
    if (moveRaf) {
      cancelAnimationFrame(moveRaf)
      moveRaf = 0
    }
    if (pendingX != null) {
      applyAt(pendingX, snapEnabled(ev))
      pendingX = null
    }
    el.releasePointerCapture(e.pointerId)
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('pointercancel', onUp)
    sliding.value = false
  }
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
}
</script>

<template>
  <div class="mark-rail-slider">
    <div class="mark-rail-head">
      <span class="mark-rail-label">
        <slot name="label" />
      </span>
      <TtTooltip :content="inputTitle">
        <t-input-number
          class="mark-rail-input"
          size="small"
          theme="normal"
          align="center"
          :model-value="modelValue"
          :min="min"
          :max="max"
          :step="1"
          :decimal-places="0"
          @change="onNumber"
        />
      </TtTooltip>
    </div>
    <div
      class="mark-rail"
      role="slider"
      tabindex="0"
      :aria-valuemin="min"
      :aria-valuemax="max"
      :aria-valuenow="modelValue"
      :aria-label="ariaLabel"
      @pointerdown="onRailPointerDown"
    >
      <div class="mark-rail-track" />
      <div
        class="mark-rail-fill"
        :style="{
          left: `${thumbInsetPercent()}%`,
          width: `${valueT(modelValue) * (100 - 2 * thumbInsetPercent())}%`,
        }"
      />
      <span
        v-for="mark in markList"
        :key="mark"
        class="mark-rail-mark"
        :style="{ left: `${toPercent(mark)}%` }"
      />
      <span class="mark-rail-thumb" :style="{ left: `${toPercent(modelValue)}%` }" />
    </div>
  </div>
</template>

<style scoped>
.mark-rail-slider {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.mark-rail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.mark-rail-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.mark-rail-input {
  width: 88px;
}
.mark-rail {
  position: relative;
  height: calc(var(--td-comp-paddingTB-xs) * 2 + var(--td-size-2));
  touch-action: none;
  cursor: pointer;
  user-select: none;
}
.mark-rail-track,
.mark-rail-fill {
  position: absolute;
  top: 50%;
  height: var(--td-size-2);
  border-radius: var(--td-radius-round);
  transform: translateY(-50%);
  background: var(--td-bg-color-component);
  pointer-events: none;
}
.mark-rail-track {
  /* keep in sync with RAIL_INSET_PCT */
  left: 3%;
  right: 3%;
}
.mark-rail-fill {
  background: var(--td-brand-color);
}
.mark-rail-mark {
  position: absolute;
  top: 50%;
  width: 1px;
  height: var(--td-size-3);
  background: color-mix(in srgb, var(--td-text-color-secondary) 45%, transparent);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.mark-rail-thumb {
  position: absolute;
  top: 50%;
  width: var(--td-comp-size-xxs);
  height: var(--td-comp-size-xxs);
  border-radius: var(--td-radius-circle);
  border: 2px solid var(--td-brand-color);
  background: var(--td-bg-color-container);
  box-sizing: border-box;
  transform: translate(-50%, -50%);
  pointer-events: none;
  box-shadow: var(--td-shadow-1);
  z-index: 2;
}
</style>
