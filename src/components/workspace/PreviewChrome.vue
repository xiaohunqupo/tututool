<script setup lang="ts">
import {
  EditIcon,
  PrintIcon,
  SwapIcon,
  ChartIcon,
  FileCopyIcon,
  DeleteIcon,
  FolderOpenIcon,
} from 'tdesign-icons-vue-next'
import AboutMenu from '@/components/workspace/AboutMenu.vue'
import BrandLockup from '@/components/workspace/BrandLockup.vue'
import SettingsMenu from '@/components/workspace/SettingsMenu.vue'
import { useI18n } from '@/composables/useI18n'
import { useWorkspaceStore } from '@/stores/workspace'

defineProps<{ embedded?: boolean }>()

const emit = defineEmits<{
  edit: []
  print: []
  convert: []
  compress: []
  copy: []
  remove: []
  open: []
}>()

const workspace = useWorkspaceStore()
const { t } = useI18n()
</script>

<template>
  <header class="chrome">
    <div class="left">
      <BrandLockup v-if="!embedded" />
      <span v-if="!embedded" class="tt-divider" />
      <t-button
        class="tt-chrome-btn"
        theme="primary"
        size="medium"
        :disabled="!workspace.hasImage"
        @click="emit('edit')"
      >
        <template #icon><edit-icon /></template>
        {{ t('chrome.edit') }}
      </t-button>
      <span class="tt-divider" />
      <t-tooltip :content="t('chrome.print')">
        <t-button
          variant="text"
          shape="square"
          :disabled="!workspace.hasImage"
          @click="emit('print')"
        >
          <template #icon><print-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('chrome.convert')">
        <t-button
          variant="text"
          shape="square"
          :disabled="!workspace.hasImage"
          @click="emit('convert')"
        >
          <template #icon><swap-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('chrome.compress')">
        <t-button
          variant="text"
          shape="square"
          :disabled="!workspace.hasImage"
          @click="emit('compress')"
        >
          <template #icon><chart-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('chrome.copy')">
        <t-button
          variant="text"
          shape="square"
          :disabled="!workspace.hasImage"
          @click="emit('copy')"
        >
          <template #icon><file-copy-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('chrome.remove')">
        <t-button
          variant="text"
          shape="square"
          :disabled="!workspace.hasImage"
          @click="emit('remove')"
        >
          <template #icon><delete-icon /></template>
        </t-button>
      </t-tooltip>
      <span class="tt-divider" />
      <t-button class="tt-chrome-btn" variant="outline" @click="emit('open')">
        <template #icon><folder-open-icon /></template>
        {{ t('chrome.open') }}
      </t-button>
    </div>
    <div class="center" :title="workspace.fileName || undefined">{{ workspace.fileName }}</div>
    <div class="right">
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
