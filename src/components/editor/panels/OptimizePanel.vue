<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import { captureMainImageThumb } from '@/utils/mainImageThumb'
import { scaleFilterOps } from '@/utils/filterPresets'
import {
  OPTIMIZE_TABS,
  getOptimizePreset,
  optimizePresetsByTab,
  optimizeSupportsDetails,
  type OptimizePreset,
} from '@/utils/optimizePresets'

const api = inject(fabricApiKey)
const editor = useEditorStore()
const workspace = useWorkspaceStore()
const { t } = useI18n()

const thumbUrl = ref('')
const intensity = ref(100)
const sliding = ref(false)
const optimizeScrollEl = ref<HTMLElement | null>(null)

const activePreset = computed(() => getOptimizePreset(editor.activeOptimizePreset))
const showDetails = computed(() => optimizeSupportsDetails(activePreset.value))

function refreshThumb() {
  thumbUrl.value = captureMainImageThumb(api?.getMainImage())
}

function scrollActivePresetIntoView() {
  const root = optimizeScrollEl.value
  if (!root) return
  const id = editor.activeOptimizePreset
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
  if (!preset || preset.disabled) return
  const ops =
    preset.ops.length > 0
      ? scaleFilterOps(preset.ops, intensity.value / 100)
      : []
  api?.applyFilterPreset(ops, { history })
}

function pickPreset(preset: OptimizePreset) {
  if (preset.disabled) return
  editor.activeOptimizePreset = preset.id
  editor.activeFilterPreset = ''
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

function onIntensityInput(value: unknown) {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return
  sliding.value = true
  intensity.value = Math.round(n)
  applyActive(false)
}

function onIntensityCommit() {
  if (!sliding.value) return
  sliding.value = false
  api?.commitFilters()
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
  intensity.value = Math.round(n)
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

function titleOf(preset: OptimizePreset) {
  const name = labelOf(preset.labelKey)
  if (preset.disabled) return `${name}（${t('optimize.comingSoon')}）`
  return name
}

onMounted(refreshThumb)

watch(
  () =>
    [
      workspace.objectUrl,
      workspace.meta?.width,
      workspace.meta?.height,
      workspace.canvasWidth,
      workspace.canvasHeight,
      editor.activeTool,
    ] as const,
  () => {
    if (editor.activeTool === 'optimize') refreshThumb()
  },
)

watch(
  () => editor.activeOptimizePreset,
  (id) => {
    if (!optimizeSupportsDetails(getOptimizePreset(id))) {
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
  <div class="tt-submenu optimize-panel">
    <section class="tt-submenu-section optimize-section">
      <div class="section-title">
        <SvgIcon name="optimize" :size="18" />
        {{ t('tool.optimize') }}
      </div>

      <div ref="optimizeScrollEl" class="optimize-scroll">
        <div v-for="group in OPTIMIZE_TABS" :key="group.id" class="optimize-group">
          <div class="optimize-group-label">{{ labelOf(group.labelKey) }}</div>

          <div v-if="group.id === 'text'" class="preview-grid">
            <button
              v-for="preset in optimizePresetsByTab(group.id)"
              :key="preset.id"
              type="button"
              class="preview-tile"
              :data-preset-id="preset.id"
              :class="{
                active: editor.activeOptimizePreset === preset.id,
                disabled: preset.disabled,
              }"
              :title="titleOf(preset)"
              :disabled="preset.disabled"
              @click="pickPreset(preset)"
            >
              <span
                class="preview-media"
                :style="{
                  backgroundImage: thumbUrl ? `url(${thumbUrl})` : undefined,
                  filter: preset.cssPreview || 'none',
                }"
                aria-hidden="true"
              />
              <span class="preview-label">{{ labelOf(preset.labelKey) }}</span>
            </button>
          </div>

          <div v-else class="action-grid">
            <button
              v-for="preset in optimizePresetsByTab(group.id)"
              :key="preset.id"
              type="button"
              class="action-tile"
              :data-preset-id="preset.id"
              :class="{
                active: editor.activeOptimizePreset === preset.id,
                disabled: preset.disabled,
              }"
              :title="titleOf(preset)"
              :disabled="preset.disabled"
              @click="pickPreset(preset)"
            >
              <SvgIcon v-if="preset.icon" :name="preset.icon" :size="28" />
              <span>{{ labelOf(preset.labelKey) }}</span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <section v-if="showDetails" class="tt-submenu-section detail-section">
      <div class="section-title">{{ t('filter.group.detail') }}</div>
      <div class="optimize-group">
        <div class="detail-row">
          <div class="detail-head">
            <span>{{ t('filter.intensity') }}</span>
            <t-input-number
              class="detail-input"
              size="small"
              theme="normal"
              align="center"
              :model-value="intensity"
              :min="0"
              :max="100"
              :step="1"
              :decimal-places="0"
              :input-props="{ clearable: true }"
              :title="t('filter.resetSlider')"
              @change="onIntensityNumber"
              @dblclick="resetIntensity"
            />
          </div>
          <div
            class="detail-rail"
            @pointerup="onIntensityCommit"
            @pointercancel="onIntensityCommit"
            @lostpointercapture="onIntensityCommit"
          >
            <t-slider
              :model-value="intensity"
              :min="0"
              :max="100"
              :step="1"
              @change="onIntensityInput"
              @mouseup="onIntensityCommit"
              @touchend="onIntensityCommit"
            />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.optimize-panel.tt-submenu {
  flex: 1;
  min-height: 0;
  height: 100%;
  gap: var(--td-comp-margin-l);
  overflow: hidden;
}
.optimize-section {
  flex: 1;
  min-height: 0;
  gap: var(--td-comp-margin-l);
  overflow: hidden;
}
.optimize-scroll {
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
.optimize-scroll::-webkit-scrollbar {
  width: 6px;
}
.optimize-scroll::-webkit-scrollbar-thumb {
  background: var(--td-scrollbar-color);
  border-radius: 3px;
}
.optimize-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.detail-section {
  flex-shrink: 0;
  gap: var(--td-comp-margin-m);
}
.section-title {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
}
.optimize-group {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  padding: 10px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.optimize-group-label {
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.preview-grid,
.action-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.preview-tile {
  position: relative;
  display: block;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 12px;
  overflow: hidden;
  background: var(--td-bg-color-container);
  cursor: pointer;
  aspect-ratio: 1;
}
.preview-tile:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--tt-brand) 35%, transparent);
}
.preview-tile.active {
  border-color: var(--tt-brand);
}
.preview-tile.disabled,
.preview-tile:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.preview-media {
  display: block;
  width: 100%;
  height: 100%;
  background-color: #2a2a2a;
  background-size: cover;
  background-position: center;
}
.preview-label {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16px 6px 8px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.72));
  color: #fff;
  font: var(--td-font-mark-small);
  line-height: 1.25;
  text-align: center;
  pointer-events: none;
}
.action-tile {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 88px;
  padding: 14px 10px;
  border: 1px solid transparent;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-container);
  color: var(--td-text-color-primary);
  font: var(--td-font-body-small);
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;
}
.action-tile:hover:not(:disabled) {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 40%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 10%, var(--tt-panel-bg));
}
.action-tile.active {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 45%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 12%, var(--tt-panel-bg));
}
.action-tile.disabled,
.action-tile:disabled {
  cursor: not-allowed;
  opacity: 0.45;
  color: var(--td-text-color-disabled);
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
}
.detail-rail :deep(.t-slider) {
  margin: 0;
  padding: 8px 0;
}
</style>
