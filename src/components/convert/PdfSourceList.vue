<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import {
  CloudUploadIcon,
  DeleteIcon,
  OrderAscendingIcon,
  OrderDescendingIcon,
} from 'tdesign-icons-vue-next'
import { MessagePlugin } from 'tdesign-vue-next'
import PdfImportDialog from '@/components/convert/PdfImportDialog.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import { useI18n } from '@/composables/useI18n'
import { OPEN_ACCEPT } from '@/composables/useImageIO'
import { usePdfConvertStore, type PdfPageSortMode } from '@/stores/pdfConvert'
import { isOpenableImageFile } from '@/utils/imageFormats'
import type { MessageKey } from '@/i18n/messages'

const emit = defineEmits<{
  empty: []
  /** Fired when the live compose sheet may need a refresh. */
  compose: []
}>()

const pdf = usePdfConvertStore()
const { t } = useI18n()
const fileInput = ref<HTMLInputElement | null>(null)
const dropActive = ref(false)
const listBody = ref<HTMLElement | null>(null)

const importVisible = ref(false)
const importProgress = ref(0)
const importStatus = ref('')
const importDetail = ref('')
const importRunning = ref(false)
let importAbort = false
const dragFromIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)

const pageCountLabel = computed(() =>
  t('convert.pdf.sourceCount').replace('{n}', String(pdf.pageCount)),
)

const sortDisabled = computed(() => !pdf.pageCount || importRunning.value)

const sortPopupProps = {
  attach: 'body',
  zIndex: 5600,
} as const

const sortLabelKey: Record<PdfPageSortMode, MessageKey> = {
  custom: 'convert.pdf.sortCustom',
  name: 'convert.pdf.sortName',
  nameDesc: 'convert.pdf.sortNameDesc',
}

const sortLabel = computed(() => t(sortLabelKey[pdf.sortMode]))
const sortDescending = computed(() => pdf.sortMode === 'nameDesc')

function requestComposeIfNeeded(beforeSig: string) {
  const afterSig = pdf.currentSheetSignature()
  if (afterSig !== beforeSig) emit('compose')
}

async function importFiles(files: FileList | File[] | null) {
  if (!files?.length || importRunning.value) return
  // Snapshot immediately — FileList from <input> is cleared when value is reset.
  const queue = Array.from(files).filter(isOpenableImageFile)
  if (!queue.length) {
    MessagePlugin.warning(t('convert.pdf.noValidImage'))
    return
  }

  importRunning.value = true
  importAbort = false
  const beforeSig = pdf.currentSheetSignature()
  const showDialog = queue.length > 1
  if (showDialog) {
    importProgress.value = 0
    importStatus.value = t('convert.pdf.importDialog.preparing')
    importDetail.value = ''
    importVisible.value = true
  }
  pdf.setComposeSuspended(true)

  let added = 0
  try {
    for (let i = 0; i < queue.length; i++) {
      if (importAbort) break
      const file = queue[i]
      if (showDialog) {
        importStatus.value = t('convert.pdf.importDialog.adding')
          .replace('{current}', String(i + 1))
          .replace('{total}', String(queue.length))
        importDetail.value = file.name
        importProgress.value = Math.round((i / queue.length) * 100)
        await nextTick()
      }
      try {
        const page = await pdf.addFromBlob(file, file.name)
        if (pdf.stitchMode === 'free') {
          // Batch / multi-add: append as its own page so the viewed page stays put.
          if (queue.length > 1) pdf.appendFreeSheetWithSource(page.id)
          else pdf.addSourceToCurrentSheet(page.id)
        } else {
          pdf.setActiveSourceId(page.id)
        }
        added += 1
      } catch (e) {
        MessagePlugin.error(e instanceof Error ? e.message : t('convert.pdf.addFailed'))
      }
      if (showDialog) {
        importProgress.value = Math.round(((i + 1) / queue.length) * 100)
      }
    }
  } finally {
    // Keep name sorts consistent after append; leave custom order as appended.
    if (added && (pdf.sortMode === 'name' || pdf.sortMode === 'nameDesc')) {
      pdf.sortPages(pdf.sortMode)
    }
    pdf.setComposeSuspended(false)
    importRunning.value = false
    importVisible.value = false
    importAbort = false
    if (!added && !importAbort) MessagePlugin.warning(t('convert.pdf.noValidImage'))
    requestComposeIfNeeded(beforeSig)
    await nextTick()
    if (added && listBody.value) {
      listBody.value.scrollTop = listBody.value.scrollHeight
    }
  }
}

