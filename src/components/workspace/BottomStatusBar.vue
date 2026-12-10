<script setup lang="ts">
import { computed } from 'vue'
import { ZoomInIcon, ZoomOutIcon, FullscreenIcon, Fullscreen1Icon } from 'tdesign-icons-vue-next'
import { useWorkspaceStore } from '@/stores/workspace'
import { formatBytes } from '@/composables/useImageIO'
import { useI18n } from '@/composables/useI18n'
import type { ViewScaleMode } from '@/types'
import ZoomSelect from '@/components/workspace/ZoomSelect.vue'
import TtTooltip from '@/components/TtTooltip.vue'

const emit = defineEmits<{
  'zoom-in': []
  'zoom-out': []
  fit: []
  fullscreen: []
  'zoom-to': [zoom: number]
}>()

const workspace = useWorkspaceStore()
const { t } = useI18n()

const sizeText = computed(() => {
  if (!workspace.meta) return '—'
  return `${workspace.meta.width}×${workspace.meta.height}`
})

const bytesText = computed(() => (workspace.meta ? formatBytes(workspace.meta.size) : '—'))

/** Display-only scale mode sits beside zoom; hide during crop (panel owns result scale). */
const showViewScaleMode = computed(() => workspace.hasImage && !workspace.cropping)

function pickViewScaleMode(mode: string | number | boolean | ViewScaleMode) {
  const next = (typeof mode === 'string' ? mode : workspace.viewScaleMode) as ViewScaleMode
  if (next !== 'smooth' && next !== 'nearest') return
  workspace.setViewScaleMode(next)
}
</script>

<template>
  <footer class="status">
    <div class="left">
      <span class="chip">{{ sizeText }}</span>
      <span class="sep">·</span>
      <span class="chip">{{ bytesText }}</span>
    </div>
    <div class="right">
      <t-radio-group
        v-if="showViewScaleMode"
        class="view-scale-seg"
        size="small"
        variant="default-filled"
        :model-value="workspace.viewScaleMode"
        :disabled="!workspace.hasImage"
        @change="pickViewScaleMode"
      >
        <t-radio-button value="smooth">
          <TtTooltip :content="t('view.scaleSmoothHint')">
            <span>{{ t('view.scaleSmooth') }}</span>
          </TtTooltip>
        </t-radio-button>
        <t-radio-button value="nearest">
          <TtTooltip :content="t('view.scaleNearestHint')">
            <span>{{ t('view.scaleNearest') }}</span>
          </TtTooltip>
        </t-radio-button>
      </t-radio-group>
      <t-tooltip :content="t('zoom.out')">
        <t-button
          variant="text"
          shape="square"
          size="small"
          :disabled="!workspace.hasImage"
          @click="emit('zoom-out')"
        >
          <template #icon><zoom-out-icon /></template>
        </t-button>
      </t-tooltip>
      <ZoomSelect
        :disabled="!workspace.hasImage"
        @change="(z) => emit('zoom-to', z)"
        @fit="emit('fit')"
      />
      <t-tooltip :content="t('zoom.in')">
        <t-button
          variant="text"
          shape="square"
          size="small"
          :disabled="!workspace.hasImage"
          @click="emit('zoom-in')"
        >
          <template #icon><zoom-in-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('zoom.fit')">
        <t-button
          variant="text"
          shape="square"
          size="small"
          :disabled="!workspace.hasImage"
          @click="emit('fit')"
        >
          <template #icon><fullscreen1-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('zoom.fullscreen')">
        <t-button variant="text" shape="square" size="small" @click="emit('fullscreen')">
          <template #icon><fullscreen-icon /></template>
        </t-button>
      </t-tooltip>
    </div>
  </footer>
</template>

<style scoped>
.status {
  height: var(--tt-status-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  border-top: 1px solid var(--tt-border);
  background: var(--tt-chrome-bg);
  color: var(--tt-text-secondary);
  font-size: 12px;
  flex-shrink: 0;
}
.left,
.right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sep {
  opacity: 0.5;
}
.chip {
  font-variant-numeric: tabular-nums;
}
.view-scale-seg {
  flex: 0 0 auto;
  width: auto !important;
  max-width: 100%;
  display: inline-flex !important;
  margin-right: 2px;
}
.view-scale-seg :deep(.t-radio-button) {
  flex: 0 0 auto;
  min-width: 0;
  padding-inline: 8px;
  justify-content: center;
}
.view-scale-seg :deep(.t-radio-button__label) {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  font-size: 12px;
}
</style>
