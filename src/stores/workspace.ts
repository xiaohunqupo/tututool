import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { ImageMeta, WorkspaceMode } from '@/types'

export const useWorkspaceStore = defineStore('workspace', () => {
  const mode = ref<WorkspaceMode>('preview')
  const fileName = ref('')
  const meta = ref<ImageMeta | null>(null)
  /** Display scale of the document canvas inside the pasteboard */
  const zoom = ref(1)
  /** How the next zoom change should anchor the viewport */
  const zoomAnchor = ref<'viewport' | 'fit'>('fit')
  const dirty = ref(false)
  const hasImage = computed(() => Boolean(meta.value))
  const objectUrl = ref<string | null>(null)
  /** Fabric document size in image pixels */
  const canvasWidth = ref(0)
  const canvasHeight = ref(0)

  function setMode(next: WorkspaceMode) {
    mode.value = next
  }

  function setZoom(next: number, anchor: 'viewport' | 'fit' = 'viewport') {
    zoomAnchor.value = anchor
    zoom.value = Math.min(8, Math.max(0.05, next))
  }

  function setCanvasSize(width: number, height: number) {
    canvasWidth.value = Math.max(0, Math.round(width))
    canvasHeight.value = Math.max(0, Math.round(height))
  }

  function setImage(info: ImageMeta, url: string | null) {
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
    meta.value = info
    fileName.value = info.name
    objectUrl.value = url
    dirty.value = false
    setCanvasSize(info.width, info.height)
  }

  function clearImage() {
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = null
    meta.value = null
    fileName.value = ''
    dirty.value = false
    mode.value = 'preview'
    zoom.value = 1
    zoomAnchor.value = 'fit'
    canvasWidth.value = 0
    canvasHeight.value = 0
  }

  function markDirty(value = true) {
    dirty.value = value
  }

  function updateMeta(partial: Partial<ImageMeta>) {
    if (!meta.value) return
    meta.value = { ...meta.value, ...partial }
    if (partial.width != null || partial.height != null) {
      setCanvasSize(meta.value.width, meta.value.height)
    }
  }

  return {
    mode,
    fileName,
    meta,
    zoom,
    zoomAnchor,
    dirty,
    hasImage,
    objectUrl,
    canvasWidth,
    canvasHeight,
    setMode,
    setZoom,
    setCanvasSize,
    setImage,
    clearImage,
    markDirty,
    updateMeta,
  }
})