function cancelImport() {
  if (!importRunning.value) {
    importVisible.value = false
    return
  }
  importAbort = true
  importStatus.value = t('convert.pdf.importDialog.cancelling')
  importDetail.value = ''
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  void importFiles(input.files)
  input.value = ''
}

function onDragEnter(e: DragEvent) {
  e.preventDefault()
  dropActive.value = true
}

function onDragOver(e: DragEvent) {
  e.preventDefault()
  dropActive.value = true
}

function onDragLeave(e: DragEvent) {
  const target = e.currentTarget as HTMLElement
  const related = e.relatedTarget as Node | null
  if (related && target.contains(related)) return
  dropActive.value = false
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  dropActive.value = false
  void importFiles(e.dataTransfer?.files ?? null)
}

function pickFiles() {
  fileInput.value?.click()
}

function applySort(mode: string | number | undefined) {
  const value = String(mode ?? '')
  if (value !== 'custom' && value !== 'name' && value !== 'nameDesc') return
  const beforeSig = pdf.currentSheetSignature()
  pdf.sortPages(value)
  requestComposeIfNeeded(beforeSig)
}

function isActiveSort(mode: PdfPageSortMode) {
  return pdf.sortMode === mode
}

function onRowDragStart(index: number, e: DragEvent) {
  if (importRunning.value || pdf.pageCount < 2) {
    e.preventDefault()
    return
  }
  dragFromIndex.value = index
  dragOverIndex.value = index
  e.dataTransfer?.setData('text/plain', String(index))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}

function onRowDragOver(index: number, e: DragEvent) {
  if (dragFromIndex.value == null) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  dragOverIndex.value = index
}

function onRowDrop(index: number, e: DragEvent) {
  e.preventDefault()
  const from = dragFromIndex.value
  dragFromIndex.value = null
  dragOverIndex.value = null
  if (from == null || from === index) return
  const beforeSig = pdf.currentSheetSignature()
  pdf.movePage(from, index)
  requestComposeIfNeeded(beforeSig)
}

function onRowDragEnd() {
  dragFromIndex.value = null
  dragOverIndex.value = null
}

function removeOne(id: string) {
  const beforeSig = pdf.currentSheetSignature()
  pdf.removePage(id)
  if (pdf.activeSourceId === id) {
    pdf.setActiveSourceId(pdf.pages[0]?.id ?? null)
  }
  if (!pdf.pageCount) {
    emit('empty')
    emit('compose')
  } else {
    requestComposeIfNeeded(beforeSig)
  }
}

function selectSource(id: string) {
  if (pdf.stitchMode === 'free') {
    const beforeSig = pdf.currentSheetSignature()
    pdf.addSourceToCurrentSheet(id)
    requestComposeIfNeeded(beforeSig)
    return
  }
  pdf.setActiveSourceId(id)
  const index = pdf.pages.findIndex((page) => page.id === id)
  if (index < 0 || !pdf.cellsPerPage) return
  pdf.setOutputPageIndex(Math.floor(index / pdf.cellsPerPage))
}

function isOnCurrentFreeSheet(id: string) {
  return pdf.stitchMode === 'free' && pdf.currentFreeSheetIds.includes(id)
}

defineExpose({ importFiles })
</script>

