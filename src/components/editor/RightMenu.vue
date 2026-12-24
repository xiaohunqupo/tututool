<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import { panelApplyKey } from '@/composables/canvasContext'
import { isComposeMode, type EditorTool } from '@/types'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import AdjustPanel from '@/components/editor/panels/AdjustPanel.vue'
import AnnotatePanel from '@/components/editor/panels/AnnotatePanel.vue'
import TonePanel from '@/components/editor/panels/TonePanel.vue'
import FilterPanel from '@/components/editor/panels/FilterPanel.vue'
import CommonPanel from '@/components/editor/panels/CommonPanel.vue'
import MattingPanel from '@/components/editor/panels/MattingPanel.vue'
import PdfLayoutPanel from '@/components/editor/panels/PdfLayoutPanel.vue'

const editor = useEditorStore()
const workspace = useWorkspaceStore()
const { t } = useI18n()
const applyPanel = inject(panelApplyKey, null)
const applyBusy = ref(false)

const editToolDefs: {
  key: Exclude<EditorTool, null>
  labelKey: MessageKey
  hintKey: MessageKey
  icon: ToolSvgName
}[] = [
  { key: 'common', labelKey: 'tool.common', hintKey: 'tool.common.hint', icon: 'common' },
  { key: 'adjust', labelKey: 'tool.adjust', hintKey: 'tool.adjust.hint', icon: 'adjust' },
  { key: 'annotate', labelKey: 'tool.annotate', hintKey: 'tool.annotate.hint', icon: 'annotate' },
  { key: 'filter', labelKey: 'tool.filter', hintKey: 'tool.filter.hint', icon: 'filter' },
  { key: 'tone', labelKey: 'tool.tone', hintKey: 'tool.tone.hint', icon: 'tone' },
  { key: 'matting', labelKey: 'tool.matting', hintKey: 'tool.matting.hint', icon: 'matting' },
]

const pdfToolDefs: {
  key: Exclude<EditorTool, null>
  labelKey: MessageKey
  hintKey: MessageKey
  icon: ToolSvgName
}[] = [
  {
    key: 'pdfLayout',
    labelKey: 'tool.pdfLayout',
    hintKey: 'tool.pdfLayout.hint',
    icon: 'pdfLayout',
  },
  { key: 'annotate', labelKey: 'tool.annotate', hintKey: 'tool.annotate.hint', icon: 'annotate' },
  { key: 'filter', labelKey: 'tool.filter', hintKey: 'tool.filter.hint', icon: 'filter' },
  { key: 'tone', labelKey: 'tool.tone', hintKey: 'tool.tone.hint', icon: 'tone' },
]

const tools = computed(() => {
  const defs = isComposeMode(workspace.mode) ? pdfToolDefs : editToolDefs
  return defs.map((item) => ({
    ...item,
    label: t(item.labelKey),
    hint: t(item.hintKey),
  }))
})

async function onApply() {
  if (!applyPanel || applyBusy.value) return
  applyBusy.value = true
  try {
    await applyPanel()
  } finally {
    applyBusy.value = false
  }
}
</script>

<template>
  <aside class="right">
    <div v-if="editor.activeTool" class="panel">
      <div class="panel-hd">
        <TtTooltip :content="t('tool.apply.hint')">
          <t-button
            class="panel-apply"
            size="small"
            theme="primary"
            variant="text"
            :loading="applyBusy"
            @click="onApply"
          >
            <template #icon><SvgIcon name="apply" :size="16" /></template>
            {{ t('tool.apply') }}
          </t-button>
        </TtTooltip>
      </div>
      <div class="panel-body" @contextmenu.prevent>
        <PdfLayoutPanel v-if="editor.activeTool === 'pdfLayout'" />
        <AdjustPanel v-else-if="editor.activeTool === 'adjust'" />
        <AnnotatePanel v-else-if="editor.activeTool === 'annotate'" />
        <TonePanel v-else-if="editor.activeTool === 'tone'" />
        <FilterPanel v-else-if="editor.activeTool === 'filter'" />
        <CommonPanel v-else-if="editor.activeTool === 'common'" />
        <MattingPanel v-else-if="editor.activeTool === 'matting'" />
      </div>
    </div>
    <nav class="rail" :aria-label="t('tool.rail')">
      <TtTooltip v-for="tool in tools" :key="tool.key" stretch :content="tool.hint">
        <t-button
          class="rail-item"
          variant="text"
          :theme="editor.activeTool === tool.key ? 'primary' : 'default'"
          @click="editor.setTool(tool.key)"
        >
          <span class="rail-inner">
            <SvgIcon :name="tool.icon" :size="28" />
            <span>{{ tool.label }}</span>
          </span>
        </t-button>
      </TtTooltip>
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
.panel-hd {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 10px var(--td-comp-paddingLR-l) 0;
  flex-shrink: 0;
}
.panel-apply {
  flex-shrink: 0;
}
.panel-body {
  display: flex;
  flex-direction: column;
  padding: var(--td-comp-paddingTB-l) var(--td-comp-paddingLR-l);
  overflow: auto;
  flex: 1;
  min-height: 0;
  scrollbar-width: thin;
  scrollbar-color: var(--td-scrollbar-color) transparent;
}
.panel-body::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.panel-body::-webkit-scrollbar-thumb {
  background: var(--td-scrollbar-color);
  border-radius: 3px;
}
.panel-body::-webkit-scrollbar-thumb:hover {
  background: var(--td-scrollbar-hover-color);
}
.panel-body::-webkit-scrollbar-track {
  background: transparent;
}
</style>
