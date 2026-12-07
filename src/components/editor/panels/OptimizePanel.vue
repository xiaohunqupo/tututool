<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import {
  OPTIMIZE_TABS,
  optimizePresetsByTab,
  type OptimizePreset,
  type OptimizeTab,
} from '@/utils/optimizePresets'

const api = inject(fabricApiKey)
const editor = useEditorStore()
const workspace = useWorkspaceStore()
const { t } = useI18n()

const thumbUrl = ref('')
const PREVIEW_SIZE = 160

const tab = computed(() => editor.optimizeTab)
const presets = computed(() => optimizePresetsByTab(tab.value))
const isText = computed(() => tab.value === 'text')

function pickTab(next: OptimizeTab) {
  editor.setOptimizeTab(next)
}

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

function sourceElement(img: NonNullable<ReturnType<NonNullable<typeof api>['getMainImage']>>) {
  const original = (img as { _originalElement?: CanvasImageSource })._originalElement
  if (original) return original
  return img.getElement() as CanvasImageSource
}

function elementSize(el: CanvasImageSource) {
  if (el instanceof HTMLImageElement) {
    return {
      w: el.naturalWidth || el.width,
      h: el.naturalHeight || el.height,
    }
  }
  if (el instanceof HTMLCanvasElement || el instanceof ImageBitmap) {
    return { w: el.width, h: el.height }
  }
  if (el instanceof HTMLVideoElement) {
    return { w: el.videoWidth || el.width, h: el.videoHeight || el.height }
  }
  const anyEl = el as { width?: number; height?: number }
  return { w: Number(anyEl.width) || 0, h: Number(anyEl.height) || 0 }
}

function refreshThumb() {
  const img = api?.getMainImage()
  if (!img) {
    thumbUrl.value = ''
    return
  }
  try {
    const el = sourceElement(img)
    if (!el) {
      thumbUrl.value = ''
      return
    }
    const { w: srcW, h: srcH } = elementSize(el)
    if (!srcW || !srcH) {
      thumbUrl.value = ''
      return
    }
    const scale = Math.min(1, PREVIEW_SIZE / Math.max(srcW, srcH))
    const w = Math.max(1, Math.round(srcW * scale))
    const h = Math.max(1, Math.round(srcH * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      thumbUrl.value = ''
      return
    }
    ctx.drawImage(el as CanvasImageSource, 0, 0, w, h)
    thumbUrl.value = canvas.toDataURL('image/jpeg', 0.85)
  } catch {
    thumbUrl.value = ''
  }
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
    <div class="tab-bar" role="tablist" :aria-label="t('tool.optimize')">
      <button
        v-for="item in OPTIMIZE_TABS"
        :key="item.id"
        type="button"
        role="tab"
        class="tab-btn"
        :class="{ active: tab === item.id }"
        :aria-selected="tab === item.id"
        @click="pickTab(item.id)"
      >
        {{ labelOf(item.labelKey) }}
      </button>
    </div>

    <div v-if="isText" class="preview-grid">
      <button
        v-for="preset in presets"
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
        v-for="preset in presets"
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
</template>

<style scoped>
.optimize-panel.tt-submenu {
  gap: var(--td-comp-margin-l);
}
.tab-bar {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.tab-btn {
  min-height: 34px;
  padding: 6px 8px;
  border: 0;
  border-radius: calc(var(--td-radius-large) - 2px);
  background: transparent;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-medium);
  cursor: pointer;
}
.tab-btn:hover {
  color: var(--tt-text);
}
.tab-btn.active {
  color: var(--td-text-color-primary);
  background: var(--td-bg-color-container);
  box-shadow: 0 0 0 1px var(--td-component-border);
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
  background: var(--td-bg-color-secondarycontainer);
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
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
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
