<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import { fabricApiKey } from '@/composables/canvasContext'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import { captureMainImageThumb } from '@/utils/mainImageThumb'
import {
  commonFilterShortcuts,
  getFilterPreset,
  presetSupportsDetails,
  scaleFilterOps,
  type FilterPreset,
} from '@/utils/filterPresets'
import { COMMON_MATTING_ACTIONS, type MattingActionDef } from '@/utils/mattingActions'
import {
  COMMON_ADJUST_ACTIONS,
  sizeForRatio,
  type CommonAdjustAction,
} from '@/utils/commonAdjustActions'
import {
  COMMON_ANNOTATE_ACTIONS,
  isCommonAnnotateLayout,
  type CommonAnnotateAction,
} from '@/utils/commonAnnotateActions'

const api = inject(fabricApiKey)
const editor = useEditorStore()
const workspace = useWorkspaceStore()
const { t } = useI18n()

const thumbUrl = ref('')
const intensity = ref(100)
const sliding = ref(false)
const busy = ref(false)
const activeMattingId = ref('')
const activeAdjustId = ref('')
const commonScrollEl = ref<HTMLElement | null>(null)

const filterShortcuts = commonFilterShortcuts()
const activePreset = computed(() => getFilterPreset(editor.activeFilterPreset))
const showDetails = computed(() => {
  if (!activePreset.value) return false
  if (!filterShortcuts.some((p) => p.id === activePreset.value?.id)) return false
  return presetSupportsDetails(activePreset.value)
})

function refreshThumb() {
  thumbUrl.value = captureMainImageThumb(api?.getMainImage())
}

