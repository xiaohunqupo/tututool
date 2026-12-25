<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import { fabricApiKey } from '@/composables/canvasContext'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import PdfEditScopeSeg from '@/components/convert/PdfEditScopeSeg.vue'
import { previewUrlForPreset } from '@/utils/filterPreviewSamples'
import {
  FILTER_CATEGORIES,
  getFilterPreset,
  isOriginalFilterPreset,
  presetSupportsDetails,
  presetsByCategory,
  scaleFilterOps,
  type FilterPreset,
} from '@/utils/filterPresets'
import { buildMarks, snapEnabled, snapToMarks, watchSnapModifier } from '@/utils/snapModifier'
import { isComposeMode } from '@/types'

const editor = useEditorStore()
const workspace = useWorkspaceStore()
const api = inject(fabricApiKey)
const { t } = useI18n()
const isCompose = computed(() => isComposeMode(workspace.mode))

const INTENSITY_MIN = 0
const INTENSITY_MAX = 100
const INTENSITY_MARK_STEP = 10
const INTENSITY_SNAP = 2
const intensityMarks = buildMarks(INTENSITY_MIN, INTENSITY_MAX, INTENSITY_MARK_STEP)

const intensity = ref(100)
const sliding = ref(false)
const filterScrollEl = ref<HTMLElement | null>(null)

const activePreset = computed(() => getFilterPreset(editor.activeFilterPreset))
const showDetails = computed(() => presetSupportsDetails(activePreset.value))

function previewStyle(presetId: string) {
  const url = previewUrlForPreset(presetId)
  return url ? { backgroundImage: `url(${url})` } : undefined
}

/** All category「原图」tiles share clear-filter state. */
function isPresetActive(preset: FilterPreset) {
  if (isOriginalFilterPreset(preset)) {
    const cur = getFilterPreset(editor.activeFilterPreset)
    return !editor.activeFilterPreset || isOriginalFilterPreset(cur)
  }
  return editor.activeFilterPreset === preset.id
}

function scrollActivePresetIntoView() {
  const root = filterScrollEl.value
  if (!root) return
  const id = editor.activeFilterPreset
  if (!id) return
  const tile = root.querySelector<HTMLElement>(`[data-preset-id="${CSS.escape(id)}"]`)
  if (!tile) return
  tile.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}

async function ensureActivePresetVisible() {
  await nextTick()
  requestAnimationFrame(() => {
    requestAnimationFrame(scrollActivePresetIntoView)
  })
}

function applyActive(history: boolean) {
  const preset = activePreset.value
  if (!preset || preset.comingSoon) return
  const ops =
    preset.ops.length > 0
      ? scaleFilterOps(preset.ops, intensity.value / 100)
      : []
  api?.applyFilterPreset(ops, { history })
}

function pickPreset(preset: FilterPreset) {
  if (preset.comingSoon) return
  editor.activeFilterPreset = preset.id
  editor.activeCommonPreset = ''
  intensity.value = 100
  sliding.value = false
  if (!preset.ops.length) {
    api?.clearFilters()
    void ensureActivePresetVisible()
    return
  }
  api?.applyFilterPreset(preset.ops)
  void ensureActivePresetVisible()
}

function intensityToPercent(ui: number) {
  const clamped = Math.min(INTENSITY_MAX, Math.max(INTENSITY_MIN, ui))
  return ((clamped - INTENSITY_MIN) / (INTENSITY_MAX - INTENSITY_MIN)) * 100
}

function intensityFromClientX(el: HTMLElement, clientX: number) {
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return intensity.value
  const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  return INTENSITY_MIN + pct * (INTENSITY_MAX - INTENSITY_MIN)
}

function applyLiveIntensity(raw: number, enableSnap: boolean) {
  const snapped = enableSnap ? snapToMarks(raw, intensityMarks, INTENSITY_SNAP) : Math.round(raw)
  const next = Math.max(INTENSITY_MIN, Math.min(INTENSITY_MAX, Math.round(snapped)))
  if (sliding.value && intensity.value === next) return
  sliding.value = true
  intensity.value = next
  applyActive(false)
}

function commitIntensityGesture() {
  if (!sliding.value) return
  sliding.value = false
  api?.commitFilters()
}

function onIntensityRailPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  const el = e.currentTarget as HTMLElement
  e.preventDefault()
  el.setPointerCapture(e.pointerId)

  let lastX = e.clientX
  let pendingSnap = snapEnabled(e)
  applyLiveIntensity(intensityFromClientX(el, lastX), pendingSnap)

  let moveRaf = 0
  let pendingX: number | null = null

  const applyAt = (x: number, enableSnap: boolean) => {
    applyLiveIntensity(intensityFromClientX(el, x), enableSnap)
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
    commitIntensityGesture()
  }
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
}

function onIntensityNumber(value: unknown) {
  if (value === null || value === undefined || value === '') {
    intensity.value = 100
    applyActive(true)
    sliding.value = false
    return
  }
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return
  intensity.value = Math.max(INTENSITY_MIN, Math.min(INTENSITY_MAX, Math.round(n)))
  applyActive(true)
  sliding.value = false
}

function resetIntensity() {
  intensity.value = 100
  applyActive(true)
  sliding.value = false
}

function labelOf(key: string) {
  return t(key as MessageKey)
}

watch(
  () => editor.activeFilterPreset,
  (id) => {
    if (!presetSupportsDetails(getFilterPreset(id))) {
      intensity.value = 100
      sliding.value = false
    }
  },
)

watch(showDetails, (visible, wasVisible) => {
  if (visible && !wasVisible) void ensureActivePresetVisible()
})
</script>