<template>
  <aside class="list-panel">
    <div class="list-head">
      <button
        type="button"
        class="dropzone"
        :class="{ active: dropActive }"
        :disabled="importRunning"
        @click="pickFiles"
        @dragenter="onDragEnter"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop="onDrop"
      >
        <cloud-upload-icon size="22px" />
        <span class="drop-title">{{ t('convert.pdf.dropTitle') }}</span>
        <span class="drop-hint">{{ t('convert.pdf.dropHint') }}</span>
      </button>

      <div class="list-toolbar">
        <span class="count" :title="t('convert.pdf.reorderHint')">{{ pageCountLabel }}</span>
        <div class="actions">
          <t-dropdown
            trigger="click"
            :disabled="sortDisabled"
            :popup-props="sortPopupProps"
          >
            <t-button
              class="sort-btn"
              variant="text"
              size="small"
              :disabled="sortDisabled"
              :title="sortLabel"
            >
              <template #icon>
                <order-descending-icon v-if="sortDescending" />
                <order-ascending-icon v-else />
              </template>
              {{ sortLabel }}
            </t-button>
            <template #dropdown>
              <t-dropdown-menu>
                <t-dropdown-item
                  value="custom"
                  :active="isActiveSort('custom')"
                  @click="() => applySort('custom')"
                >
                  {{ t('convert.pdf.sortCustom') }}
                </t-dropdown-item>
                <t-dropdown-item
                  value="name"
                  :active="isActiveSort('name')"
                  @click="() => applySort('name')"
                >
                  {{ t('convert.pdf.sortName') }}
                </t-dropdown-item>
                <t-dropdown-item
                  value="nameDesc"
                  :active="isActiveSort('nameDesc')"
                  @click="() => applySort('nameDesc')"
                >
                  {{ t('convert.pdf.sortNameDesc') }}
                </t-dropdown-item>
              </t-dropdown-menu>
            </template>
          </t-dropdown>
        </div>
      </div>
    </div>

    <div ref="listBody" class="list-body" role="list">
      <div
        v-for="(page, index) in pdf.pages"
        :key="page.id"
        class="list-row"
        role="listitem"
        draggable="true"
        :class="{
          active: pdf.activeSourceId === page.id,
          onPage: isOnCurrentFreeSheet(page.id),
          dragging: dragFromIndex === index,
          dragOver: dragOverIndex === index && dragFromIndex !== index,
        }"
        :title="t('convert.pdf.reorderHint')"
        @dragstart="onRowDragStart(index, $event)"
        @dragover="onRowDragOver(index, $event)"
        @drop="onRowDrop(index, $event)"
        @dragend="onRowDragEnd"
      >
        <button
          type="button"
          class="row-main"
          :title="pdf.stitchMode === 'free' ? t('convert.pdf.addToPage') : page.name"
          @click="selectSource(page.id)"
        >
          <span class="index">{{ index + 1 }}</span>
          <span class="thumb">
            <img :src="page.url" :alt="page.name" draggable="false" />
          </span>
          <span class="meta">
            <TtTooltip stretch :content="page.name">
              <span class="name">{{ page.name }}</span>
            </TtTooltip>
            <span class="size">{{ page.width }}×{{ page.height }}</span>
          </span>
        </button>
        <TtTooltip :content="t('convert.pdf.removeImage')">
          <button
            type="button"
            class="row-remove"
            :aria-label="t('convert.pdf.removeImage')"
            :disabled="importRunning"
            @click.stop="removeOne(page.id)"
          >
            <delete-icon size="14px" />
          </button>
        </TtTooltip>
      </div>

      <div v-if="!pdf.pageCount" class="list-empty">
        {{ t('convert.pdf.listEmpty') }}
      </div>
    </div>

    <input
      ref="fileInput"
      type="file"
      :accept="OPEN_ACCEPT"
      multiple
      hidden
      @change="onFileChange"
    />

    <PdfImportDialog
      v-model:visible="importVisible"
      :progress="importProgress"
      :status="importStatus"
      :detail="importDetail"
      @cancel="cancelImport"
    />
  </aside>
</template>

