<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ClearIcon,
  CloudUploadIcon,
  DeleteIcon,
  OrderAscendingIcon,
} from 'tdesign-icons-vue-next'
import { MessagePlugin } from 'tdesign-vue-next'
import TtTooltip from '@/components/TtTooltip.vue'
import { useI18n } from '@/composables/useI18n'
import { OPEN_ACCEPT } from '@/composables/useImageIO'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import { isOpenableImageFile } from '@/utils/imageFormats'

const emit = defineEmits<{
  empty: []
  change: []
}>()

const pdf = usePdfConvertStore()
const { t } = useI18n()
const fileInput = ref<HTMLInputElement | null>(null)
const dropActive = ref(false)

const pageCountLabel = computed(() =>
  t('convert.pdf.pageCount').replace('{n}', String(pdf.pageCount)),
)

async function onFiles(files: FileList | File[] | null) {
  if (!files?.length) return
  let added = 0
  let lastId: string | null = null
  const addedIds: string[] = []
  for (const file of Array.from(files)) {
    if (!isOpenableImageFile(file)) continue
    try {
      const page = await pdf.addFromBlob(file, file.name)
      lastId = page.id
      addedIds.push(page.id)
      added += 1
    } catch (e) {
      MessagePlugin.error(e instanceof Error ? e.message : t('convert.pdf.addFailed'))
    }
  }
  if (!added) MessagePlugin.warning(t('convert.pdf.noValidImage'))
  else {
    if (pdf.stitchMode === 'free') {
      for (const id of addedIds) pdf.addSourceToCurrentSheet(id)
    } else if (lastId) {
      selectSource(lastId)
    }
    emit('change')
  }
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  void onFiles(input.files)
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
  void onFiles(e.dataTransfer?.files ?? null)
}

function pickFiles() {
  fileInput.value?.click()
}

function onSort(item: any) {
  if (String(item?.value) === 'name') pdf.sortPagesByName()
  else pdf.reversePages()
  emit('change')
}

function clearAll() {
  pdf.clearPages()
  emit('empty')
}

function removeOne(id: string) {
  pdf.removePage(id)
  if (pdf.activeSourceId === id) {
    pdf.setActiveSourceId(pdf.pages[0]?.id ?? null)
  }
  emit('change')
  if (!pdf.pageCount) emit('empty')
}

function selectSource(id: string) {
  if (pdf.stitchMode === 'free') {
    pdf.addSourceToCurrentSheet(id)
    emit('change')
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
</script>

<template>
  <aside class="list-panel">
    <div class="list-head">
      <button
        type="button"
        class="dropzone"
        :class="{ active: dropActive }"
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
        <span class="count">{{ pageCountLabel }}</span>
        <div class="actions">
          <t-dropdown
            :options="[
              { content: t('convert.pdf.sortName'), value: 'name' },
              { content: t('convert.pdf.sortReverse'), value: 'reverse' },
            ]"
            trigger="click"
            @click="onSort"
          >
            <t-button variant="text" size="small" :disabled="!pdf.pageCount">
              <template #icon><order-ascending-icon /></template>
              {{ t('convert.pdf.sort') }}
            </t-button>
          </t-dropdown>
          <t-button variant="text" size="small" :disabled="!pdf.pageCount" @click="clearAll">
            <template #icon><clear-icon /></template>
            {{ t('convert.pdf.clear') }}
          </t-button>
        </div>
      </div>
    </div>

    <div class="list-body">
      <button
        v-for="(page, index) in pdf.pages"
        :key="page.id"
        type="button"
        class="list-item"
        :class="{
          active: pdf.activeSourceId === page.id,
          onPage: isOnCurrentFreeSheet(page.id),
        }"
        :title="
          pdf.stitchMode === 'free'
            ? t('convert.pdf.addToPage')
            : undefined
        "
        @click="selectSource(page.id)"
      >
        <span class="index">{{ index + 1 }}</span>
        <span class="thumb">
          <img :src="page.url" :alt="page.name" />
        </span>
        <span class="meta">
          <TtTooltip stretch :content="page.name">
            <span class="name">{{ page.name }}</span>
          </TtTooltip>
          <span class="size">{{ page.width }}×{{ page.height }}</span>
        </span>
        <TtTooltip :content="t('convert.pdf.removeImage')">
          <span
            class="remove"
            role="button"
            tabindex="0"
            :aria-label="t('convert.pdf.removeImage')"
            @click.stop="removeOne(page.id)"
            @keydown.enter.stop="removeOne(page.id)"
          >
            <delete-icon size="14px" />
          </span>
        </TtTooltip>
      </button>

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
  </aside>
</template>

<style scoped>
.list-panel {
  width: 260px;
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
.dropzone:hover,
.dropzone.active {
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
  display: flex;
  align-items: center;
  gap: 0;
}
.list-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.list-item {
  width: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: 18px 44px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--tt-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}
.list-item:hover,
.list-item.active {
  background: color-mix(in srgb, var(--tt-brand) 10%, var(--tt-workspace-bg));
  border-color: color-mix(in srgb, var(--tt-brand) 28%, transparent);
}
.list-item.onPage:not(.active) {
  background: color-mix(in srgb, var(--tt-brand) 6%, var(--tt-workspace-bg));
  border-color: color-mix(in srgb, var(--tt-brand) 18%, transparent);
}
.list-item.onPage .thumb {
  outline: 2px solid color-mix(in srgb, var(--tt-brand) 70%, transparent);
  outline-offset: -1px;
}
.index {
  font-size: 11px;
  color: var(--tt-text-secondary);
  text-align: center;
}
.thumb {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  border: 1px solid var(--tt-border);
  overflow: hidden;
  display: grid;
  place-items: center;
  /* Checkerboard so PNG alpha reads as transparent, not white. */
  background-color: var(--td-bg-color-container, #fff);
  background-image:
    linear-gradient(45deg, #bbb 25%, transparent 25%),
    linear-gradient(-45deg, #bbb 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #bbb 75%),
    linear-gradient(-45deg, transparent 75%, #bbb 75%);
  background-size: 8px 8px;
  background-position:
    0 0,
    0 4px,
    4px -4px,
    -4px 0;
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
}
.remove {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: grid;
  place-items: center;
  color: var(--tt-text-secondary);
  opacity: 0;
}
.list-item:hover .remove,
.list-item.active .remove,
.remove:focus-visible {
  opacity: 1;
}
.remove:hover {
  color: var(--td-error-color, #e34d59);
  background: color-mix(in srgb, var(--td-error-color, #e34d59) 12%, transparent);
}
.list-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--tt-text-secondary);
  line-height: 1.5;
}
</style>
