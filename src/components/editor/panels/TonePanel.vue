<script setup lang="ts">
import { inject, reactive, ref } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useI18n } from '@/composables/useI18n'
import { fabricApiKey } from '@/composables/canvasContext'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'

const editor = useEditorStore()
const api = inject(fabricApiKey)
const { t } = useI18n()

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
  labelKey: MessageKey
  min: number
  max: number
  bipolar: boolean
  track?: 'hue' | 'temp' | 'default'
}

const toneGroups: { labelKey: MessageKey; sliders: ToneSliderDef[] }[] = [
  {
    labelKey: 'filter.group.light',
    sliders: [
      {
        key: 'brightness',
        labelKey: 'filter.brightness',
        min: -100,
        max: 100,
        bipolar: true,
      },
      {
        key: 'contrast',
        labelKey: 'filter.contrast',
        min: -100,
        max: 100,
        bipolar: true,
      },
    ],
  },
  {
    labelKey: 'filter.group.color',
    sliders: [
      {
        key: 'saturation',
        labelKey: 'filter.saturation',
        min: -100,
        max: 100,
        bipolar: true,
      },
      {
        key: 'vibrance',
        labelKey: 'filter.vibrance',
        min: -100,
        max: 100,
        bipolar: true,
      },
      {
        key: 'hue',
        labelKey: 'filter.hue',
        min: -100,
        max: 100,
        bipolar: true,
        track: 'hue',
      },
      {
        key: 'temperature',
        labelKey: 'filter.temperature',
        min: -100,
        max: 100,
        bipolar: true,
        track: 'temp',
      },
    ],
  },
  {
    labelKey: 'filter.group.detail',
    sliders: [
      { key: 'blur', labelKey: 'filter.blur', min: 0, max: 100, bipolar: false },
      { key: 'noise', labelKey: 'filter.noise', min: 0, max: 100, bipolar: false },
      {
        key: 'pixelate',
        labelKey: 'filter.pixelate',
        min: 0,
        max: 100,
        bipolar: false,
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

const sliding = ref(false)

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

function applyTone(key: ToneKey, ui: number, history: boolean) {
  editor.activeFilterPreset = ''
  editor.activeOptimizePreset = ''
  tone[key] = Math.round(ui)
  api?.applyFilter(fabricName(key), uiToFabric(key, ui), { history })
}

function onToneInput(key: ToneKey, value: unknown) {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return
  sliding.value = true
  applyTone(key, n, false)
}

function onToneCommit() {
  if (!sliding.value) return
  sliding.value = false
  api?.commitFilters()
}

function onToneNumber(key: ToneKey, value: unknown) {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return
  applyTone(key, n, true)
  sliding.value = false
}

function resetTone(key: ToneKey) {
  applyTone(key, 0, true)
  sliding.value = false
}

function clearAll() {
  editor.activeFilterPreset = 'original'
  editor.activeOptimizePreset = ''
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
        <SvgIcon name="tone" :size="18" />
        {{ t('filter.tone') }}
      </div>

      <div v-for="group in toneGroups" :key="group.labelKey" class="tone-group">
        <div class="tone-group-label">{{ t(group.labelKey) }}</div>
        <div
          v-for="def in group.sliders"
          :key="def.key"
          class="tone-row"
          :title="t('filter.resetSlider')"
        >
          <div class="tone-head">
            <span>{{ t(def.labelKey) }}</span>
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
              @change="(v) => onToneNumber(def.key, v)"
              @dblclick="resetTone(def.key)"
            />
          </div>
          <div
            class="tone-rail"
            :class="[def.track, { bipolar: def.bipolar }]"
            @pointerup="onToneCommit"
            @pointercancel="onToneCommit"
            @lostpointercapture="onToneCommit"
          >
            <t-slider
              :model-value="tone[def.key]"
              :min="def.min"
              :max="def.max"
              :step="1"
              @change="(v) => onToneInput(def.key, v)"
              @mouseup="onToneCommit"
              @touchend="onToneCommit"
            />
            <span v-if="def.bipolar" class="tone-center" aria-hidden="true" />
            <button
              v-if="tone[def.key] !== 0"
              type="button"
              class="tone-reset"
              :title="t('filter.resetSlider')"
              @click="resetTone(def.key)"
            >
              0
            </button>
          </div>
        </div>
      </div>

      <t-button block theme="danger" variant="outline" @click="clearAll">
        {{ t('filter.clear') }}
      </t-button>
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
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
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
.tone-input {
  width: 76px;
}
.tone-rail {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
}
.tone-rail :deep(.t-slider) {
  flex: 1;
  margin: 0;
  padding: 8px 0;
}
.tone-rail.hue :deep(.t-slider__rail) {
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
.tone-rail.hue :deep(.t-slider__track) {
  background: transparent;
}
.tone-rail.temp :deep(.t-slider__rail) {
  background: linear-gradient(90deg, #4b8bff, #d0d5dd, #f5a623);
}
.tone-rail.temp :deep(.t-slider__track) {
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
.tone-rail:has(.tone-reset) .tone-center {
  left: calc((100% - 28px) / 2);
}
.tone-reset {
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid var(--td-component-border);
  border-radius: 999px;
  background: var(--td-bg-color-container);
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
  line-height: 1;
  cursor: pointer;
}
.tone-reset:hover {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 40%, transparent);
}
</style>
