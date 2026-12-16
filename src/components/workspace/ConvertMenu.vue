<script setup lang="ts">
import { ref, watch, type Component } from 'vue'
import {
  CertificateIcon,
  FileExcelIcon,
  FilePdfIcon,
  FilePowerpointIcon,
  FileWordIcon,
  ScanIcon,
  SwapIcon,
  TextIcon,
} from 'tdesign-icons-vue-next'
import { useI18n } from '@/composables/useI18n'
import type { MessageKey } from '@/i18n/messages'

export type BrowseConvertAction =
  | 'pdf'
  | 'excel'
  | 'word'
  | 'ppt'
  | 'text'
  | 'format'
  | 'card'
  | 'scan'

const props = defineProps<{ disabled?: boolean }>()

const emit = defineEmits<{
  select: [action: BrowseConvertAction]
}>()

const { t } = useI18n()
const visible = ref(false)

const items: {
  id: BrowseConvertAction
  label: MessageKey
  hint: MessageKey
  icon: Component
}[] = [
  { id: 'pdf', label: 'convert.menu.pdf', hint: 'convert.menu.pdf.hint', icon: FilePdfIcon },
  { id: 'word', label: 'convert.menu.word', hint: 'convert.menu.word.hint', icon: FileWordIcon },
  { id: 'ppt', label: 'convert.menu.ppt', hint: 'convert.menu.ppt.hint', icon: FilePowerpointIcon },
  { id: 'excel', label: 'convert.menu.excel', hint: 'convert.menu.excel.hint', icon: FileExcelIcon },
  { id: 'text', label: 'convert.menu.text', hint: 'convert.menu.text.hint', icon: TextIcon },
  { id: 'format', label: 'convert.menu.format', hint: 'convert.menu.format.hint', icon: SwapIcon },
  { id: 'card', label: 'convert.menu.card', hint: 'convert.menu.card.hint', icon: CertificateIcon },
  { id: 'scan', label: 'convert.menu.scan', hint: 'convert.menu.scan.hint', icon: ScanIcon },
]

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) visible.value = false
  },
)

function pick(id: BrowseConvertAction) {
  visible.value = false
  emit('select', id)
}
</script>

<template>
  <t-popup
    v-model:visible="visible"
    trigger="click"
    placement="bottom-left"
    :disabled="disabled"
    :overlay-inner-style="{ padding: '0', borderRadius: '12px' }"
  >
    <t-tooltip :content="t('chrome.convert.hint')">
      <t-button
        class="tt-chrome-btn"
        variant="text"
        :disabled="disabled"
        aria-haspopup="menu"
        :aria-expanded="visible"
      >
        <template #icon><swap-icon /></template>
        {{ t('chrome.convert') }}
      </t-button>
    </t-tooltip>
    <template #content>
      <div class="menu" role="menu" :aria-label="t('chrome.convert')">
        <t-tooltip
          v-for="item in items"
          :key="item.id"
          :content="t(item.hint)"
          placement="right"
        >
          <button
            type="button"
            class="item"
            role="menuitem"
            @click="pick(item.id)"
          >
            <component :is="item.icon" size="18px" />
            <span>{{ t(item.label) }}</span>
          </button>
        </t-tooltip>
      </div>
    </template>
  </t-popup>
</template>

<style scoped>
.menu {
  min-width: 176px;
  padding: 6px;
  background: var(--tt-chrome-bg);
  border: 1px solid var(--tt-border);
  border-radius: 12px;
  box-shadow: 0 12px 32px color-mix(in srgb, #000 18%, transparent);
}
.menu :deep(.t-popup__reference) {
  display: block;
  width: 100%;
}
.item {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  gap: 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--tt-text);
  font: inherit;
  font-size: 14px;
  line-height: 1;
  text-align: left;
  cursor: pointer;
}
.item:hover,
.item:focus-visible {
  background: var(--td-bg-color-container-hover);
  outline: none;
}
</style>
