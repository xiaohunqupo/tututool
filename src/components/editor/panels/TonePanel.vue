<script setup lang="ts">
import { computed, inject, reactive, ref, watch } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import { fabricApiKey } from '@/composables/canvasContext'
import type { MessageKey } from '@/i18n/messages'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import { isComposeMode } from '@/types'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import PdfEditScopeSeg from '@/components/convert/PdfEditScopeSeg.vue'
import { buildMarks, snapEnabled, snapToMarks, watchSnapModifier } from '@/utils/snapModifier'

const editor = useEditorStore()
const workspace = useWorkspaceStore()
const api = inject(fabricApiKey)
const { t } = useI18n()

const isCompose = computed(() => isComposeMode(workspace.mode))

type ToneKey =
  | 'brightness'
  | 'contrast'
  | 'saturation'
  | 'vibrance'
  | 'hue'
  | 'temperature'
  | 'blur'
  | 'noise'
  | 'pixelate'

type ToneSliderDef = {
  key: ToneKey
  icon: ToolSvgName
  labelKey: MessageKey
  min: number
  max: number
  bipolar: boolean
  track?: 'hue' | 'temp' | 'default'
  /** Tick positions every 10 for marks + soft snap. */
  marks: number[]
}

/** Mark interval for tone sliders. */
const TONE_MARK_STEP = 10
/** Soft-snap when within this many units of a mark (drag only). */
const TONE_SNAP = 2

function buildToneMarks(min: number, max: number): number[] {
  return buildMarks(min, max, TONE_MARK_STEP)
}

const toneGroups: {
  icon: ToolSvgName
  labelKey: MessageKey
  sliders: ToneSliderDef[]
}[] = [
  {
    icon: 'toneLight',
    labelKey: 'filter.group.light',
    sliders: [
      {
        key: 'brightness',
        icon: 'brightness',
        labelKey: 'filter.brightness',
        min: -100,
        max: 100,
        bipolar: true,
        marks: buildToneMarks(-100, 100),
      },
      {
        key: 'contrast',
        icon: 'contrast',
        labelKey: 'filter.contrast',
        min: -100,
        max: 100,
        bipolar: true,
        marks: buildToneMarks(-100, 100),
      },
    ],
  },
  {
    icon: 'toneColor',
    labelKey: 'filter.group.color',
    sliders: [
      {
        key: 'saturation',
        icon: 'saturation',
        labelKey: 'filter.saturation',
        min: -100,
        max: 100,
        bipolar: true,
        marks: buildToneMarks(-100, 100),
      },
      {
        key: 'vibrance',
        icon: 'vibrance',
        labelKey: 'filter.vibrance',
        min: -100,
        max: 100,
        bipolar: true,
        marks: buildToneMarks(-100, 100),
      },
      {
        key: 'hue',
        icon: 'hue',
        labelKey: 'filter.hue',
        min: -100,
        max: 100,
        bipolar: true,
        track: 'hue',
        marks: buildToneMarks(-100, 100),
      },
      {
        key: 'temperature',
        icon: 'temperature',
        labelKey: 'filter.temperature',
        min: -100,
        max: 100,
        bipolar: true,
        track: 'temp',
        marks: buildToneMarks(-100, 100),
      },
    ],
  },
  {
    icon: 'toneDetail',
    labelKey: 'filter.group.detail',
    sliders: [
      {
        key: 'blur',
        icon: 'blur',
        labelKey: 'filter.blur',
        min: 0,
        max: 100,
        bipolar: false,
        marks: buildToneMarks(0, 100),
      },
      {
        key: 'noise',
        icon: 'noise',
        labelKey: 'filter.noise',
        min: 0,
        max: 100,
        bipolar: false,
        marks: buildToneMarks(0, 100),
      },
      {
        key: 'pixelate',
        icon: 'pixelate',
        labelKey: 'filter.pixelate',
        min: 0,
        max: 100,
        bipolar: false,
        marks: buildToneMarks(0, 100),
      },
    ],
  },
]

const tone = reactive<Record<ToneKey, number>>({
  brightness: 0,
  contrast: 0,
  saturation: 0,
  vibrance: 0,
  hue: 0,
  temperature: 0,
  blur: 0,
  noise: 0,
  pixelate: 0,
})

/** Active rail drag — raw value always comes from pointer X (angle-rail pattern). */
const sliding = ref(false)

