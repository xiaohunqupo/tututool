<script setup lang="ts">
import { inject, onMounted, ref, watch } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import { captureMainImageThumb } from '@/utils/mainImageThumb'
import {
  OPTIMIZE_TABS,
  optimizePresetsByTab,
  type OptimizePreset,
} from '@/utils/optimizePresets'

const api = inject(fabricApiKey)
const editor = useEditorStore()
const workspace = useWorkspaceStore()
const { t } = useI18n()

const thumbUrl = ref('')

function pickPreset(preset: OptimizePreset) {
  if (preset.disabled) return
  editor.activeOptimizePreset = preset.id
  editor.activeFilterPreset = ''
  api?.applyOptimizePreset(preset.id)
}

function labelOf(key: string) {
  return t(key as MessageKey)
}

function titleOf(preset: OptimizePreset) {
  const name = labelOf(preset.labelKey)
  if (preset.disabled) return `${name}（${t('optimize.comingSoon')}）`
  return name
}

function refreshThumb() {
  thumbUrl.value = captureMainImageThumb(api?.getMainImage())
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
</script>

<template>
  <div class="tt-submenu optimize-panel">
    <section class="tt-submenu-section optimize-section">
      <div class="section-title">
        <SvgIcon name="optimize" :size="18" />
        {{ t('tool.optimize') }}
      </div>

      <div v-for="group in OPTIMIZE_TABS" :key="group.id" class="optimize-group">
        <div class="optimize-group-label">{{ labelOf(group.labelKey) }}</div>

        <div v-if="group.id === 'text'" class="preview-grid">
          <button
            v-for="preset in optimizePresetsByTab(group.id)"
            :key="preset.id"
            type="button"
            class="preview-tile"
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
    </section>
  </div>
</template>

<style scoped>
.optimize-panel.tt-submenu {
  gap: 0;
}
.optimize-section {
  gap: var(--td-comp-margin-l);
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
</style>
