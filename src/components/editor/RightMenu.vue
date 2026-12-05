<script setup lang="ts">
import { computed } from 'vue'
import { CloseIcon } from 'tdesign-icons-vue-next'
import { useEditorStore } from '@/stores/editor'
import { useI18n } from '@/composables/useI18n'
import type { EditorTool } from '@/types'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import AdjustPanel from '@/components/editor/panels/AdjustPanel.vue'
import DrawPanel from '@/components/editor/panels/DrawPanel.vue'
import ShapePanel from '@/components/editor/panels/ShapePanel.vue'
import IconPanel from '@/components/editor/panels/IconPanel.vue'
import TextPanel from '@/components/editor/panels/TextPanel.vue'
import MaskPanel from '@/components/editor/panels/MaskPanel.vue'
import FilterPanel from '@/components/editor/panels/FilterPanel.vue'

const editor = useEditorStore()
const { t } = useI18n()

const toolDefs: { key: Exclude<EditorTool, null>; labelKey: MessageKey; icon: ToolSvgName }[] = [
  { key: 'adjust', labelKey: 'tool.adjust', icon: 'adjust' },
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
      <div v-if="editor.activeTool !== 'adjust'" class="panel-head">
        <div class="panel-title">{{ panelTitle }}</div>
        <t-button
          variant="text"
          shape="square"
          size="small"
          :title="t('tool.close')"
          :aria-label="t('tool.close')"
          @click="editor.setTool(null)"
        >
          <template #icon><close-icon /></template>
        </t-button>
      </div>
      <div class="panel-body">
        <AdjustPanel v-if="editor.activeTool === 'adjust'" />
        <DrawPanel v-else-if="editor.activeTool === 'draw'" />
        <ShapePanel v-else-if="editor.activeTool === 'shape'" />
        <IconPanel v-else-if="editor.activeTool === 'icon'" />
        <TextPanel v-else-if="editor.activeTool === 'text'" />
        <MaskPanel v-else-if="editor.activeTool === 'mask'" />
        <FilterPanel v-else-if="editor.activeTool === 'filter'" />
      </div>
    </div>
    <nav class="rail" :aria-label="t('tool.rail')">
      <t-button
        v-for="tool in tools"
        :key="tool.key"
        class="rail-item"
        variant="text"
        :theme="editor.activeTool === tool.key ? 'primary' : 'default'"
        :title="tool.label"
        @click="editor.setTool(tool.key)"
      >
        <span class="rail-inner">
          <SvgIcon :name="tool.icon" :size="28" />
          <span>{{ tool.label }}</span>
        </span>
      </t-button>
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
  width: 76px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 6px;
  overflow: auto;
  background: var(--tt-chrome-bg);
}
.rail-item {
  height: auto !important;
  padding: 10px 4px !important;
  border-radius: var(--td-radius-large) !important;
}
.rail-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  font: var(--td-font-body-large);
  line-height: 1.2;
  white-space: normal;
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
  padding: var(--td-comp-paddingTB-m) var(--td-comp-paddingLR-l) var(--td-comp-paddingTB-s);
  border-bottom: 1px solid var(--td-component-border);
}
.panel-title {
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
}
.panel-body {
  padding: var(--td-comp-paddingTB-l) var(--td-comp-paddingLR-l);
  overflow: auto;
  flex: 1;
}
</style>
