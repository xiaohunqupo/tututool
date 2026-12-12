<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  AddIcon,
  CloudUploadIcon,
  CopyIcon,
  DeleteIcon,
} from 'tdesign-icons-vue-next'
import TtTooltip from '@/components/TtTooltip.vue'
import { useI18n } from '@/composables/useI18n'
import { OPEN_ACCEPT } from '@/composables/useImageIO'
import { useAnimationStore } from '@/stores/animation'
import { isOpenableImageFile } from '@/utils/imageFormats'

const emit = defineEmits<{
  select: [id: string, opts: { toggle: boolean; range: boolean }]
  reorder: [from: number, to: number]
  addBlank: []
  addFiles: [files: File[]]
  duplicate: []
  remove: []
  delayChange: [ms: number]
  loopChange: [n: number]
}>()

const animation = useAnimationStore()
const { t } = useI18n()
const fileInput = ref<HTMLInputElement | null>(null)
const dragFromIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)

const countLabel = computed(() =>
  t('animation.frameCount').replace('{n}', String(animation.frameCount)),
)

const loopModel = computed({
  get: () => animation.loop,
  set: (v: number) => emit('loopChange', Number(v) || 0),
})

const delayModel = computed({
  get: () => animation.selectionDelayMs,
  set: (v: number) => emit('delayChange', Number(v) || 100),
})

function onRowClick(id: string, e: MouseEvent) {
  emit('select', id, {
    toggle: e.ctrlKey || e.metaKey,
    range: e.shiftKey,
  })
}

function onRowDragStart(index: number, e: DragEvent) {
  dragFromIndex.value = index
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
  }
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
  emit('reorder', from, index)
}

function onRowDragEnd() {
  dragFromIndex.value = null
  dragOverIndex.value = null
}

function pickFiles() {
  fileInput.value?.click()
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? []).filter(isOpenableImageFile)
  input.value = ''
  if (files.length) emit('addFiles', files)
}

</script>

<template>
  <aside class="list-panel" :aria-label="t('animation.panel')">
    <div class="list-head">
      <div class="list-toolbar">
        <span class="count">{{ countLabel }}</span>
        <div class="actions">
          <TtTooltip :content="t('animation.addBlank')">
            <t-button variant="text" shape="square" size="small" @click="emit('addBlank')">
              <template #icon><add-icon /></template>
            </t-button>
          </TtTooltip>
          <TtTooltip :content="t('animation.addImage')">
            <t-button variant="text" shape="square" size="small" @click="pickFiles">
              <template #icon><cloud-upload-icon /></template>
            </t-button>
          </TtTooltip>
          <TtTooltip :content="t('animation.duplicate')">
            <t-button
              variant="text"
              shape="square"
              size="small"
              :disabled="!animation.selectedIds.length"
              @click="emit('duplicate')"
            >
              <template #icon><copy-icon /></template>
            </t-button>
          </TtTooltip>
          <TtTooltip :content="t('animation.remove')">
            <t-button
              variant="text"
              shape="square"
              size="small"
              :disabled="animation.frameCount <= 1"
              @click="emit('remove')"
            >
              <template #icon><delete-icon /></template>
            </t-button>
          </TtTooltip>
        </div>
      </div>
      <p class="hint">{{ t('animation.reorderHint') }}</p>
    </div>

    <div class="list-body" role="list">
      <div
        v-for="(frame, index) in animation.frames"
        :key="frame.id"
        class="list-row"
        role="listitem"
        draggable="true"
        :class="{
          active: animation.activeId === frame.id,
          selected: animation.selectedIds.includes(frame.id),
          dragging: dragFromIndex === index,
          dragOver: dragOverIndex === index && dragFromIndex !== index,
        }"
        @dragstart="onRowDragStart(index, $event)"
        @dragover="onRowDragOver(index, $event)"
        @drop="onRowDrop(index, $event)"
        @dragend="onRowDragEnd"
      >
        <button type="button" class="row-main" @click="onRowClick(frame.id, $event)">
          <span class="index">{{ index + 1 }}</span>
          <span class="thumb">
            <img
              :src="frame.url"
              :alt="t('animation.frameN').replace('{n}', String(index + 1))"
              draggable="false"
            />
          </span>
          <span class="meta">
            <span class="name">{{ t('animation.frameN').replace('{n}', String(index + 1)) }}</span>
            <span class="size">{{ frame.delayMs }}ms · {{ frame.width }}×{{ frame.height }}</span>
          </span>
        </button>
      </div>
    </div>

    <div class="anim-tools">
      <label class="field">
        <span class="label">{{ t('animation.delay') }}</span>
        <t-input-number
          v-model="delayModel"
          theme="column"
          size="small"
          :min="10"
          :max="60000"
          :step="10"
          :disabled="!animation.selectedIds.length"
        />
        <span class="unit">ms</span>
      </label>
      <label class="field">
        <span class="label">{{ t('animation.loop') }}</span>
        <t-input-number
          v-model="loopModel"
          theme="column"
          size="small"
          :min="0"
          :max="65535"
          :step="1"
        />
        <span class="unit">{{ t('animation.loopHint') }}</span>
      </label>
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
  gap: 6px;
  border-bottom: 1px solid var(--tt-border);
}
.list-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.count {
  font-size: 12px;
  color: var(--tt-text-secondary);
}
.actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.hint {
  margin: 0;
  font-size: 11px;
  color: var(--tt-text-secondary);
}
.list-body {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: var(--td-scrollbar-color, rgba(0, 0, 0, 0.28)) transparent;
}
.list-body::-webkit-scrollbar {
  width: 6px;
}
.list-body::-webkit-scrollbar-track {
  background: transparent;
}
.list-body::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: var(--td-scrollbar-color, rgba(0, 0, 0, 0.28));
}
.list-body::-webkit-scrollbar-thumb:hover {
  background: var(--td-scrollbar-hover-color, rgba(0, 0, 0, 0.4));
}
.list-row {
  display: flex;
  align-items: stretch;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--tt-workspace-bg);
  transition:
    border-color 0.12s ease,
    background 0.12s ease;
}
.list-row.selected {
  border-color: color-mix(in srgb, var(--tt-brand) 45%, var(--tt-border));
  background: color-mix(in srgb, var(--tt-brand) 8%, var(--tt-workspace-bg));
}
.list-row.active {
  border-color: var(--tt-brand);
}
.list-row.dragging {
  opacity: 0.55;
}
.list-row.dragOver {
  border-color: var(--tt-brand);
  box-shadow: inset 0 0 0 1px var(--tt-brand);
}
.row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.index {
  width: 18px;
  flex-shrink: 0;
  font-size: 11px;
  color: var(--tt-text-secondary);
  text-align: center;
}
.thumb {
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  border-radius: 6px;
  overflow: hidden;
  background: repeating-conic-gradient(#ccc 0% 25%, #fff 0% 50%) 50% / 12px 12px;
}
.thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.name {
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.size {
  font-size: 11px;
  color: var(--tt-text-secondary);
}
.anim-tools {
  flex-shrink: 0;
  border-top: 1px solid var(--tt-border);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--tt-chrome-bg);
}
.field {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.field .label {
  width: 52px;
  flex-shrink: 0;
  color: var(--tt-text-secondary);
}
.field :deep(.t-input-number) {
  width: 100px;
}
.unit {
  font-size: 11px;
  color: var(--tt-text-secondary);
  white-space: nowrap;
}
</style>
