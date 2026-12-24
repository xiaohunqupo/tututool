<script setup lang="ts">
import { computed, h, type Component } from 'vue'
import {
  ChevronLeftIcon,
  RollbackIcon,
  ForwardIcon,
  DeleteIcon,
  DownloadIcon,
  SaveIcon,
  FileImageIcon,
  ImageIcon,
  Image1Icon,
  ImageCarouselIcon,
  AiImageIcon,
  File1Icon,
  FileIconIcon,
} from 'tdesign-icons-vue-next'
import AboutMenu from '@/components/workspace/AboutMenu.vue'
import BrandLockup from '@/components/workspace/BrandLockup.vue'
import SettingsMenu from '@/components/workspace/SettingsMenu.vue'
import { useI18n } from '@/composables/useI18n'
import { useWorkspaceStore } from '@/stores/workspace'
import { useEditorStore } from '@/stores/editor'
import type { ExportFormat } from '@/types'
import { EXPORT_FORMAT_OPTIONS, isExportFormat } from '@/composables/useImageIO'

defineProps<{ embedded?: boolean }>()

const emit = defineEmits<{
  back: []
  undo: []
  redo: []
  save: []
  export: [format: ExportFormat]
  delete: []
}>()

const workspace = useWorkspaceStore()
const editor = useEditorStore()
const { t } = useI18n()

const FORMAT_ICONS: Record<ExportFormat, Component> = {
  'image/png': FileImageIcon,
  'image/jpeg': Image1Icon,
  'image/webp': ImageIcon,
  'image/avif': AiImageIcon,
  'image/gif': ImageCarouselIcon,
  'image/apng': ImageCarouselIcon,
  'image/bmp': File1Icon,
  'image/tiff': FileImageIcon,
  'image/x-icon': FileIconIcon,
}

const exportOptions = computed(() =>
  EXPORT_FORMAT_OPTIONS.map((opt) => ({
    content: opt.label,
    value: opt.mime,
    prefixIcon: () => h(FORMAT_ICONS[opt.mime], { size: '16px' }),
  })),
)

function onExport(item: any) {
  const value = item?.value as string | undefined
  if (value && isExportFormat(value)) emit('export', value)
}
</script>

<template>
  <header class="chrome">
    <div class="left">
      <BrandLockup v-if="!embedded" />
      <span v-if="!embedded" class="tt-divider" />
      <t-tooltip :content="t('chrome.back.hint')">
        <t-button class="tt-chrome-btn" variant="outline" @click="emit('back')">
          <template #icon><chevron-left-icon /></template>
          {{ t('chrome.back') }}
        </t-button>
      </t-tooltip>
      <span class="tt-divider" />
      <t-tooltip :content="t('chrome.undo')">
        <t-button variant="text" shape="square" :disabled="!editor.canUndo" @click="emit('undo')">
          <template #icon><rollback-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('chrome.redo')">
        <t-button variant="text" shape="square" :disabled="!editor.canRedo" @click="emit('redo')">
          <template #icon><forward-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('chrome.deleteSelection')">
        <t-button variant="text" shape="square" @click="emit('delete')">
          <template #icon><delete-icon /></template>
        </t-button>
      </t-tooltip>
    </div>
    <div class="center" :title="workspace.fileName">
      {{ workspace.fileName || t('chrome.editing') }}
    </div>
    <div class="right">
      <t-tooltip :content="t('chrome.save.hint')">
        <t-button class="tt-chrome-btn" theme="primary" @click="emit('save')">
          <template #icon><save-icon /></template>
          {{ t('chrome.save') }}
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('chrome.export.hint')">
        <t-dropdown :options="exportOptions" trigger="click" @click="onExport">
          <t-button class="tt-chrome-btn" variant="outline">
            <template #icon><download-icon /></template>
            {{ t('chrome.export') }}
          </t-button>
        </t-dropdown>
      </t-tooltip>
      <AboutMenu />
      <SettingsMenu />
    </div>
  </header>
</template>

<style scoped>
.chrome {
  height: var(--tt-chrome-height);
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding: 0 14px;
  border-bottom: 1px solid var(--tt-border);
  background: var(--tt-chrome-bg);
  flex-shrink: 0;
  gap: 8px;
}
.left,
.right {
  display: flex;
  align-items: center;
  gap: 2px;
}
.right {
  justify-content: flex-end;
  gap: 8px;
}
.center {
  max-width: 360px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: center;
  font-size: 13px;
  color: var(--tt-text-secondary);
}
</style>
