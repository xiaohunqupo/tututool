<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ZoomInIcon,
  ZoomOutIcon,
  FullscreenIcon,
  Fullscreen1Icon,
  RemoveIcon,
} from 'tdesign-icons-vue-next'
import { useWorkspaceStore } from '@/stores/workspace'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import { formatBytes } from '@/composables/useImageIO'
import { useI18n } from '@/composables/useI18n'
import type { ViewScaleMode } from '@/types'
import ZoomSelect from '@/components/workspace/ZoomSelect.vue'
import TtTooltip from '@/components/TtTooltip.vue'

const emit = defineEmits<{
  'zoom-in': []
  'zoom-out': []
  fit: []
  fullscreen: []
  'zoom-to': [zoom: number]
}>()

const workspace = useWorkspaceStore()
const pdf = usePdfConvertStore()
const { t } = useI18n()

const isPdf = computed(() => workspace.mode === 'pdf')
const pageDrafting = ref(false)
const pageInput = ref('1')

const sizeText = computed(() => {
  if (!workspace.meta) return '—'
  return `${workspace.meta.width}×${workspace.meta.height}`
})

const bytesText = computed(() => (workspace.meta ? formatBytes(workspace.meta.size) : '—'))

/** Display-only scale mode sits beside zoom; hide during crop (panel owns result scale). */
const showViewScaleMode = computed(
  () => !isPdf.value && workspace.hasImage && !workspace.cropping,
)

const currentPage = computed(() => {
  if (!pdf.outputPageCount) return 0
  return Math.min(pdf.outputPageCount, Math.max(1, pdf.outputPageIndex + 1))
})

const canPrev = computed(() => currentPage.value > 1)
const canNext = computed(
  () => currentPage.value > 0 && currentPage.value < pdf.outputPageCount,
)
const freeStitch = computed(() => isPdf.value && pdf.stitchMode === 'free')
const canRemoveFreeSheet = computed(() => freeStitch.value && pdf.outputPageCount > 0)

const zoomEnabled = computed(() =>
  isPdf.value ? pdf.outputPageCount > 0 : workspace.hasImage,
)

watch(currentPage, (page) => {
  if (!pageDrafting.value) pageInput.value = page > 0 ? String(page) : ''
})

function pickViewScaleMode(mode: string | number | boolean | ViewScaleMode) {
  const next = (typeof mode === 'string' ? mode : workspace.viewScaleMode) as ViewScaleMode
  if (next !== 'smooth' && next !== 'nearest') return
  workspace.setViewScaleMode(next)
}

function goToPage(page: number) {
  if (!pdf.outputPageCount) return
  const next = Math.min(pdf.outputPageCount, Math.max(1, Math.round(page)))
  pdf.setOutputPageIndex(next - 1)
}

function prevPage() {
  if (canPrev.value) goToPage(currentPage.value - 1)
}

function nextPage() {
  if (canNext.value) goToPage(currentPage.value + 1)
}

function onPageFocus() {
  if (!pdf.outputPageCount) return
  pageDrafting.value = true
  pageInput.value = String(currentPage.value)
}

function commitPageInput() {
  pageDrafting.value = false
  if (!pdf.outputPageCount) {
    pageInput.value = ''
    return
  }
  const n = Number(String(pageInput.value).trim())
  if (!Number.isFinite(n)) {
    pageInput.value = String(currentPage.value)
    return
  }
  goToPage(n)
  pageInput.value = String(currentPage.value)
}

function onPageBlur() {
  commitPageInput()
}

function onPageKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    commitPageInput()
    ;(e.target as HTMLInputElement).blur()
  } else if (e.key === 'Escape') {
    pageDrafting.value = false
    pageInput.value = String(currentPage.value)
    ;(e.target as HTMLInputElement).blur()
  }
}
</script>

