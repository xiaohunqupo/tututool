<script setup lang="ts">
import { inject } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useI18n } from '@/composables/useI18n'
import { fabricApiKey } from '@/composables/canvasContext'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import {
  FILTER_CATEGORIES,
  presetsByCategory,
  type FilterPreset,
} from '@/utils/filterPresets'

const editor = useEditorStore()
const api = inject(fabricApiKey)
const { t } = useI18n()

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
</script>

<template>
  <div class="tt-submenu filter-panel">
    <section
      v-for="cat in FILTER_CATEGORIES"
      :key="cat.id"
      class="tt-submenu-section filter-cat"
    >
      <div class="section-title">
        <SvgIcon name="filter" :size="18" />
        {{ labelOf(cat.labelKey) }}
      </div>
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
            :style="{ filter: preset.cssPreview }"
            aria-hidden="true"
          />
          <span class="preset-label">{{ labelOf(preset.labelKey) }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.filter-panel.tt-submenu {
  gap: 0;
}
.section-title {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
}
.filter-cat + .filter-cat {
  margin-top: var(--td-comp-margin-xxl);
  padding-top: var(--td-comp-margin-xxl);
  border-top: 1px solid var(--td-component-border);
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
  background: transparent;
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
  background:
    radial-gradient(ellipse 55% 40% at 30% 28%, #ffe8c8 0%, transparent 70%),
    radial-gradient(ellipse 50% 45% at 72% 35%, #9ad0ff 0%, transparent 65%),
    linear-gradient(160deg, #6db3f2 0%, #7bc67e 42%, #e8c07a 72%, #d9896c 100%);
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
