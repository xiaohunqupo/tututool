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
import AnnotatePanel from '@/components/editor/panels/AnnotatePanel.vue'
import MaskPanel from '@/components/editor/panels/MaskPanel.vue'
import TonePanel from '@/components/editor/panels/TonePanel.vue'
import FilterPanel from '@/components/editor/panels/FilterPanel.vue'
import OptimizePanel from '@/components/editor/panels/OptimizePanel.vue'

const editor = useEditorStore()
const { t } = useI18n()

const toolDefs: { key: Exclude<EditorTool, null>; labelKey: MessageKey; icon: ToolSvgName }[] = [
  { key: 'adjust', labelKey: 'tool.adjust', icon: 'adjust' },
  { key: 'annotate', labelKey: 'tool.annotate', icon: 'annotate' },
  { key: 'mask', labelKey: 'tool.mask', icon: 'mask' },
  { key: 'tone', labelKey: 'tool.tone', icon: 'tone' },
  { key: 'filter', labelKey: 'tool.filter', icon: 'filter' },
  { key: 'optimize', labelKey: 'tool.optimize', icon: 'optimize' },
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
      <div
        v-if="editor.activeTool !== 'adjust' && editor.activeTool !== 'annotate'"
        class="panel-head"
      >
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
        <AnnotatePanel v-else-if="editor.activeTool === 'annotate'" />
        <MaskPanel v-else-if="editor.activeTool === 'mask'" />
        <TonePanel v-else-if="editor.activeTool === 'tone'" />
        <FilterPanel v-else-if="editor.activeTool === 'filter'" />
        <OptimizePanel v-else-if="editor.activeTool === 'optimize'" />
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