<template>
  <div class="tt-submenu filter-panel">
    <section class="tt-submenu-section filter-section">
      <div class="section-title">
        <span class="section-title-main">
          <SvgIcon name="filter" :size="18" />
          {{ t('tool.filter') }}
        </span>
        <PdfEditScopeSeg v-if="isCompose" />
      </div>

      <div ref="filterScrollEl" class="filter-scroll">
        <div v-for="cat in FILTER_CATEGORIES" :key="cat.id" class="filter-group">
          <div class="filter-group-label">{{ labelOf(cat.labelKey) }}</div>
          <div class="preset-grid">
            <TtTooltip
              v-for="preset in presetsByCategory(cat.id)"
              :key="preset.id"
              stretch
            >
              <template #content>
                <div class="tt-hint tt-hint--filter">
                  <div class="tt-hint-art">
                    <span
                      class="filter-tip-preview"
                      :style="previewStyle(preset.id)"
                      aria-hidden="true"
                    />
                  </div>
                  <p>
                    {{
                      preset.comingSoon
                        ? `${labelOf(preset.labelKey)}（${t('common.comingSoon')}）`
                        : labelOf(preset.labelKey)
                    }}
                  </p>
                </div>
              </template>
              <button
                type="button"
                class="preset-tile"
                :data-preset-id="preset.id"
                :class="{
                  active: isPresetActive(preset),
                  soon: preset.comingSoon,
                }"
                :disabled="preset.comingSoon"
                @click="pickPreset(preset)"
              >
                <span
                  class="preset-preview"
                  :style="previewStyle(preset.id)"
                  aria-hidden="true"
                />
                <span class="preset-label">{{ labelOf(preset.labelKey) }}</span>
              </button>
            </TtTooltip>
          </div>
        </div>
      </div>
    </section>

    <section v-if="showDetails" class="tt-submenu-section detail-section">
      <div class="section-title">{{ t('filter.group.detail') }}</div>
      <div class="filter-group">
        <div class="detail-row">
          <div class="detail-head">
            <span>{{ t('filter.intensity') }}</span>
            <TtTooltip :content="t('filter.resetSlider')">
              <t-input-number
                class="detail-input"
                size="small"
                theme="normal"
                align="center"
                :model-value="intensity"
                :min="INTENSITY_MIN"
                :max="INTENSITY_MAX"
                :step="1"
                :decimal-places="0"
                :input-props="{ clearable: true }"
                @change="onIntensityNumber"
                @dblclick="resetIntensity"
              />
            </TtTooltip>
          </div>
          <div
            class="detail-rail"
            role="slider"
            tabindex="0"
            :aria-valuemin="INTENSITY_MIN"
            :aria-valuemax="INTENSITY_MAX"
            :aria-valuenow="intensity"
            :aria-label="t('filter.intensity')"
            @pointerdown="onIntensityRailPointerDown"
          >
            <div class="detail-rail-track" />
            <div class="detail-rail-fill" :style="{ width: `${intensityToPercent(intensity)}%` }" />
            <span
              v-for="mark in intensityMarks"
              :key="mark"
              class="detail-rail-mark"
              :style="{ left: `${intensityToPercent(mark)}%` }"
            />
            <span class="detail-rail-thumb" :style="{ left: `${intensityToPercent(intensity)}%` }" />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.filter-panel.tt-submenu {
  flex: 1;
  min-height: 0;
  height: 100%;
  gap: var(--td-comp-margin-l);
  overflow: hidden;
}
.filter-section {
  flex: 1;
  min-height: 0;
  gap: var(--td-comp-margin-l);
  overflow: hidden;
}
.filter-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-l);
  padding-right: 2px;
  scrollbar-width: thin;
  scrollbar-color: var(--td-scrollbar-color) transparent;
}
.filter-scroll::-webkit-scrollbar {
  width: 6px;
}
.filter-scroll::-webkit-scrollbar-thumb {
  background: var(--td-scrollbar-color);
  border-radius: 3px;
}
.filter-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.detail-section {
  flex-shrink: 0;
  gap: var(--td-comp-margin-m);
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
.filter-group {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  padding: 10px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.filter-group-label {
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.preset-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.preset-tile {
  width: 100%;
  position: relative;
  display: block;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 10px;
  overflow: hidden;
  background: var(--td-bg-color-container);
  cursor: pointer;
  aspect-ratio: 1;
}
.preset-tile:hover {
  border-color: color-mix(in srgb, var(--tt-brand) 35%, transparent);
}
.preset-tile.active {
  border-color: var(--tt-brand);
}
.preset-tile.soon {
  cursor: default;
  opacity: 0.72;
}
.preset-tile.soon:hover {
  border-color: transparent;
}
.preset-preview {
  display: block;
  width: 100%;
  height: 100%;
  background-color: #2a2a2a;
  background-size: cover;
  background-position: center;
}
.preset-label {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 14px 4px 5px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.72));
  color: #fff;
  font: var(--td-font-mark-small);
  line-height: 1.2;
  text-align: center;
  pointer-events: none;
  word-break: break-all;
}
.detail-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.detail-input {
  width: 88px;
}
.detail-rail {
  position: relative;
  height: calc(var(--td-comp-paddingTB-xs) * 2 + var(--td-size-2));
  touch-action: none;
  cursor: pointer;
  user-select: none;
}
.detail-rail-track,
.detail-rail-fill {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: var(--td-size-2);
  border-radius: var(--td-radius-round);
  transform: translateY(-50%);
  background: var(--td-bg-color-component);
}
.detail-rail-fill {
  right: auto;
  background: var(--td-brand-color);
  pointer-events: none;
}
.detail-rail-mark {
  position: absolute;
  top: 50%;
  width: 1px;
  height: var(--td-size-3);
  background: color-mix(in srgb, var(--td-text-color-secondary) 45%, transparent);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.detail-rail-thumb {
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
