<script setup lang="ts">
import { computed } from 'vue'
import {
  ChevronLeftIcon,
  RollbackIcon,
  ForwardIcon,
  DeleteIcon,
  DownloadIcon,
} from 'tdesign-icons-vue-next'
import BrandLockup from '@/components/workspace/BrandLockup.vue'
import SettingsMenu from '@/components/workspace/SettingsMenu.vue'
import { useI18n } from '@/composables/useI18n'
import { useWorkspaceStore } from '@/stores/workspace'
import { useEditorStore } from '@/stores/editor'
import type { ExportFormat } from '@/types'

defineProps<{ embedded?: boolean }>()

const emit = defineEmits<{
  back: []
  undo: []
  redo: []
  save: [format: ExportFormat]
  delete: []
}>()

const workspace = useWorkspaceStore()
const editor = useEditorStore()
const { t } = useI18n()

const saveOptions = computed(() => [
  { content: t('chrome.savePng'), value: 'image/png' as ExportFormat },
  { content: t('chrome.saveJpg'), value: 'image/jpeg' as ExportFormat },
  { content: t('chrome.saveWebp'), value: 'image/webp' as ExportFormat },
])

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function onSave(item: any) {
  const value = item?.value as ExportFormat | undefined
  if (value === 'image/png' || value === 'image/jpeg' || value === 'image/webp') {
    emit('save', value)
  }
}
</script>

<template>
  <header class="chrome">
    <div class="left">
      <BrandLockup v-if="!embedded" />
      <span v-if="!embedded" class="tt-divider" />
      <t-button class="tt-chrome-btn" variant="outline" @click="emit('back')">
        <template #icon><chevron-left-icon /></template>
        {{ t('chrome.back') }}
      </t-button>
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
      <t-dropdown :options="saveOptions" trigger="click" @click="onSave">
        <t-button class="tt-chrome-btn" theme="primary">
          <template #icon><download-icon /></template>
          {{ t('chrome.save') }}
        </t-button>
      </t-dropdown>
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
