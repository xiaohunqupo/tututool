<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import { fabricApiKey } from '@/composables/canvasContext'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import { captureMainImageThumb } from '@/utils/mainImageThumb'
import {
  FILTER_CATEGORIES,
  getFilterPreset,
  presetSupportsDetails,
  presetsByCategory,
  scaleFilterOps,
  type FilterPreset,
} from '@/utils/filterPresets'

const editor = useEditorStore()
const workspace = useWorkspaceStore()
const api = inject(fabricApiKey)
const { t } = useI18n()

const thumbUrl = ref('')
const intensity = ref(100)
const sliding = ref(false)
const filterScrollEl = ref<HTMLElement | null>(null)

const activePreset = computed(() => getFilterPreset(editor.activeFilterPreset))
const showDetails = computed(() => presetSupportsDetails(activePreset.value))

function refreshThumb() {
  thumbUrl.value = captureMainImageThumb(api?.getMainImage())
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
  editor.activeOptimizePreset = ''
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
    if (editor.activeTool === 'filter') refreshThumb()
  },
)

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
        <SvgIcon name="filter" :size="18" />
        {{ t('tool.filter') }}
      </div>

      <div ref="filterScrollEl" class="filter-scroll">
        <div v-for="cat in FILTER_CATEGORIES" :key="cat.id" class="filter-group">
          <div class="filter-group-label">{{ labelOf(cat.labelKey) }}</div>
          <div class="preset-grid">
            <button
              v-for="preset in presetsByCategory(cat.id)"
              :key="preset.id"
              type="button"
              class="preset-tile"
              :data-preset-id="preset.id"
              :class="{
                active: editor.activeFilterPreset === preset.id,
                soon: preset.comingSoon,
              }"
              :title="labelOf(preset.labelKey)"
              :disabled="preset.comingSoon"
              @click="pickPreset(preset)"
            >
              <span
                class="preset-preview"
                :style="{
                  backgroundImage: thumbUrl ? `url(${thumbUrl})` : undefined,
                  filter: preset.cssPreview || 'none',
                }"
                aria-hidden="true"
              />
              <span class="preset-label">{{ labelOf(preset.labelKey) }}</span>
            </button>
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
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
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
}
.detail-rail :deep(.t-slider) {
  margin: 0;
  padding: 8px 0;
}
</style>