/** After panel Apply, filters are baked — reset sliders without clearing pixels. */
watch(
  () => editor.panelApplyEpoch,
  () => {
    sliding.value = false
    ;(Object.keys(tone) as ToneKey[]).forEach((key) => {
      tone[key] = 0
    })
  },
)

function uiToFabric(key: ToneKey, ui: number): number | number[] {
  const n = Math.max(-100, Math.min(100, Math.round(ui)))
  if (key === 'temperature') {
    const t = n / 100
    return [1 + t * 0.18, 1 + t * 0.04, 1 - t * 0.18]
  }
  if (key === 'pixelate') {
    if (n <= 0) return 0
    return 0.05 + (n / 100) * 0.95
  }
  return n / 100
}

function fabricName(key: ToneKey): string {
  if (key === 'hue') return 'HueRotation'
  if (key === 'temperature') return 'Gamma'
  return key[0].toUpperCase() + key.slice(1)
}

function toneToPercent(def: ToneSliderDef, ui: number) {
  const span = def.max - def.min
  if (span <= 0) return 0
  const clamped = Math.min(def.max, Math.max(def.min, ui))
  return ((clamped - def.min) / span) * 100
}

function toneFromClientX(el: HTMLElement, def: ToneSliderDef, clientX: number) {
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return tone[def.key]
  const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  return def.min + pct * (def.max - def.min)
}

function applyLiveTone(def: ToneSliderDef, raw: number, enableSnap: boolean) {
  const snapped = enableSnap ? snapToMarks(raw, def.marks, TONE_SNAP) : Math.round(raw)
  const next = Math.max(def.min, Math.min(def.max, Math.round(snapped)))
  // Skip duplicate while sliding — avoid filter thrash / thumb fight.
  if (sliding.value && tone[def.key] === next) return
  sliding.value = true
  editor.activeFilterPreset = ''
  editor.activeCommonPreset = ''
  tone[def.key] = next
  api?.applyFilter(fabricName(def.key), uiToFabric(def.key, next), { history: false })
}

function commitToneGesture() {
  if (!sliding.value) return
  sliding.value = false
  api?.commitFilters()
}

function onToneRailPointerDown(e: PointerEvent, def: ToneSliderDef) {
  if (e.button !== 0) return
  const el = e.currentTarget as HTMLElement
  e.preventDefault()
  el.setPointerCapture(e.pointerId)

  let lastX = e.clientX
  let pendingSnap = snapEnabled(e)
  applyLiveTone(def, toneFromClientX(el, def, lastX), pendingSnap)

  let moveRaf = 0
  let pendingX: number | null = null

  const applyAt = (x: number, enableSnap: boolean) => {
    applyLiveTone(def, toneFromClientX(el, def, x), enableSnap)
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
    commitToneGesture()
  }
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
}

function toneDef(key: ToneKey): ToneSliderDef | undefined {
  for (const group of toneGroups) {
    const found = group.sliders.find((s) => s.key === key)
    if (found) return found
  }
  return undefined
}

function applyToneExact(key: ToneKey, ui: number, history: boolean) {
  const def = toneDef(key)
  const min = def?.min ?? -100
  const max = def?.max ?? 100
  const next = Math.max(min, Math.min(max, Math.round(ui)))
  editor.activeFilterPreset = ''
  editor.activeCommonPreset = ''
  tone[key] = next
  api?.applyFilter(fabricName(key), uiToFabric(key, next), { history })
}

function onToneNumber(key: ToneKey, value: unknown) {
  if (value === null || value === undefined || value === '') {
    applyToneExact(key, 0, true)
    sliding.value = false
    return
  }
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return
  applyToneExact(key, n, true)
  sliding.value = false
}

function resetTone(key: ToneKey) {
  applyToneExact(key, 0, true)
  sliding.value = false
}

function clearAll() {
  editor.activeFilterPreset = 'original'
  editor.activeCommonPreset = ''
  ;(Object.keys(tone) as ToneKey[]).forEach((key) => {
    tone[key] = 0
  })
  api?.clearFilters()
}
</script>