function scrollActivePresetIntoView() {
  const root = commonScrollEl.value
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

function disarmCommonAnnotate() {
  if (isCommonAnnotateLayout(editor.annotateLayout)) {
    editor.setAnnotateLayout('select')
  }
}

function pickFilter(preset: FilterPreset) {
  if (preset.comingSoon || busy.value) return
  disarmCommonAnnotate()
  editor.activeFilterPreset = preset.id
  editor.activeCommonPreset = preset.id
  intensity.value = 100
  sliding.value = false
  activeMattingId.value = ''
  activeAdjustId.value = ''
  if (!preset.ops.length) {
    api?.clearFilters()
    void ensureActivePresetVisible()
    return
  }
  api?.applyFilterPreset(preset.ops)
  void ensureActivePresetVisible()
}

async function runMatting(item: MattingActionDef) {
  if (!api?.applyMatting || busy.value) return
  disarmCommonAnnotate()
  activeMattingId.value = item.id
  activeAdjustId.value = ''
  editor.activeCommonPreset = ''
  editor.activeFilterPreset = ''
  intensity.value = 100
  sliding.value = false
  busy.value = true
  const loading = MessagePlugin.loading({
    content: t('matting.processing'),
    duration: 0,
  })
  try {
    await api.bakeAnnotations?.()
    const ok = await api.applyMatting(item.action)
    if (!ok) MessagePlugin.error(t('matting.failed'))
    else refreshThumb()
  } catch {
    MessagePlugin.error(t('matting.failed'))
  } finally {
    MessagePlugin.close(loading)
    busy.value = false
  }
}

function currentDocSize() {
  const img = api?.getMainImage()
  const w = Math.max(
    1,
    Math.round(
      workspace.meta?.width ||
        (img?.width || 0) * Math.abs(img?.scaleX || 1) ||
        workspace.canvasWidth ||
        1,
    ),
  )
  const h = Math.max(
    1,
    Math.round(
      workspace.meta?.height ||
        (img?.height || 0) * Math.abs(img?.scaleY || 1) ||
        workspace.canvasHeight ||
        1,
    ),
  )
  return { width: w, height: h }
}

async function runAdjust(item: CommonAdjustAction) {
  if (!api || busy.value) return
  disarmCommonAnnotate()
  activeAdjustId.value = item.id
  activeMattingId.value = ''
  editor.activeCommonPreset = ''
  editor.activeFilterPreset = ''
  intensity.value = 100
  sliding.value = false
  busy.value = true
  try {
    await api.bakeAnnotations?.()
    if (item.kind === 'flip') {
      api.flip(item.axis)
      refreshThumb()
      return
    }
    if (item.kind === 'rotate') {
      api.rotateBy(item.deg)
      refreshThumb()
      return
    }
    const cur = currentDocSize()
    const next =
      item.kind === 'size'
        ? { width: item.width, height: item.height }
        : sizeForRatio(cur.width, cur.height, item.ratioW, item.ratioH)
    await api.resizeImage(next.width, next.height)
    refreshThumb()
  } catch {
    MessagePlugin.error(t('common.adjust.failed'))
  } finally {
    busy.value = false
  }
}

function armAnnotate(item: CommonAnnotateAction) {
  if (busy.value) return
  activeMattingId.value = ''
  activeAdjustId.value = ''
  editor.activeCommonPreset = ''
  editor.activeFilterPreset = ''
  intensity.value = 100
  sliding.value = false
  // Toggle off when clicking the same shortcut again.
  if (editor.annotateLayout === item.layout) {
    editor.setAnnotateLayout('select')
    return
  }
  editor.setAnnotateLayout(item.layout)
}

function openTool(tool: 'matting' | 'filter' | 'adjust' | 'annotate') {
  if (busy.value) return
  if (tool === 'annotate') editor.setAnnotateLayout('select')
  if (editor.activeTool === tool) return
  editor.setTool(tool)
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

function titleOf(preset: FilterPreset) {
  const name = labelOf(preset.labelKey)
  if (preset.comingSoon) return `${name}（${t('common.comingSoon')}）`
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
    if (editor.activeTool === 'common') refreshThumb()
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
  <div class="tt-submenu common-panel">
    <section class="tt-submenu-section common-section">
      <div class="section-title">
        <SvgIcon name="common" :size="18" />
        {{ t('tool.common') }}
      </div>

      <div ref="commonScrollEl" class="common-scroll">
        <div class="common-group">
          <div class="common-group-head">
            <div class="common-group-label">{{ t('tool.adjust') }}</div>
            <TtTooltip :content="t('common.more')">
              <t-button
                class="common-more-btn"
                size="small"
                variant="text"
                theme="default"
                :disabled="busy"
                @click="openTool('adjust')"
              >
                {{ t('common.more') }}
                <template #suffix><SvgIcon name="chevronRight" :size="14" /></template>
              </t-button>
            </TtTooltip>
          </div>
          <div class="common-layout-grid">
            <div
              v-for="item in COMMON_ADJUST_ACTIONS"
              :key="item.id"
              class="common-layout-cell"
            >
              <TtTooltip stretch :content="t(item.labelKey)">
                <button
                  type="button"
                  class="common-layout-btn"
                  :class="{ active: activeAdjustId === item.id, disabled: busy }"
                  :disabled="busy"
                  @click="runAdjust(item)"
                >
                  <SvgIcon :name="item.icon" :size="22" />
                  <span>{{ t(item.labelKey) }}</span>
                </button>
              </TtTooltip>
            </div>
          </div>
        </div>

        <div class="common-group">
          <div class="common-group-head">
            <div class="common-group-label">{{ t('tool.annotate') }}</div>
            <TtTooltip :content="t('common.more')">
              <t-button
                class="common-more-btn"
                size="small"
                variant="text"
                theme="default"
                :disabled="busy"
                @click="openTool('annotate')"
              >
                {{ t('common.more') }}
                <template #suffix><SvgIcon name="chevronRight" :size="14" /></template>
              </t-button>
            </TtTooltip>
          </div>
          <div class="common-layout-grid">
            <div
              v-for="item in COMMON_ANNOTATE_ACTIONS"
              :key="item.id"
              class="common-layout-cell"
            >
              <TtTooltip stretch :content="t(item.labelKey)">
                <button
                  type="button"
                  class="common-layout-btn"
                  :class="{
                    active: editor.annotateLayout === item.layout,
                    disabled: busy,
                  }"
                  :disabled="busy"
                  @click="armAnnotate(item)"
                >
                  <SvgIcon :name="item.icon" :size="22" />
                  <span>{{ t(item.labelKey) }}</span>
                </button>
              </TtTooltip>
            </div>
          </div>
        </div>

        <div class="common-group">
          <div class="common-group-head">
            <div class="common-group-label">{{ t('tool.filter') }}</div>
            <TtTooltip :content="t('common.more')">
              <t-button
                class="common-more-btn"
                size="small"
                variant="text"
                theme="default"
                :disabled="busy"
                @click="openTool('filter')"
              >
                {{ t('common.more') }}
                <template #suffix><SvgIcon name="chevronRight" :size="14" /></template>
              </t-button>
            </TtTooltip>
          </div>
          <div class="preview-grid">
            <TtTooltip
              v-for="preset in filterShortcuts"
              :key="preset.id"
              stretch
              :content="titleOf(preset)"
            >
              <button
                type="button"
                class="preview-tile"
                :data-preset-id="preset.id"
                :class="{
                  active: editor.activeFilterPreset === preset.id,
                  disabled: preset.comingSoon || busy,
                }"
                :disabled="preset.comingSoon || busy"
                @click="pickFilter(preset)"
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
            </TtTooltip>
          </div>
        </div>

        <div class="common-group">
          <div class="common-group-head">
            <div class="common-group-label">{{ t('tool.matting') }}</div>
            <TtTooltip :content="t('common.more')">
              <t-button
                class="common-more-btn"
                size="small"
                variant="text"
                theme="default"
                :disabled="busy"
                @click="openTool('matting')"
              >
                {{ t('common.more') }}
                <template #suffix><SvgIcon name="chevronRight" :size="14" /></template>
              </t-button>
            </TtTooltip>
          </div>
          <div class="common-layout-grid">
            <div
              v-for="item in COMMON_MATTING_ACTIONS"
              :key="item.id"
              class="common-layout-cell"
            >
              <TtTooltip stretch :content="t(item.hintKey ?? item.labelKey)">
                <button
                  type="button"
                  class="common-layout-btn"
                  :class="{ active: activeMattingId === item.id, disabled: busy }"
                  :disabled="busy"
                  @click="runMatting(item)"
                >
                  <SvgIcon :name="item.icon" :size="22" />
                  <span>{{ t(item.labelKey) }}</span>
                </button>
              </TtTooltip>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section v-if="showDetails" class="tt-submenu-section detail-section">
      <div class="section-title">{{ t('filter.group.detail') }}</div>
      <div class="common-group">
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
                :min="0"
                :max="100"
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
.common-panel.tt-submenu {
  flex: 1;
  min-height: 0;
  height: 100%;
  gap: var(--td-comp-margin-l);
  overflow: hidden;
}
.common-section {
  flex: 1;
  min-height: 0;
  gap: var(--td-comp-margin-l);
  overflow: hidden;
}
.common-scroll {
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
.common-scroll::-webkit-scrollbar {
  width: 6px;
}
.common-scroll::-webkit-scrollbar-thumb {
  background: var(--td-scrollbar-color);
  border-radius: 3px;
}
.common-scroll::-webkit-scrollbar-track {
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
.common-group {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  padding: 10px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.common-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.common-group-label {
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.common-more-btn {
  height: 24px !important;
  padding: 0 2px 0 6px !important;
  margin: -2px -4px -2px 0;
  color: var(--td-text-color-placeholder) !important;
}
.common-more-btn:hover:not(:disabled) {
  color: var(--tt-brand) !important;
}
.common-more-btn :deep(.t-button__text) {
  display: inline-flex;
  align-items: center;
  gap: 0;
  font: var(--td-font-body-small);
}
.common-more-btn :deep(.t-button__suffix) {
  margin-left: 0;
  display: inline-flex;
  opacity: 0.85;
}
.common-layout-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--td-comp-margin-s);
}
.common-layout-cell {
  min-width: 0;
}
.common-layout-btn {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  min-height: var(--td-comp-size-xxl);
  padding: 8px 4px;
  border: 1px solid transparent;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-container);
  color: var(--tt-text-secondary);
  font: var(--td-font-body-small);
  line-height: 1.2;
  cursor: pointer;
  overflow: hidden;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;
}
.common-layout-btn:hover:not(:disabled) {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 40%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 10%, var(--tt-panel-bg));
}
.common-layout-btn.active {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 45%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 12%, var(--tt-panel-bg));
}
.common-layout-btn.disabled,
.common-layout-btn:disabled {
  cursor: not-allowed;
  opacity: 0.45;
  color: var(--td-text-color-disabled);
}
.preview-grid {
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
