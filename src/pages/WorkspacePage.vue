<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, provide, ref, watch } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import PreviewChrome from '@/components/workspace/PreviewChrome.vue'
import EditChrome from '@/components/workspace/EditChrome.vue'
import BottomStatusBar from '@/components/workspace/BottomStatusBar.vue'
import EmptyDropzone from '@/components/workspace/EmptyDropzone.vue'
import CanvasStage from '@/components/editor/CanvasStage.vue'
import RightMenu from '@/components/editor/RightMenu.vue'
import ConvertDialog from '@/components/convert/ConvertDialog.vue'
import { useFabricCanvas } from '@/composables/useFabricCanvas'
import { fabricApiKey } from '@/composables/canvasContext'
import { useWorkspaceStore } from '@/stores/workspace'
import { useEditorStore } from '@/stores/editor'
import { useConvertStore } from '@/stores/convert'
import { useThemeStore } from '@/stores/theme'
import { useI18n } from '@/composables/useI18n'
import {
  copyImageBlob,
  downloadBlob,
  fileToBitmapMeta,
  OPEN_ACCEPT,
  renameWithExt,
} from '@/composables/useImageIO'
import { isOpenableImageFile } from '@/utils/imageFormats'
import type { ExportFormat, ThemePreference } from '@/types'

const props = withDefaults(
  defineProps<{
    theme?: ThemePreference
    initialFile?: File | string | null
    embedded?: boolean
  }>(),
  {
    theme: undefined,
    initialFile: null,
    embedded: false,
  },
)

const emit = defineEmits<{
  ready: []
  saved: [payload: { blob: Blob; name: string; mime: ExportFormat }]
  close: []
  error: [message: string]
}>()

const rootRef = ref<HTMLElement | null>(null)
const stageBox = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const leaveVisible = ref(false)
const leaveBusy = ref(false)
/** Image blob captured when entering edit; “不保存” restores this cache. */
const editBaseline = ref<Blob | null>(null)
const workspace = useWorkspaceStore()
const editor = useEditorStore()
const convert = useConvertStore()
const themeStore = useThemeStore()
const { t } = useI18n()
const api = useFabricCanvas(stageBox)
provide(fabricApiKey, api)

const isEdit = computed(() => workspace.mode === 'edit')

watch(
  () => props.theme,
  (t) => {
    if (t) themeStore.setPreference(t)
  },
  { immediate: true },
)

function syncThemeScope() {
  // Embedded: theme-mode on island only — do not mutate host <html> (§D.4).
  themeStore.setDomScope(props.embedded ? rootRef.value : null)
}

watch(
  () => props.embedded,
  () => {
    syncThemeScope()
  },
)