<template>
  <div class="tt-submenu tone-panel">
    <section class="tt-submenu-section tone-section">
      <div class="section-title">
        <span class="section-title-main">
          <SvgIcon name="tone" :size="18" />
          {{ t('filter.tone') }}
        </span>
        <div class="section-title-actions">
          <PdfEditScopeSeg v-if="isCompose" />
          <TtTooltip :content="t('filter.reset')">
            <t-button
              size="small"
              variant="text"
              :aria-label="t('filter.reset')"
              @click="clearAll"
            >
              <template #icon><SvgIcon name="reset" :size="16" /></template>
              {{ t('filter.reset') }}
            </t-button>
          </TtTooltip>
        </div>
      </div>

      <div v-for="group in toneGroups" :key="group.labelKey" class="tone-group">
        <div class="tone-group-label">
          <SvgIcon :name="group.icon" :size="16" />
          {{ t(group.labelKey) }}
        </div>
        <div v-for="def in group.sliders" :key="def.key" class="tone-row">
          <div class="tone-head">
            <span class="tone-label">
              <SvgIcon :name="def.icon" :size="15" />
              {{ t(def.labelKey) }}
            </span>
            <TtTooltip :content="t('filter.resetSlider')">
              <t-input-number
                class="tone-input"
                size="small"
                theme="normal"
                align="center"
                :model-value="tone[def.key]"
                :min="def.min"
                :max="def.max"
                :step="1"
                :decimal-places="0"
                :input-props="{ clearable: true }"
                @change="(v) => onToneNumber(def.key, v)"
                @dblclick="resetTone(def.key)"
              />
            </TtTooltip>
          </div>
          <div
            class="tone-rail"
            :class="[def.track, { bipolar: def.bipolar }]"
            role="slider"
            tabindex="0"
            :aria-valuemin="def.min"
            :aria-valuemax="def.max"
            :aria-valuenow="tone[def.key]"
            :aria-label="t(def.labelKey)"
            @pointerdown="(e) => onToneRailPointerDown(e, def)"
          >
            <div class="tone-rail-track" />
            <div
              class="tone-rail-fill"
              :style="{ width: `${toneToPercent(def, tone[def.key])}%` }"
            />
            <span
              v-for="mark in def.marks"
              :key="mark"
              class="tone-rail-mark"
              :style="{ left: `${toneToPercent(def, mark)}%` }"
            />
            <span
              class="tone-rail-thumb"
              :style="{ left: `${toneToPercent(def, tone[def.key])}%` }"
            />
            <span v-if="def.bipolar" class="tone-center" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tone-panel.tt-submenu {
  gap: 0;
}
.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
}
.section-title-main {
  display: inline-flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  min-width: 0;
}
.section-title-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  min-width: 0;
}
.section-title-actions :deep(.pdf-scope-seg) {
  margin-left: 0;
}
.tone-section {
  gap: var(--td-comp-margin-l);
}
.tone-group {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  padding: 10px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.tone-group-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.tone-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tone-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.tone-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.tone-input {
  width: 88px;
}
/* Pointer-driven rail (same pattern as AdjustPanel angle-rail). */
.tone-rail {
  position: relative;
  height: calc(var(--td-comp-paddingTB-xs) * 2 + var(--td-size-2));
  touch-action: none;
  cursor: pointer;
  user-select: none;
}
.tone-rail-track,
.tone-rail-fill {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: var(--td-size-2);
  border-radius: var(--td-radius-round);
  transform: translateY(-50%);
  background: var(--td-bg-color-component);
}
.tone-rail-fill {
  right: auto;
  background: var(--td-brand-color);
  pointer-events: none;
}
.tone-rail-mark {
  position: absolute;
  top: 50%;
  width: 1px;
  height: var(--td-size-3);
  background: color-mix(in srgb, var(--td-text-color-secondary) 45%, transparent);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.tone-rail-thumb {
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
.tone-rail.hue .tone-rail-track {
  background: linear-gradient(
    90deg,
    #e34d59,
    #f5ba18,
    #56c08d,
    #4b8bff,
    #8b5cf6,
    #e34d59
  );
}
.tone-rail.hue .tone-rail-fill {
  background: transparent;
}
.tone-rail.temp .tone-rail-track {
  background: linear-gradient(90deg, #4b8bff, #d0d5dd, #f5a623);
}
.tone-rail.temp .tone-rail-fill {
  background: transparent;
}
.tone-center {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 1px;
  height: 10px;
  transform: translate(-50%, -50%);
  background: color-mix(in srgb, var(--td-text-color-secondary) 55%, transparent);
  pointer-events: none;
  z-index: 1;
}
</style>
