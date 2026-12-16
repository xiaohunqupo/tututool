<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeftIcon, ClearIcon, DownloadIcon } from 'tdesign-icons-vue-next'
import AboutMenu from '@/components/workspace/AboutMenu.vue'
import BrandLockup from '@/components/workspace/BrandLockup.vue'
import SettingsMenu from '@/components/workspace/SettingsMenu.vue'
import { useI18n } from '@/composables/useI18n'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import type { MessageKey } from '@/i18n/messages'

const props = withDefaults(
  defineProps<{
    embedded?: boolean
    /** Which compose export chrome to show. */
    kind?: 'pdf' | 'word' | 'ppt'
  }>(),
  { kind: 'pdf' },
)

const emit = defineEmits<{
  back: []
  reset: []
  export: []
}>()

const pdf = usePdfConvertStore()
const { t } = useI18n()

const titleKey = computed<MessageKey>(() => {
  if (props.kind === 'ppt') return 'convert.menu.ppt'
  if (props.kind === 'word') return 'convert.menu.word'
  return 'convert.menu.pdf'
})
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
      <t-button
        class="tt-chrome-btn"
        variant="outline"
        :disabled="pdf.busy"
        @click="emit('reset')"
      >
        <template #icon><clear-icon /></template>
        {{ t('convert.pdf.clearWorkspace') }}
      </t-button>
    </div>
    <div class="center">{{ t(titleKey) }}</div>
    <div class="right">
      <t-button
        class="tt-chrome-btn"
        theme="primary"
        :loading="pdf.busy"
        :disabled="!pdf.pageCount || pdf.busy"
        @click="emit('export')"
      >
        <template #icon><download-icon /></template>
        {{ t('convert.pdf.export') }}
      </t-button>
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
.left {
  gap: 8px;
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
