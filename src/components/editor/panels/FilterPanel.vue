<script setup lang="ts">
import { inject, onMounted, ref, watch } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import { fabricApiKey } from '@/composables/canvasContext'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import { captureMainImageThumb } from '@/utils/mainImageThumb'
import {
  FILTER_CATEGORIES,
  presetsByCategory,
  type FilterPreset,
} from '@/utils/filterPresets'

const editor = useEditorStore()
const workspace = useWorkspaceStore()
const api = inject(fabricApiKey)
const { t } = useI18n()

const thumbUrl = ref('')

function refreshThumb() {
  thumbUrl.value = captureMainImageThumb(api?.getMainImage())
}

function pickPreset(preset: FilterPreset) {
  if (preset.comingSoon) return
  editor.activeFilterPreset = preset.id
  editor.activeOptimizePreset = ''
  if (!preset.ops.length) {
    api?.clearFilters()
    return
  }
  api?.applyFilterPreset(preset.ops)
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
</script>

<template>
  <div class="tt-submenu filter-panel">
    <section class="tt-submenu-section filter-section">
      <div class="section-title">
        <SvgIcon name="filter" :size="18" />
        {{ t('tool.filter') }}
      </div>

      <div v-for="cat in FILTER_CATEGORIES" :key="cat.id" class="filter-group">
        <div class="filter-group-label">{{ labelOf(cat.labelKey) }}</div>
        <div class="preset-grid">
          <button
            v-for="preset in presetsByCategory(cat.id)"
            :key="preset.id"
            type="button"
            class="preset-tile"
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
    </section>
  </div>
</template>

<style scoped>
.filter-panel.tt-submenu {
  gap: 0;
}
.filter-section {
  gap: var(--td-comp-margin-l);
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
</style>