<template>
  <footer class="status" :class="{ pdf: isPdf }">
    <div class="left">
      <template v-if="!isPdf">
        <span class="chip">{{ sizeText }}</span>
        <span class="sep">·</span>
        <span class="chip">{{ bytesText }}</span>
      </template>
    </div>
    <div v-if="isPdf" class="center">
      <template v-if="freeStitch">
        <t-tooltip :content="t('convert.pdf.addOutputPageBefore')">
          <t-button
            variant="text"
            shape="square"
            size="small"
            :aria-label="t('convert.pdf.addOutputPageBefore')"
            @click="pdf.insertFreeSheet('before')"
          >
            <template #icon><arrow-up-icon /></template>
          </t-button>
        </t-tooltip>
        <t-tooltip :content="t('convert.pdf.addOutputPageAfter')">
          <t-button
            variant="text"
            shape="square"
            size="small"
            :aria-label="t('convert.pdf.addOutputPageAfter')"
            @click="pdf.insertFreeSheet('after')"
          >
            <template #icon><arrow-down-icon /></template>
          </t-button>
        </t-tooltip>
        <t-tooltip :content="t('convert.pdf.removeOutputPage')">
          <t-button
            variant="text"
            shape="square"
            size="small"
            :disabled="!canRemoveFreeSheet"
            :aria-label="t('convert.pdf.removeOutputPage')"
            @click="pdf.removeFreeSheet()"
          >
            <template #icon><remove-icon /></template>
          </t-button>
        </t-tooltip>
        <span class="page-actions-sep" />
      </template>
      <t-tooltip :content="t('convert.pdf.prevPage')">
        <t-button
          variant="text"
          shape="square"
          size="small"
          :disabled="!canPrev"
          @click="prevPage"
        >
          <template #icon><chevron-left-icon /></template>
        </t-button>
      </t-tooltip>
      <div class="page-field" :class="{ disabled: !pdf.outputPageCount }">
        <input
          class="page-input"
          :value="pageInput"
          :disabled="!pdf.outputPageCount"
          inputmode="numeric"
          :aria-label="t('convert.pdf.currentPage')"
          @focus="onPageFocus"
          @blur="onPageBlur"
          @keydown="onPageKeydown"
          @input="pageInput = ($event.target as HTMLInputElement).value"
        />
        <span class="page-sep">/</span>
        <span class="page-total">{{ pdf.outputPageCount || 0 }}</span>
      </div>
      <t-tooltip :content="t('convert.pdf.nextPage')">
        <t-button
          variant="text"
          shape="square"
          size="small"
          :disabled="!canNext"
          @click="nextPage"
        >
          <template #icon><chevron-right-icon /></template>
        </t-button>
      </t-tooltip>
    </div>
    <div class="right">
      <t-radio-group
        v-if="showViewScaleMode"
        class="view-scale-seg"
        size="small"
        variant="default-filled"
        :model-value="workspace.viewScaleMode"
        :disabled="!workspace.hasImage"
        @change="pickViewScaleMode"
      >
        <t-radio-button value="smooth">
          <TtTooltip :content="t('view.scaleSmoothHint')">
            <span>{{ t('view.scaleSmooth') }}</span>
          </TtTooltip>
        </t-radio-button>
        <t-radio-button value="nearest">
          <TtTooltip :content="t('view.scaleNearestHint')">
            <span>{{ t('view.scaleNearest') }}</span>
          </TtTooltip>
        </t-radio-button>
      </t-radio-group>
      <t-tooltip :content="t('zoom.out')">
        <t-button
          variant="text"
          shape="square"
          size="small"
          :disabled="!zoomEnabled"
          @click="emit('zoom-out')"
        >
          <template #icon><zoom-out-icon /></template>
        </t-button>
      </t-tooltip>
      <ZoomSelect
        :disabled="!zoomEnabled"
        @change="(z) => emit('zoom-to', z)"
        @fit="emit('fit')"
      />
      <t-tooltip :content="t('zoom.in')">
        <t-button
          variant="text"
          shape="square"
          size="small"
          :disabled="!zoomEnabled"
          @click="emit('zoom-in')"
        >
          <template #icon><zoom-in-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('zoom.fit')">
        <t-button
          variant="text"
          shape="square"
          size="small"
          :disabled="!zoomEnabled"
          @click="emit('fit')"
        >
          <template #icon><fullscreen1-icon /></template>
        </t-button>
      </t-tooltip>
      <t-tooltip :content="t('zoom.fullscreen')">
        <t-button variant="text" shape="square" size="small" @click="emit('fullscreen')">
          <template #icon><fullscreen-icon /></template>
        </t-button>
      </t-tooltip>
    </div>
  </footer>
</template>

<style scoped>
.status {
  height: var(--tt-status-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  border-top: 1px solid var(--tt-border);
  background: var(--tt-chrome-bg);
  color: var(--tt-text-secondary);
  font-size: 12px;
  flex-shrink: 0;
}
.status.pdf {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 8px;
}
.left,
.center,
.right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.center {
  justify-content: center;
}
.right {
  justify-content: flex-end;
}
.sep {
  opacity: 0.5;
}
.chip {
  font-variant-numeric: tabular-nums;
}
.view-scale-seg {
  flex: 0 0 auto;
  width: auto !important;
  max-width: 100%;
  display: inline-flex !important;
  margin-right: 2px;
}
.view-scale-seg :deep(.t-radio-button) {
  flex: 0 0 auto;
  min-width: 0;
  padding-inline: 8px;
  justify-content: center;
}
.view-scale-seg :deep(.t-radio-button__label) {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  font-size: 12px;
}
.page-actions-sep {
  width: 1px;
  height: 16px;
  margin: 0 2px;
  background: var(--tt-border);
  flex-shrink: 0;
}
.page-field {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--tt-border);
  border-radius: 6px;
  background: var(--tt-workspace-bg);
  font-variant-numeric: tabular-nums;
}
.page-field.disabled {
  opacity: 0.55;
}
.page-input {
  width: 36px;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--tt-text);
  font: inherit;
  text-align: center;
}
.page-sep {
  opacity: 0.55;
}
.page-total {
  min-width: 1.5em;
  text-align: center;
}
</style>
