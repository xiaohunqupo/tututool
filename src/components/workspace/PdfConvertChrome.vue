<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue'
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ClearIcon,
  DownloadIcon,
  FilePdfIcon,
  FilePowerpointIcon,
  FileWordIcon,
} from 'tdesign-icons-vue-next'
import AboutMenu from '@/components/workspace/AboutMenu.vue'
import BrandLockup from '@/components/workspace/BrandLockup.vue'
import SettingsMenu from '@/components/workspace/SettingsMenu.vue'
import { useI18n } from '@/composables/useI18n'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import type { MessageKey } from '@/i18n/messages'

export type ComposeChromeKind = 'pdf' | 'word' | 'ppt'

const props = withDefaults(
  defineProps<{
    embedded?: boolean
    /** Which compose export chrome to show. */
    kind?: ComposeChromeKind
  }>(),
  { kind: 'pdf' },
)

const emit = defineEmits<{
  back: []
  reset: []
  export: []
  /** Switch among PDF / Word / PPT without clearing the workspace. */
  switch: [kind: ComposeChromeKind]
}>()

const pdf = usePdfConvertStore()
const { t } = useI18n()
const switchVisible = ref(false)

const kinds: { id: ComposeChromeKind; label: MessageKey; icon: Component }[] = [
  { id: 'pdf', label: 'convert.menu.pdf', icon: FilePdfIcon },
  { id: 'word', label: 'convert.menu.word', icon: FileWordIcon },
  { id: 'ppt', label: 'convert.menu.ppt', icon: FilePowerpointIcon },
]

const titleKey = computed<MessageKey>(() => {
  if (props.kind === 'ppt') return 'convert.menu.ppt'
  if (props.kind === 'word') return 'convert.menu.word'
  return 'convert.menu.pdf'
})

const currentIcon = computed(() => {
  if (props.kind === 'ppt') return FilePowerpointIcon
  if (props.kind === 'word') return FileWordIcon
  return FilePdfIcon
})

watch(
  () => pdf.busy,
  (busy) => {
    if (busy) switchVisible.value = false
  },
)

function pickKind(id: ComposeChromeKind) {
  switchVisible.value = false
  if (id === props.kind) return
  emit('switch', id)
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
      <t-tooltip :content="t('chrome.switchCompose.hint')">
        <t-popup
          v-model:visible="switchVisible"
          trigger="click"
          placement="bottom-left"
          :disabled="pdf.busy"
          :overlay-inner-style="{ padding: '0', borderRadius: '12px' }"
        >
          <t-button
            class="tt-chrome-btn kind-btn"
            variant="outline"
            :disabled="pdf.busy"
            aria-haspopup="menu"
            :aria-expanded="switchVisible"
          >
            <template #icon>
              <component :is="currentIcon" />
            </template>
            {{ t(titleKey) }}
            <template #suffix>
              <chevron-down-icon />
            </template>
          </t-button>
          <template #content>
            <div class="kind-menu" role="menu" :aria-label="t(titleKey)">
              <t-tooltip
                v-for="item in kinds"
                :key="item.id"
                :content="t(`${item.label}.hint` as MessageKey)"
                placement="right"
              >
                <button
                  type="button"
                  class="kind-item"
                  :class="{ active: item.id === kind }"
                  role="menuitem"
                  :aria-current="item.id === kind ? 'true' : undefined"
                  @click="pickKind(item.id)"
                >
                  <component :is="item.icon" size="18px" />
                  <span>{{ t(item.label) }}</span>
                </button>
              </t-tooltip>
            </div>
          </template>
        </t-popup>
      </t-tooltip>
      <t-tooltip :content="t('chrome.resetWorkspace.hint')">
        <t-button
          class="tt-chrome-btn"
          variant="outline"
          :disabled="pdf.busy"
          @click="emit('reset')"
        >
          <template #icon><clear-icon /></template>
          {{ t('convert.pdf.clearWorkspace') }}
        </t-button>
      </t-tooltip>
    </div>
    <div class="center">{{ t(titleKey) }}</div>
    <div class="right">
      <t-tooltip :content="t('convert.pdf.export.hint')">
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
.kind-menu {
  min-width: 176px;
  padding: 6px;
  background: var(--tt-chrome-bg);
  border: 1px solid var(--tt-border);
  border-radius: 12px;
  box-shadow: 0 12px 32px color-mix(in srgb, #000 18%, transparent);
}
.kind-menu :deep(.t-popup__reference) {
  display: block;
  width: 100%;
}
.kind-item {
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
.kind-item:hover,
.kind-item:focus-visible {
  background: var(--td-bg-color-container-hover);
  outline: none;
}
.kind-item.active {
  background: var(--td-bg-color-container-hover);
  color: var(--td-brand-color);
}
</style>
