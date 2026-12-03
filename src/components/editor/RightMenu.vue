<script setup lang="ts">
import { computed } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useI18n } from '@/composables/useI18n'
import type { EditorTool } from '@/types'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import CropPanel from '@/components/editor/panels/CropPanel.vue'
import FlipPanel from '@/components/editor/panels/FlipPanel.vue'
import RotatePanel from '@/components/editor/panels/RotatePanel.vue'
import ResizePanel from '@/components/editor/panels/ResizePanel.vue'
import DrawPanel from '@/components/editor/panels/DrawPanel.vue'
import ShapePanel from '@/components/editor/panels/ShapePanel.vue'
import IconPanel from '@/components/editor/panels/IconPanel.vue'
import TextPanel from '@/components/editor/panels/TextPanel.vue'
import MaskPanel from '@/components/editor/panels/MaskPanel.vue'
import FilterPanel from '@/components/editor/panels/FilterPanel.vue'

const editor = useEditorStore()
const { t } = useI18n()

const toolDefs: { key: Exclude<EditorTool, null>; labelKey: MessageKey; icon: ToolSvgName }[] = [
  { key: 'crop', labelKey: 'tool.crop', icon: 'crop' },
  { key: 'flip', labelKey: 'tool.flip', icon: 'flip' },
  { key: 'rotate', labelKey: 'tool.rotate', icon: 'rotate' },
  { key: 'resize', labelKey: 'tool.resize', icon: 'resize' },
  { key: 'draw', labelKey: 'tool.draw', icon: 'draw' },
  { key: 'shape', labelKey: 'tool.shape', icon: 'shape' },
  { key: 'icon', labelKey: 'tool.icon', icon: 'icon' },
  { key: 'text', labelKey: 'tool.text', icon: 'text' },
  { key: 'mask', labelKey: 'tool.mask', icon: 'mask' },
  { key: 'filter', labelKey: 'tool.filter', icon: 'filter' },
]

const tools = computed(() =>
  toolDefs.map((item) => ({ ...item, label: t(item.labelKey) })),
)

const panelTitle = computed(
  () => tools.value.find((item) => item.key === editor.activeTool)?.label || '',
)
</script>

<template>
  <aside class="right">
    <div v-if="editor.activeTool" class="panel">
      <div class="panel-head">
        <div class="panel-title">{{ panelTitle }}</div>
        <button type="button" class="close" :title="t('tool.close')" @click="editor.setTool(null)">
          ×
        </button>
      </div>
      <div class="panel-body">
        <CropPanel v-if="editor.activeTool === 'crop'" />
        <FlipPanel v-else-if="editor.activeTool === 'flip'" />
        <RotatePanel v-else-if="editor.activeTool === 'rotate'" />
        <ResizePanel v-else-if="editor.activeTool === 'resize'" />
        <DrawPanel v-else-if="editor.activeTool === 'draw'" />
        <ShapePanel v-else-if="editor.activeTool === 'shape'" />
        <IconPanel v-else-if="editor.activeTool === 'icon'" />
        <TextPanel v-else-if="editor.activeTool === 'text'" />
        <MaskPanel v-else-if="editor.activeTool === 'mask'" />
        <FilterPanel v-else-if="editor.activeTool === 'filter'" />
      </div>
    </div>
    <nav class="rail" :aria-label="t('tool.rail')">
      <button
        v-for="tool in tools"
        :key="tool.key"
        type="button"
        class="rail-item"
        :class="{ active: editor.activeTool === tool.key }"
        :title="tool.label"
        @click="editor.setTool(tool.key)"
      >
        <SvgIcon :name="tool.icon" :size="22" />
        <span>{{ tool.label }}</span>
      </button>
    </nav>
  </aside>
</template>

<style scoped>
.right {
  display: flex;
  height: 100%;
  border-left: 1px solid var(--tt-border);
  background: var(--tt-chrome-bg);
  flex-shrink: 0;
}
.rail {
  width: 64px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 6px;
  overflow: auto;
  background: var(--tt-chrome-bg);
}
.rail-item {
  border: 0;
  background: transparent;
  color: var(--tt-text-secondary);
  border-radius: 10px;
  padding: 10px 4px;
  cursor: pointer;
  font-size: 11px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  transition:
    color 0.15s ease,
    background 0.15s ease;
}
.rail-item:hover {
  color: var(--tt-text);
  background: var(--td-bg-color-container-hover);
}
.rail-item.active {
  color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 14%, transparent);
}
.panel {
  width: var(--tt-right-panel);
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--tt-border);
  background: var(--tt-chrome-bg);
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 14px 8px;
  border-bottom: 1px solid var(--tt-border);
}
.panel-title {
  font-weight: 600;
  font-size: 14px;
}
.close {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--tt-text-secondary);
  cursor: pointer;
  font-size: 18px;
  line-height: 1;
}
.close:hover {
  background: var(--td-bg-color-container-hover);
  color: var(--tt-text);
}
.panel-body {
  padding: 14px;
  overflow: auto;
  flex: 1;
}
</style>