async function openFile(file: File) {
  try {
    if (!isOpenableImageFile(file)) throw new Error('不支持的图片格式')
    const { url, width, height, mime, displayBlob } = await fileToBitmapMeta(file)
    workspace.setImage(
      {
        name: file.name,
        width,
        height,
        size: displayBlob.size || file.size,
        type: mime || file.type || 'image/*',
      },
      url,
    )
    await api.loadFromUrl(url)
    api.setInteractive(workspace.mode === 'edit')
  } catch (e) {
    const msg = e instanceof Error ? e.message : '打开失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  }
}

async function openFromSrc(src: string) {
  try {
    const res = await fetch(src)
    const blob = await res.blob()
    const name = src.split('/').pop() || 'image.png'
    const file = new File([blob], name, { type: blob.type })
    await openFile(file)
  } catch (e) {
    const msg = e instanceof Error ? e.message : '打开失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  }
}

function onPick() {
  fileInput.value?.click()
}

async function onFileChange(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (file) await openFile(file)
  ;(e.target as HTMLInputElement).value = ''
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  const file = e.dataTransfer?.files?.[0]
  if (file && isOpenableImageFile(file)) openFile(file)
}

async function enterEdit() {
  if (!workspace.hasImage || !workspace.objectUrl) return
  try {
    const res = await fetch(workspace.objectUrl)
    editBaseline.value = await res.blob()
  } catch {
    editBaseline.value = null
  }
  workspace.setMode('edit')
  editor.activeTool = 'common'
  api.setInteractive(true)
}

async function backToPreview() {
  editor.activeTool = null
  workspace.setMode('preview')
  workspace.markDirty(false)
  api.setInteractive(false)
  leaveVisible.value = false
  // Wait until RightMenu unmounts and stage width recovers, then fit to window.
  await nextTick()
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  api.fitToView()
}

function leaveEdit() {
  leaveVisible.value = true
}

async function applyCacheBlob(blob: Blob) {
  const bitmap = await createImageBitmap(blob)
  const url = URL.createObjectURL(blob)
  workspace.setImage(
    {
      name: workspace.fileName || 'image.png',
      width: bitmap.width,
      height: bitmap.height,
      size: blob.size,
      type: blob.type || 'image/png',
    },
    url,
  )
  bitmap.close()
  await api.loadFromUrl(url)
}

async function saveAndLeave() {
  leaveBusy.value = true
  try {
    const blob = await api.exportBlob('image/png', 1)
    editBaseline.value = blob
    await applyCacheBlob(blob)
    backToPreview()
    MessagePlugin.success('已保存到缓存')
  } catch (e) {
    const msg = e instanceof Error ? e.message : '保存失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  } finally {
    leaveBusy.value = false
  }
}

async function discardAndLeave() {
  leaveBusy.value = true
  try {
    if (editBaseline.value) await applyCacheBlob(editBaseline.value)
    backToPreview()
  } catch (e) {
    const msg = e instanceof Error ? e.message : '恢复失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  } finally {
    leaveBusy.value = false
  }
}

async function save(format: ExportFormat) {
  try {
    const blob = await api.exportBlob(format, 0.92)
    const name = renameWithExt(workspace.fileName || 'image', format)
    downloadBlob(blob, name)
    workspace.markDirty(false)
    emit('saved', { blob, name, mime: format })
    MessagePlugin.success('已保存')
  } catch (e) {
    const msg = e instanceof Error ? e.message : '保存失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  }
}

async function copyImage() {
  if (!workspace.objectUrl) return
  try {
    const res = await fetch(workspace.objectUrl)
    await copyImageBlob(await res.blob())
    MessagePlugin.success('已复制到剪贴板')
  } catch (e) {
    MessagePlugin.error(e instanceof Error ? e.message : '复制失败')
  }
}

function printImage() {
  if (!workspace.objectUrl) return
  const w = window.open('')
  if (!w) return
  w.document.write(
    `<html><head><title>${workspace.fileName}</title></head><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#111"><img src="${workspace.objectUrl}" style="max-width:100%;max-height:100%"/></body></html>`,
  )
  w.document.close()
  w.focus()
  w.print()
}

function removeImage() {
  workspace.clearImage()
  api.canvas.value?.clear()
}

function zoomBy(delta: number) {
  // Crop mode: zoom the image under a fixed selection frame.
  if (api.isCropping()) {
    api.scaleMainImageBy(delta)
    return
  }
  api.setZoom(workspace.zoom * delta)
}

function zoomTo(zoom: number) {
  api.setZoom(zoom)
}

function toggleFullscreen() {
  const el = rootRef.value
  if (!el) return
  if (!document.fullscreenElement) el.requestFullscreen?.()
  else document.exitFullscreen?.()
}

function isFormFieldTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(el.isContentEditable)
}

/** First image file/item from a paste/drop DataTransfer, if any. */
function imageFileFromClipboard(data: DataTransfer | null): File | null {
  if (!data) return null
  for (const item of data.items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  for (const file of data.files) {
    if (file.type.startsWith('image/')) return file
  }
  return null
}

/** Async Clipboard API — some screenshot hosts omit file items on the paste event. */
async function imageBlobFromSystemClipboard(): Promise<Blob | null> {
  if (!navigator.clipboard?.read) return null
  try {
    const items = await navigator.clipboard.read()
    for (const item of items) {
      const type = item.types.find((t) => t.startsWith('image/'))
      if (!type) continue
      return await item.getType(type)
    }
  } catch {
    // Permission denied, empty clipboard, or insecure context.
  }
  return null
}

function onKeydown(e: KeyboardEvent) {
  if (workspace.mode !== 'edit') return
  const meta = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  if (meta && key === 'z' && !e.shiftKey) {
    e.preventDefault()
    api.history.undo()
  } else if (meta && (key === 'y' || (key === 'z' && e.shiftKey))) {
    e.preventDefault()
    api.history.redo()
  } else if (meta && key === 'c' && !e.shiftKey) {
    if (isFormFieldTarget(e.target) || api.isEditingAnnotationText()) return
    if (!api.hasCopyableAnnotations()) return
    e.preventDefault()
    void api.copyActiveAnnotations()
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (isFormFieldTarget(e.target) || api.isEditingAnnotationText()) return
    api.deleteActive()
  }
}

function clipboardImageAsFile(blob: Blob): File {
  if (blob instanceof File && blob.name) return blob
  const mime = blob.type || 'image/png'
  const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1] || 'png'
  return new File([blob], `paste.${ext}`, { type: mime })
}

async function onPaste(e: ClipboardEvent) {
  if (isFormFieldTarget(e.target) || api.isEditingAnnotationText()) return

  // Image paste is driven by the OS clipboard only — not the in-app annotation buffer.
  let image: Blob | null = imageFileFromClipboard(e.clipboardData)
  if (!image) image = await imageBlobFromSystemClipboard()
  if (image) {
    e.preventDefault()
    const file = clipboardImageAsFile(image)
    // Browse: open as the document. Edit: paste as a sticker.
    if (workspace.mode === 'preview') {
      await openFile(file)
      return
    }
    if (workspace.mode !== 'edit') return
    const ok = await api.pasteClipboardImageAsSticker(file)
    if (!ok) MessagePlugin.error(t('annotate.pasteImageFailed'))
    return
  }

  // Separate path: duplicate in-app annotations (Ctrl+C selection), annotate tool only.
  if (workspace.mode !== 'edit') return
  if (editor.activeTool !== 'annotate' || !api.hasAnnotationClipboard()) return
  e.preventDefault()
  void api.pasteAnnotations()
}

onMounted(async () => {
  syncThemeScope()
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('paste', onPaste)
  if (props.initialFile instanceof File) await openFile(props.initialFile)
  else if (typeof props.initialFile === 'string' && props.initialFile) await openFromSrc(props.initialFile)
  emit('ready')
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('paste', onPaste)
  if (props.embedded) themeStore.setDomScope(null)
})

watch(
  () => props.initialFile,
  async (file) => {
    if (!file) return
    if (file instanceof File) await openFile(file)
    else await openFromSrc(file)
  },
)
</script>

<template>
  <div
    ref="rootRef"
    class="tt-page workspace"
    @dragover.prevent
    @drop="onDrop"
  >
    <PreviewChrome
      v-if="!isEdit"
      :embedded="embedded"
      @edit="enterEdit"
      @print="printImage"
      @convert="convert.open('convert')"
      @compress="convert.open('compress')"
      @copy="copyImage"
      @remove="removeImage"
      @open="onPick"
    />
    <EditChrome
      v-else
      :embedded="embedded"
      @back="leaveEdit"
      @undo="api.history.undo()"
      @redo="api.history.redo()"
      @save="save"
      @delete="api.deleteActive()"
    />

    <div class="body">
      <div class="main-column">
        <div ref="stageBox" class="stage-wrap">
          <CanvasStage />
          <EmptyDropzone v-if="!workspace.hasImage" @open="onPick" />
        </div>
        <BottomStatusBar
          @zoom-in="zoomBy(1.1)"
          @zoom-out="zoomBy(1 / 1.1)"
          @fit="api.fitToView()"
          @fullscreen="toggleFullscreen"
          @zoom-to="zoomTo"
        />
      </div>
      <RightMenu v-if="isEdit" />
    </div>

    <t-dialog
      v-model:visible="leaveVisible"
      theme="warning"
      :header="t('leave.title')"
      width="420px"
      :close-on-overlay-click="false"
      :footer="false"
      @close="leaveVisible = false"
    >
      <p class="leave-copy">
        {{ t('leave.bodyBefore') }}<em>{{ t('leave.cache') }}</em>{{ t('leave.bodyMid')
        }}<em>{{ t('leave.browse') }}</em>{{ t('leave.bodyAfter') }}
      </p>
      <div class="leave-actions">
        <t-button theme="primary" :loading="leaveBusy" @click="saveAndLeave">
          {{ t('leave.save') }}
        </t-button>
        <t-button theme="default" variant="outline" :disabled="leaveBusy" @click="discardAndLeave">
          {{ t('leave.discard') }}
        </t-button>
        <t-button theme="default" variant="outline" :disabled="leaveBusy" @click="leaveVisible = false">
          {{ t('leave.cancel') }}
        </t-button>
      </div>
    </t-dialog>
    <ConvertDialog />
    <input ref="fileInput" type="file" :accept="OPEN_ACCEPT" hidden @change="onFileChange" />
  </div>
</template>

<style scoped>
.workspace {
  min-height: 100%;
}
.body {
  flex: 1;
  min-height: 0;
  display: flex;
  position: relative;
}
/* Image stage + bottom toolbar share one column; right tools sit beside both. */
.main-column {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.stage-wrap {
  flex: 1;
  min-width: 0;
  min-height: 0;
  position: relative;
  background: var(--tt-workspace-bg);
}
.leave-copy {
  margin: 0 0 20px;
  color: var(--tt-text);
  line-height: 1.6;
}
.leave-copy em {
  font-style: normal;
  font-weight: 600;
  color: var(--td-brand-color, #0052d9);
}
.leave-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