<style scoped>
.list-panel {
  width: 280px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--tt-border);
  background: var(--tt-chrome-bg);
}
.list-head {
  flex-shrink: 0;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-bottom: 1px solid var(--tt-border);
}
.dropzone {
  width: 100%;
  padding: 14px 12px;
  border: 1px dashed var(--tt-border);
  border-radius: 10px;
  background: var(--tt-workspace-bg);
  color: var(--tt-text-secondary);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  font: inherit;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    color 0.15s ease;
}
.dropzone:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.dropzone:hover:not(:disabled),
.dropzone.active:not(:disabled) {
  border-color: var(--tt-brand);
  color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 8%, var(--tt-workspace-bg));
}
.drop-title {
  font-size: 13px;
  font-weight: 600;
  color: inherit;
}
.drop-hint {
  font-size: 12px;
  opacity: 0.85;
}
.list-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.count {
  font-size: 12px;
  color: var(--tt-text-secondary);
  white-space: nowrap;
}
.actions {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 0;
  flex-shrink: 0;
  min-width: 0;
}
.sort-btn {
  max-width: 7.5em;
}
.sort-btn :deep(.t-button__text) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.list-body {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 6px;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: var(--td-scrollbar-color, rgba(0, 0, 0, 0.28)) transparent;
}
.list-body::-webkit-scrollbar {
  width: 8px;
}
.list-body::-webkit-scrollbar-track {
  background: transparent;
}
.list-body::-webkit-scrollbar-thumb {
  border-radius: 8px;
  background: var(--td-scrollbar-color, rgba(0, 0, 0, 0.28));
  border: 2px solid transparent;
  background-clip: padding-box;
}
.list-body::-webkit-scrollbar-thumb:hover {
  background: var(--td-scrollbar-hover-color, rgba(0, 0, 0, 0.4));
  background-clip: padding-box;
  border: 2px solid transparent;
}
.list-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 28px;
  align-items: stretch;
  gap: 2px;
  min-height: 60px;
  border: 1px solid transparent;
  border-radius: 8px;
  box-sizing: border-box;
  cursor: grab;
}
.list-row + .list-row {
  margin-top: 2px;
}
.list-row.dragging {
  opacity: 0.55;
  cursor: grabbing;
}
.list-row.dragOver {
  border-color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 14%, var(--tt-workspace-bg));
}
.list-row:hover,
.list-row.active {
  background: color-mix(in srgb, var(--tt-brand) 10%, var(--tt-workspace-bg));
  border-color: color-mix(in srgb, var(--tt-brand) 28%, transparent);
}
.list-row.onPage:not(.active) {
  background: color-mix(in srgb, var(--tt-brand) 6%, var(--tt-workspace-bg));
  border-color: color-mix(in srgb, var(--tt-brand) 18%, transparent);
}
.list-row.onPage .thumb {
  outline: 2px solid color-mix(in srgb, var(--tt-brand) 70%, transparent);
  outline-offset: -1px;
}
.row-main {
  min-width: 0;
  display: grid;
  grid-template-columns: 22px 44px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  padding: 8px 4px 8px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--tt-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.index {
  font-size: 11px;
  color: var(--tt-text-secondary);
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.thumb {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 6px;
  border: 1px solid var(--tt-border);
  overflow: hidden;
  display: grid;
  place-items: center;
  background: var(--tt-workspace-bg);
}
.thumb img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  display: block;
}
.meta {
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.meta :deep(.tt-tooltip-host) {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
.name {
  display: block;
  min-width: 0;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.size {
  font-size: 11px;
  color: var(--tt-text-secondary);
  font-variant-numeric: tabular-nums;
}
.row-remove {
  width: 28px;
  height: 100%;
  min-height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--tt-text-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  opacity: 0;
  align-self: center;
}
.list-row:hover .row-remove,
.list-row.active .row-remove,
.row-remove:focus-visible {
  opacity: 1;
}
.row-remove:hover:not(:disabled) {
  color: var(--td-error-color, #e34d59);
  background: color-mix(in srgb, var(--td-error-color, #e34d59) 12%, transparent);
}
.row-remove:disabled {
  cursor: not-allowed;
}
.list-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--tt-text-secondary);
  line-height: 1.5;
}
</style>
