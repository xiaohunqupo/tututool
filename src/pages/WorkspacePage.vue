<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, provide, ref, watch } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import PreviewChrome from '@/components/workspace/PreviewChrome.vue'
import type { BrowseConvertAction } from '@/components/workspace/ConvertMenu.vue'
import EditChrome from '@/components/workspace/EditChrome.vue'
import PdfConvertChrome from '@/components/workspace/PdfConvertChrome.vue'
import BottomStatusBar from '@/components/workspace/BottomStatusBar.vue'
import EmptyDropzone from '@/components/workspace/EmptyDropzone.vue'
import CanvasStage from '@/components/editor/CanvasStage.vue'
import RightMenu from '@/components/editor/RightMenu.vue'
import ConvertDialog from '@/components/convert/ConvertDialog.vue'
import PdfExportDialog, {
  type PdfExportPhase,
} from '@/components/convert/PdfExportDialog.vue'
import BatchProgressDialog from '@/components/editor/BatchProgressDialog.vue'
import PdfSourceList from '@/components/convert/PdfSourceList.vue'
import FrameSourceList from '@/components/editor/FrameSourceList.vue'
import { applyAdjustRecipeToFrames, type AdjustRecipe } from '@/utils/adjustApply'
import { useFabricCanvas } from '@/composables/useFabricCanvas'
import {
  composeCaptureKey,
  fabricApiKey,
  insertComposeFreeSheetKey,
  panelApplyKey,
  removeComposeFreeSheetKey,
} from '@/composables/canvasContext'
import { useWorkspaceStore } from '@/stores/workspace'
import { useEditorStore } from '@/stores/editor'
import { useConvertStore } from '@/stores/convert'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import { useAnimationStore, type AnimationFrame } from '@/stores/animation'
import { useThemeStore } from '@/stores/theme'
import { useI18n } from '@/composables/useI18n'
import { setPublicAssetBase } from '@/utils/publicAssetBase'
import { useWorkspaceSession } from '@/composables/useWorkspaceSession'
import {
  copyImageBlob,
  downloadBlob,
  fileToBitmapMeta,
  formatBytes,
  OPEN_ACCEPT,
  renameWithExt,
} from '@/composables/useImageIO'
import { isOpenableImageFile } from '@/utils/imageFormats'
import {
  detectAnimatedKind,
  encodeAnimated,
  mimeForAnimatedKind,
  type AnimatedKind,
} from '@/utils/animatedImage'
import { ConvertActionError, type ConvertErrorCode } from '@/utils/convertErrors'
import { extractCardBlob } from '@/utils/cardExtract'
import { blobToFlatCanvas } from '@/utils/flatCanvas'
import { tableToLines } from '@/utils/ocrTable'
import { ensureOcrReady, isOcrReady, recognizeImage } from '@/utils/ocrRecognize'
import {
  exportDocxFromSheetImages,
  exportPptxFromSheetImages,
  tableToXlsx,
} from '@/utils/officeExport'
import { exportPdfFromSheetImages } from '@/utils/pdfExport'
import { loadPdfExportFontBytes } from '@/utils/pdfExportFont'
import { preserveComposeFiltersIfNoSource } from '@/utils/composeEditStack'
import { buildPdfComposeSheet, rasterizePdfComposeTiles } from '@/utils/pdfCompose'
import {
  materializeComposeSheetEdit,
  rasterizeComposeOverlays,
} from '@/utils/composeEditApply'
import type { PdfEditScope } from '@/stores/pdfConvert'
import { PPT_SLIDE_SIZE_PT } from '@/utils/pdfLayouts'
import {
  overlayGlyphsForSheet,
  prepareComposeSourcesForTextExport,
  textLinesForSheet,
} from '@/utils/composeOcrOverlay'
import { scanImageBlob } from '@/utils/scanImage'
import { isComposeMode, type ExportFormat, type ImageMeta, type ThemePreference } from '@/types'
import type { MessageKey } from '@/i18n/messages'

const props = withDefaults(
  defineProps<{
    theme?: ThemePreference
    initialFile?: File | string | null
    embedded?: boolean
    /** Directory that holds `fonts/`, `tessdata/`, and `tesseract/`. Default relative `./`. */
    assetBase?: string | null
  }>(),
  {
    theme: undefined,
    initialFile: null,
    embedded: false,
    assetBase: null,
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
const pdfSourceList = ref<{ importFiles: (files: FileList | File[] | null) => Promise<void> } | null>(
  null,
)
const leaveVisible = ref(false)
const leaveBusy = ref(false)
/** Which leave-dialog action is in flight — drives that button's loading state only. */
const leaveAction = ref<'save' | 'discard' | null>(null)
const convertBusy = ref(false)
const textVisible = ref(false)
const extractedText = ref('')
const pdfExportVisible = ref(false)
const pdfExportPhase = ref<PdfExportPhase>('running')
const pdfExportProgress = ref(0)
const pdfExportStatus = ref('')
const pdfExportError = ref('')
const pdfExportFiles = ref<{ blob: Blob; name: string }[]>([])
let pdfExportAbort = false
const adjustBatchVisible = ref(false)
const adjustBatchProgress = ref(0)
const adjustBatchStatus = ref('')
/** Image blob captured when entering edit; “不保存” restores this cache. */
const editBaseline = ref<Blob | null>(null)
/** Browse-mode meta while PDF compose temporarily patches paper size onto meta. */
const pdfBrowseMeta = ref<ImageMeta | null>(null)
let pdfComposeSeq = 0
let pdfComposeRunning = false
let pdfComposeQueued = false
const workspace = useWorkspaceStore()
const editor = useEditorStore()
const convert = useConvertStore()
const pdfConvert = usePdfConvertStore()
const animation = useAnimationStore()
const themeStore = useThemeStore()
const { t } = useI18n()
const api = useFabricCanvas(stageBox)
provide(fabricApiKey, api)

/** Commit in-tool edits (crop / annotate / filters) and stay on the current tool. */
async function applyPanelEdits() {
  // setCropping(false) resets shape/free — snapshot before commit so Adjust can resume.
  const resumeAdjust = editor.activeTool === 'adjust'
  const savedShape = workspace.cropShape
  const savedRadius = workspace.cropCornerRadius
  const savedFree = workspace.cropIsFree
  const savedW = workspace.meta?.width
  const savedH = workspace.meta?.height
  try {
    await api.commitPendingEdits({ history: true })
    if (isComposeMode(workspace.mode)) {
      captureComposeEdits()
      workspace.markDirty()
      return
    }
    const recipe = api.takePendingAdjustRecipe()
    if (recipe && animation.active && animation.frameCount > 1 && workspace.mode === 'edit') {
      await flushAdjustRecipeToAllFrames(recipe)
    } else {
      await api.bakeFiltersIntoMain()
      if (animation.active && workspace.mode === 'edit' && animation.canvasDirty) {
        const blob = await api.exportBlob('image/png', 1)
        await animation.bakeBlobToSelection(blob)
        animation.clearCanvasDirty()
        workspace.markDirty()
      }
    }
    editor.activeFilterPreset = 'original'
    editor.activeCommonPreset = ''
    editor.bumpPanelApplyEpoch()
    await nextTick()
    if (resumeAdjust) {
      workspace.setCropStyle(savedShape, savedRadius)
      workspace.setCropIsFree(savedFree)
      await restartAdjustCropIfNeeded({
        shape: savedShape,
        cornerRadius: savedRadius,
        free: savedFree,
        width: workspace.meta?.width ?? savedW,
        height: workspace.meta?.height ?? savedH,
      })
    } else {
      await restartAdjustCropIfNeeded()
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : t('tool.applyFailed')
    MessagePlugin.error(msg)
    emit('error', msg)
  }
}
provide(panelApplyKey, applyPanelEdits)

const isEdit = computed(() => workspace.mode === 'edit')
const isWord = computed(() => workspace.mode === 'word')
const isPpt = computed(() => workspace.mode === 'ppt')
const isCompose = computed(() => isComposeMode(workspace.mode))
const isPreview = computed(() => workspace.mode === 'preview')
const showRightMenu = computed(() => isEdit.value || isCompose.value)
const composeChromeKind = computed<'pdf' | 'word' | 'ppt'>(() => {
  if (isPpt.value) return 'ppt'
  if (isWord.value) return 'word'
  return 'pdf'
})
/** PPT uses a fixed 16:9 landscape slide; PDF/Word keep store paper + orientation. */
function composeSizeOverride() {
  return workspace.mode === 'ppt' ? { ...PPT_SLIDE_SIZE_PT } : undefined
}
const showFrameList = computed(() => isEdit.value && animation.active)
/** Guards re-entrant bake while switching frames / mutating the list. */
let animationBusy = false
let skipToolBake = false
/** Bumps on every transport action so in-flight replay/play awaits don't fight each other. */
let animTransportSeq = 0

watch(
  () => props.theme,
  (t) => {
    if (t) themeStore.setPreference(t)
  },
  { immediate: true },
)

watch(
  () => props.assetBase,
  (base) => {
    if (base != null && base !== '') setPublicAssetBase(base)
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

async function openStaticFile(file: File) {
  animation.clearFrames()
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
}

async function openAnimatedFile(
  file: File,
  kind: AnimatedKind,
  opts?: { autoplay?: boolean },
) {
  await animation.loadFromBlob(file)
  const frame = animation.activeFrame
  if (!frame) throw new Error('动画无有效帧')
  // Workspace owns a separate object URL so clearImage won't revoke frame thumbs.
  const res = await fetch(frame.url)
  const png = await res.blob()
  const url = URL.createObjectURL(png)
  workspace.setImage(
    {
      name: file.name,
      width: frame.width,
      height: frame.height,
      size: file.size,
      type: mimeForAnimatedKind(kind),
    },
    url,
  )
  await api.loadFromUrl(url)
  api.setInteractive(workspace.mode === 'edit')
  // Browse (preview): multi-frame GIF/APNG autoplays on open (unless caller restores first).
  if (opts?.autoplay !== false && workspace.mode === 'preview') startAnimPlayback()
}

async function openFile(file: File) {
  try {
    if (!isOpenableImageFile(file)) throw new Error('不支持的图片格式')
    if (isComposeMode(workspace.mode)) {
      const page = await pdfConvert.addFromBlob(file, file.name)
      if (pdfConvert.stitchMode === 'free') {
        pdfConvert.addSourceToCurrentSheet(page.id)
      } else {
        pdfConvert.setActiveSourceId(page.id)
        const index = pdfConvert.pages.findIndex((item) => item.id === page.id)
        if (index >= 0 && pdfConvert.cellsPerPage) {
          pdfConvert.setOutputPageIndex(Math.floor(index / pdfConvert.cellsPerPage))
        }
      }
      return
    }
    const kind = await detectAnimatedKind(file)
    if (kind) await openAnimatedFile(file, kind)
    else await openStaticFile(file)
  } catch (e) {
    const msg = e instanceof Error ? e.message : '打开失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  }
}

function yieldToUi() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

/** Replay adjust recipe onto every animation frame; active frame uses live canvas export. */
async function flushAdjustRecipeToAllFrames(recipe: AdjustRecipe) {
  const list = animation.frames
  if (!list.length) return
  const active = animation.activeId
  const others = list.filter((f) => f.id !== active)
  const total = list.length
  const showProgress = total > 3

  if (showProgress) {
    adjustBatchVisible.value = true
    adjustBatchProgress.value = 0
    adjustBatchStatus.value = t('adjust.batch.status')
      .replace('{current}', '0')
      .replace('{total}', String(total))
    await yieldToUi()
  }

  try {
    const blob = await api.exportBlob('image/png', 1)
    if (active) await animation.bakeBlobToIds(blob, [active])

    if (showProgress) {
      adjustBatchProgress.value = Math.round((1 / Math.max(1, total)) * 100)
      adjustBatchStatus.value = t('adjust.batch.status')
        .replace('{current}', '1')
        .replace('{total}', String(total))
      await yieldToUi()
    }

    if (!others.length) return

    const results = await applyAdjustRecipeToFrames(
      others.map((f) => ({
        id: f.id,
        rgba: f.rgba,
        width: f.width,
        height: f.height,
        delayMs: f.delayMs,
      })),
      recipe,
      async (done, batchTotal) => {
        if (!showProgress) return
        const overall = 1 + done
        adjustBatchProgress.value = Math.round((overall / total) * 100)
        adjustBatchStatus.value = t('adjust.batch.status')
          .replace('{current}', String(overall))
          .replace('{total}', String(total))
        void batchTotal
        await yieldToUi()
      },
    )
    animation.replaceFramesFromBatch(results)
  } finally {
    if (showProgress) {
      adjustBatchProgress.value = 100
      await yieldToUi()
      adjustBatchVisible.value = false
    }
  }
}

/** True when the active frame's canvas still needs writing back (not doc metadata dirty). */
function animationNeedsCanvasBake() {
  return (
    animation.canvasDirty ||
    api.isCropSessionDirty() ||
    api.hasAnnotationOverlays()
  )
}

/**
 * Bake current canvas into animation frames (§0 / 切帧).
 * Adjust: preview is current frame only; dirty leave → replay onto **all** frames.
 * Clean sessions skip export/rewrite entirely.
 */
async function bakeAnimationSelection() {
  if (!animation.active || workspace.mode !== 'edit') return

  // Clean crop with no overlays: drop chrome only — do not export/rewrite frames.
  if (api.isCropping() && !api.isCropSessionDirty() && !api.hasAnnotationOverlays()) {
    api.abortCropSession()
    return
  }

  if (!animationNeedsCanvasBake() && !api.isCropping()) return

  await api.commitPendingEdits()
  const recipe = api.takePendingAdjustRecipe()
  if (recipe && animation.frameCount > 1) {
    await flushAdjustRecipeToAllFrames(recipe)
    animation.clearCanvasDirty()
    workspace.markDirty()
    return
  }
  if (!animationNeedsCanvasBake() && !recipe) {
    animation.clearCanvasDirty()
    return
  }
  const blob = await api.exportBlob('image/png', 1)
  await animation.bakeBlobToSelection(blob)
  animation.clearCanvasDirty()
  workspace.markDirty()
}

async function restartAdjustCropIfNeeded(opts?: {
  shape?: typeof workspace.cropShape
  cornerRadius?: number
  free?: boolean
  width?: number
  height?: number
}) {
  if (editor.activeTool !== 'adjust') return
  if (api.isCropping()) return
  const meta = workspace.meta
  const width = opts?.width ?? meta?.width
  const height = opts?.height ?? meta?.height
  await api.startCrop({
    shape: opts?.shape ?? workspace.cropShape,
    cornerRadius: opts?.cornerRadius ?? workspace.cropCornerRadius,
    quick: true,
    // Keep the hole on the document / last output size so cover matches the bitmap.
    ...(width && height
      ? {
          width,
          height,
          free: opts?.free ?? workspace.cropIsFree,
        }
      : {}),
  })
}

/** Prefer cached frame surface (drawImage); URL replace only as last resort. */
async function loadActiveAnimationFrame(opts?: { fit?: boolean; light?: boolean }) {
  const frame = animation.activeFrame
  if (!frame) return
  if (opts?.light !== false && frame.rgba?.length) {
    const surface = animation.ensureFrameSurface(frame)
    await api.swapMainFromPixels(surface, frame.width, frame.height)
    animation.warmSurfacesAround(frame.id, 1)
    return
  }
  await api.replaceMainFromUrl(frame.url, {
    fit: opts?.fit === true,
    history: false,
    light: opts?.light !== false,
  })
}

async function onAnimationSelect(id: string, opts: { toggle: boolean; range: boolean }) {
  if (animationBusy) return
  if (!opts.toggle && !opts.range && id === animation.activeId && animation.selectedIds.length === 1) {
    return
  }
  animationBusy = true
  skipToolBake = true
  const wasAdjust = editor.activeTool === 'adjust'
  const keepCrop = wasAdjust && api.isCropping() && !api.isCropSessionDirty() && !api.hasAnnotationOverlays()
  const perf =
    typeof localStorage !== 'undefined' && localStorage.getItem('ttPerf') === '1'
      ? performance.now()
      : 0
  let bakeMs = 0
  try {
    animation.stopPlayback()
    if (!keepCrop && (animationNeedsCanvasBake() || api.isCropping())) {
      const b0 = perf ? performance.now() : 0
      await bakeAnimationSelection()
      if (perf) bakeMs = performance.now() - b0
    }
    animation.select(id, opts)
    // drawImage from cached surface — no putImageData / FabricImage recreate.
    await loadActiveAnimationFrame({ fit: false, light: true })
  } catch (e) {
    MessagePlugin.error(e instanceof Error ? e.message : t('animation.bakeFailed'))
  } finally {
    animationBusy = false
    skipToolBake = false
    if (perf) {
      console.info(
        `[ttPerf] frameSelect total ${(performance.now() - perf).toFixed(1)}ms bake=${bakeMs.toFixed(1)}ms dirty=${animation.canvasDirty} crop=${api.isCropping()}`,
      )
    }
  }
  // Only rebuild crop when we had to tear it down (dirty bake path).
  if (wasAdjust && !api.isCropping()) await restartAdjustCropIfNeeded()
}

async function onAnimationReorder(from: number, to: number) {
  animation.reorder(from, to)
  workspace.markDirty()
}

async function onAnimationAddBlank() {
  if (animationBusy) return
  animationBusy = true
  skipToolBake = true
  try {
    animation.stopPlayback()
    await bakeAnimationSelection()
    await animation.addBlankFrame()
    await loadActiveAnimationFrame()
    await restartAdjustCropIfNeeded()
    workspace.markDirty()
  } finally {
    animationBusy = false
    skipToolBake = false
  }
}

async function onAnimationAddFiles(files: File[]) {
  if (animationBusy || !files.length) return
  animationBusy = true
  skipToolBake = true
  try {
    animation.stopPlayback()
    await bakeAnimationSelection()
    for (const file of files) await animation.addFromBlob(file)
    await loadActiveAnimationFrame()
    await restartAdjustCropIfNeeded()
    workspace.markDirty()
  } finally {
    animationBusy = false
    skipToolBake = false
  }
}

async function onAnimationDuplicate() {
  if (animationBusy) return
  animationBusy = true
  skipToolBake = true
  try {
    animation.stopPlayback()
    await bakeAnimationSelection()
    await animation.duplicateSelection()
    await loadActiveAnimationFrame()
    await restartAdjustCropIfNeeded()
    workspace.markDirty()
  } finally {
    animationBusy = false
    skipToolBake = false
  }
}

async function onAnimationRemove() {
  if (animationBusy) return
  animationBusy = true
  skipToolBake = true
  try {
    animation.stopPlayback()
    await bakeAnimationSelection()
    animation.removeSelection()
    await loadActiveAnimationFrame()
    await restartAdjustCropIfNeeded()
    workspace.markDirty()
  } finally {
    animationBusy = false
    skipToolBake = false
  }
}

function onAnimationDelayChange(ms: number) {
  animation.setDelayForSelection(ms)
  workspace.markDirty()
}

function onAnimationLoopChange(n: number) {
  animation.setLoop(n)
  workspace.markDirty()
}

async function showAnimFrame(
  frameOrUrl: AnimationFrame | string,
  opts?: { playback?: boolean },
) {
  if (typeof frameOrUrl !== 'string' && frameOrUrl.rgba?.length) {
    const surface = animation.ensureFrameSurface(frameOrUrl)
    await api.swapMainFromPixels(surface, frameOrUrl.width, frameOrUrl.height)
    animation.warmSurfacesAround(frameOrUrl.id, 1)
    return
  }
  const url = typeof frameOrUrl === 'string' ? frameOrUrl : frameOrUrl.url
  if (opts?.playback) {
    await api.swapMainForPlayback(url)
    return
  }
  await api.replaceMainFromUrl(url, { fit: false, history: false, light: true })
}

function onAnimationStopPlay() {
  const frame = animation.activeFrame
  if (frame?.rgba?.length) {
    void api.swapMainFromPixels(animation.ensureFrameSurface(frame), frame.width, frame.height)
    return
  }
  if (frame) void api.swapMainForPlayback(frame.url)
}

function beginAnimTransport(): number {
  // Stop any running play first so its loop can't keep swapping after a new action.
  animation.stopPlayback()
  animTransportSeq += 1
  return animTransportSeq
}

/**
 * Before leaving the canvas for another frame (play / scrub), commit canvas
 * edits into the selected frames. Skip when clean — avoids URL revoke storms.
 */
async function bakeBeforeAnimTransport() {
  if (workspace.mode !== 'edit') return
  if (!animationNeedsCanvasBake() && !api.isCropping()) return
  // Clean crop: abort without export; dirty crop/overlays go through bake.
  await bakeAnimationSelection()
}

/** Start frame playback from the current active frame (no bake). */
function startAnimPlayback() {
  if (!animation.active || animation.frameCount < 2) return
  const seq = beginAnimTransport()
  animation.startPlay(async (frame) => {
    if (seq !== animTransportSeq || !animation.playing) return
    await showAnimFrame(frame, { playback: true })
  })
}

async function onStatusAnimPlayToggle() {
  if (!animation.active || animation.frameCount < 2) return
  if (animation.playing) {
    beginAnimTransport()
    onAnimationStopPlay()
    return
  }
  const seq = beginAnimTransport()
  try {
    await bakeBeforeAnimTransport()
  } catch {
    // Still allow playback from stored frames.
  }
  if (seq !== animTransportSeq) return
  animation.startPlay(async (frame) => {
    if (seq !== animTransportSeq || !animation.playing) return
    await showAnimFrame(frame, { playback: true })
  })
}

async function onStatusAnimStep(delta: number) {
  if (!animation.active || animation.frameCount < 2) return
  const seq = beginAnimTransport()
  const keepCrop =
    api.isCropping() && !api.isCropSessionDirty() && !api.hasAnnotationOverlays()
  try {
    if (!keepCrop) await bakeBeforeAnimTransport()
  } catch {
    // fall through
  }
  if (seq !== animTransportSeq) return
  const frame = animation.stepFrame(delta)
  if (frame) await showAnimFrame(frame)
  if (seq !== animTransportSeq) return
  if (!api.isCropping()) await restartAdjustCropIfNeeded()
}

async function onStatusAnimJump(index: number) {
  if (!animation.active || !animation.frameCount) return
  const seq = beginAnimTransport()
  const keepCrop =
    api.isCropping() && !api.isCropSessionDirty() && !api.hasAnnotationOverlays()
  try {
    if (!keepCrop) await bakeBeforeAnimTransport()
  } catch {
    // fall through
  }
  if (seq !== animTransportSeq) return
  const frame = animation.jumpToIndex(index)
  if (frame) await showAnimFrame(frame)
  if (seq !== animTransportSeq) return
  if (!api.isCropping()) await restartAdjustCropIfNeeded()
}

/** Replay = jump to first frame, then startPlay (never toggle). */
async function onStatusAnimReplay() {
  if (!animation.active || animation.frameCount < 2) return
  const seq = beginAnimTransport()
  try {
    await bakeBeforeAnimTransport()
  } catch {
    // fall through
  }
  if (seq !== animTransportSeq) return
  const frame = animation.jumpToIndex(0)
  if (frame) await showAnimFrame(frame, { playback: true })
  if (seq !== animTransportSeq) return
  animation.startPlay(async (f) => {
    if (seq !== animTransportSeq || !animation.playing) return
    await showAnimFrame(f, { playback: true })
  })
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
  const input = e.target as HTMLInputElement
  const files = input.files
  if (isComposeMode(workspace.mode) && files?.length) {
    await pdfSourceList.value?.importFiles(files)
  } else {
    const file = files?.[0]
    if (file) await openFile(file)
  }
  input.value = ''
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  if (isComposeMode(workspace.mode)) {
    const files = Array.from(e.dataTransfer?.files ?? []).filter(isOpenableImageFile)
    if (files.length) void pdfSourceList.value?.importFiles(files)
    return
  }
  const file = e.dataTransfer?.files?.[0]
  if (file && isOpenableImageFile(file)) openFile(file)
}

async function enterEdit() {
  if (!workspace.hasImage || !workspace.objectUrl) return
  if (isComposeMode(workspace.mode)) {
    pdfConvert.clearPages()
    pdfBrowseMeta.value = null
  }
  animation.stopPlayback()
  try {
    if (animation.active) {
      editBaseline.value = await animation.encodeCurrent()
    } else {
      const res = await fetch(workspace.objectUrl)
      editBaseline.value = await res.blob()
    }
  } catch {
    editBaseline.value = null
  }
  skipToolBake = true
  workspace.setMode('edit')
  editor.activeTool = 'common'
  api.setInteractive(true)
  await nextTick()
  skipToolBake = false
}

function clearPdfStage() {
  const canvas = api.canvas.value
  if (!canvas) return
  canvas.clear()
  canvas.backgroundColor = ''
  canvas.requestRenderAll()
}

let lastComposedPageIndex = 0
let lastComposeScope: PdfEditScope = 'page'
let composeEditReplayLock = false
let composeStageReady = false

function captureComposeEdits(pageIndex = lastComposedPageIndex, scope = lastComposeScope) {
  if (!isComposeMode(workspace.mode) || composeEditReplayLock || !composeStageReady) return
  if (!pdfConvert.pageCount) return
  pdfConvert.storeComposeEdit(
    scope,
    pageIndex,
    preserveComposeFiltersIfNoSource(
      api.snapshotComposeEdits(),
      pdfConvert.resolvedComposeEdit(pageIndex),
      api.hasComposeSourceImages(),
    ),
  )
}

function insertComposeFreeSheet(where: 'before' | 'after') {
  captureComposeEdits()
  const current = pdfConvert.outputPageIndex
  const insertAt = where === 'before' ? current : current + 1
  pdfConvert.insertFreeSheet(where)
  if (lastComposedPageIndex >= insertAt) lastComposedPageIndex += 1
}

function removeComposeFreeSheet() {
  captureComposeEdits()
  const removed = pdfConvert.outputPageIndex
  const before = pdfConvert.outputPageCount
  pdfConvert.removeFreeSheet()
  if (before <= 1) return
  if (lastComposedPageIndex === removed) lastComposedPageIndex = pdfConvert.outputPageIndex
  else if (lastComposedPageIndex > removed) lastComposedPageIndex -= 1
}

provide(composeCaptureKey, captureComposeEdits)
provide(insertComposeFreeSheetKey, insertComposeFreeSheet)
provide(removeComposeFreeSheetKey, removeComposeFreeSheet)

async function replayComposeEdits(pageIndex = pdfConvert.outputPageIndex) {
  if (!isComposeMode(workspace.mode)) return
  await api.applyComposeEdits(pdfConvert.resolvedComposeEdit(pageIndex))
}

async function refreshPdfCompose() {
  if (!isComposeMode(workspace.mode)) return
  if (!pdfComposeRunning) captureComposeEdits()
  pdfComposeSeq += 1
  if (pdfComposeRunning) {
    // Coalesce into the running loop, but await it so enterComposeMode
    // does not finish on a half-painted sheet.
    pdfComposeQueued = true
    while (pdfComposeRunning) {
      if (!isComposeMode(workspace.mode)) return
      await nextTick()
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }
    return
  }
  pdfComposeRunning = true
  try {
    let seq = 0
    do {
      pdfComposeQueued = false
      seq = pdfComposeSeq
      if (composeStageReady) captureComposeEdits()
      // Empty source list: stay in compose mode, just clear the preview stage.
      if (!pdfConvert.pageCount || !pdfConvert.outputPageCount) {
        if (seq === pdfComposeSeq) clearPdfStage()
        break
      }
      const sheet = buildPdfComposeSheet(pdfConvert.pages, {
        paper: pdfConvert.paper,
        orientation: pdfConvert.orientation,
        sizePt: composeSizeOverride(),
        marginPt: pdfConvert.effectiveMarginPt(),
        stitchMode: pdfConvert.stitchMode,
        layoutId: pdfConvert.layoutId,
        exportMode: pdfConvert.exportMode,
        outputPageIndex: pdfConvert.outputPageIndex,
        freePoses: pdfConvert.freePoses,
        freeSheets: pdfConvert.freeSheets,
      })
      composeEditReplayLock = true
      try {
        await api.composePdfSheet(sheet.paperW, sheet.paperH, sheet.items, {
          isCurrent: () => seq === pdfComposeSeq && isComposeMode(workspace.mode),
        })
        if (seq === pdfComposeSeq && isComposeMode(workspace.mode)) {
          await replayComposeEdits(pdfConvert.outputPageIndex)
          lastComposedPageIndex = pdfConvert.outputPageIndex
          lastComposeScope = pdfConvert.editScope
          composeStageReady = true
        }
      } finally {
        composeEditReplayLock = false
      }
      // Newer page list / index arrived while composing — rebuild once more.
    } while (
      isComposeMode(workspace.mode) &&
      (pdfComposeQueued || seq !== pdfComposeSeq)
    )
  } finally {
    pdfComposeRunning = false
  }
}

async function leaveComposeMode() {
  // Invalidate compose + watermark jobs immediately; restore browse without waiting.
  pdfComposeSeq += 1
  pdfComposeQueued = false
  api.invalidatePdfComposeOverlays()
  const snap = pdfBrowseMeta.value
  const browseUrl = workspace.objectUrl
  pdfBrowseMeta.value = null

  editor.activeTool = null
  workspace.setMode('preview')
  api.setInteractive(false)
  composeStageReady = false
  pdfConvert.clearPages()

  if (snap && browseUrl) {
    workspace.updateMeta({
      width: snap.width,
      height: snap.height,
      size: snap.size,
      type: snap.type,
    })
    await api.loadFromUrl(browseUrl)
    // Resume browse autoplay for multi-frame animations.
    startAnimPlayback()
  } else {
    clearPdfStage()
  }
  await nextTick()
  api.fitToView()
}

/** Re-initialize the compose tool in place: clear sources, sheets, and layout settings. */
async function resetComposeWorkspace() {
  if (pdfConvert.busy || !isComposeMode(workspace.mode)) return
  pdfConvert.resetAll()
  editor.activeTool = 'pdfLayout'
  workspace.markDirty(false)
  clearPdfStage()
  await nextTick()
}

/** Source list emptied — keep compose tool open, only clear the stage preview. */
function onPdfSourcesEmpty() {
  if (!isComposeMode(workspace.mode)) return
  editor.activeTool = 'pdfLayout'
  clearPdfStage()
}

async function enterComposeMode(kind: 'pdf' | 'word' | 'ppt') {
  pdfConvert.clearPages()
  if (workspace.hasImage) {
    const png = await api.exportBlob('image/png', 1)
    pdfBrowseMeta.value = workspace.meta ? { ...workspace.meta } : null
    const page = await pdfConvert.addFromBlob(png, workspace.fileName || 'image.png')
    pdfConvert.setActiveSourceId(page.id)
  } else {
    pdfBrowseMeta.value = null
  }
  workspace.setMode(kind)
  editor.activeTool = 'pdfLayout'
  api.setInteractive(true)
  lastComposedPageIndex = 0
  lastComposeScope = pdfConvert.editScope
  composeStageReady = false
  if (pdfConvert.stitchMode === 'free') pdfConvert.ensureFreeSheets()
  // Wait for compose chrome / source list to take layout width before fitting.
  await nextTick()
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  await refreshPdfCompose()
  await nextTick()
  api.fitToView()
}

async function enterPdfMode() {
  await enterComposeMode('pdf')
}

async function enterWordMode() {
  await enterComposeMode('word')
}

async function enterPptMode() {
  await enterComposeMode('ppt')
}

/** Switch PDF ↔ Word ↔ PPT in place; keep sources and layout settings. */
async function switchComposeKind(kind: 'pdf' | 'word' | 'ppt') {
  if (!isComposeMode(workspace.mode) || workspace.mode === kind || pdfConvert.busy) return
  workspace.setMode(kind)
  editor.activeTool = 'pdfLayout'
  api.setInteractive(true)
  await refreshPdfCompose()
}

/** Persist across refresh for standalone app; skip embed / host-provided file. */
const sessionEnabled = computed(
  () => !props.embedded && (props.initialFile == null || props.initialFile === ''),
)
const {
  booting: sessionBooting,
  restore: restoreSession,
  finishBoot: finishSessionBoot,
  clearSession,
} = useWorkspaceSession({
  enabled: sessionEnabled,
  api,
  refreshPdfCompose,
  captureComposeEdits,
  onRestored: () => {
    MessagePlugin.info(t('session.restored'))
    // Preview restore of a multi-frame animation should behave like a fresh open.
    if (workspace.mode === 'preview') startAnimPlayback()
  },
})

function throwIfPdfExportAborted() {
  if (!pdfExportAbort) return
  const err = new Error('Aborted')
  err.name = 'AbortError'
  throw err
}

function closePdfExportDialog() {
  pdfExportVisible.value = false
  pdfExportFiles.value = []
  pdfExportError.value = ''
  pdfExportAbort = false
}

function cancelPdfExport() {
  if (pdfExportPhase.value !== 'running') {
    closePdfExportDialog()
    return
  }
  pdfExportAbort = true
  pdfExportStatus.value = t('convert.pdf.exportDialog.cancelling')
}

function downloadPdfExportFiles() {
  for (const file of pdfExportFiles.value) downloadBlob(file.blob, file.name)
}

const pdfExportDownloadLabel = computed(() => {
  const total = pdfExportFiles.value.reduce((sum, file) => sum + file.blob.size, 0)
  const base = t('convert.pdf.exportDialog.download')
  if (!total) return base
  return `${base} (${formatBytes(total)})`
})

async function runComposeExport() {
  if (!pdfConvert.pageCount || pdfConvert.busy || !isComposeMode(workspace.mode)) return
  const exportTarget =
    workspace.mode === 'word' ? 'word' : workspace.mode === 'ppt' ? 'ppt' : 'pdf'
  pdfConvert.busy = true
  pdfExportAbort = false
  pdfExportFiles.value = []
  pdfExportError.value = ''
  pdfExportPhase.value = 'running'
  pdfExportProgress.value = 0
  pdfExportStatus.value = t('convert.pdf.exportDialog.preparing')
  pdfExportVisible.value = true

  let revokePrepared: (() => void) | null = null
  const revokeFilterUrls: Array<() => void> = []
  try {
    const kind = pdfConvert.exportKind
    const needsOcr = kind === 'mixed' || kind === 'text'
    let pdfFontBytes: Uint8Array | null = null
    if (exportTarget === 'pdf' && needsOcr) {
      const fileBytes = pdfConvert.exportFontBlob
        ? new Uint8Array(await pdfConvert.exportFontBlob.arrayBuffer())
        : null
      const loaded = await loadPdfExportFontBytes(pdfConvert.exportFontFamily, fileBytes)
      pdfFontBytes = loaded.bytes
      if (loaded.fallback) MessagePlugin.warning(t('convert.pdf.exportFont.fallback'))
    }
    captureComposeEdits()
    let exportPages = pdfConvert.pages
    let wordsById: Record<string, import('@/utils/ocrTable').OcrWord[]> = {}
    let textLinesById: Record<string, string[]> = {}

    if (needsOcr) {
      // First visit: load OCR module/assets with its own progress, then export OCR.
      if (!isOcrReady()) {
        pdfExportStatus.value = t('convert.pdf.exportDialog.ocrLoading')
        pdfExportProgress.value = 0
        await ensureOcrReady({
          isAborted: () => pdfExportAbort,
          onProgress: ({ progress }) => {
            pdfExportProgress.value = Math.round(progress * 100)
            pdfExportStatus.value = t('convert.pdf.exportDialog.ocrLoading')
          },
        })
        throwIfPdfExportAborted()
      }

      pdfExportStatus.value = t('convert.busy.ocr')
      pdfExportProgress.value = 4
      const prepared = await prepareComposeSourcesForTextExport(pdfConvert.pages, {
        // Text-only never wipes; mixed honors keepOriginalText.
        keepOriginalText: kind === 'text' ? true : pdfConvert.keepOriginalText,
        isAborted: () => pdfExportAbort,
        onProgress: ({ pageIndex, pageCount, worker }) => {
          const pageFrac = (pageIndex + (worker?.progress ?? 0)) / Math.max(1, pageCount)
          pdfExportProgress.value = Math.round(4 + pageFrac * 14)
          pdfExportStatus.value = t('convert.pdf.exportDialog.ocrPage')
            .replace('{current}', String(pageIndex + 1))
            .replace('{total}', String(pageCount))
        },
      })
      throwIfPdfExportAborted()
      // Pure text keeps original source blobs; mixed may use wiped copies.
      exportPages = kind === 'mixed' ? prepared.pages : pdfConvert.pages
      wordsById = prepared.wordsById
      textLinesById = prepared.textLinesById
      revokePrepared = prepared.revoke
      pdfExportProgress.value = 18
    }

    const pageById = new Map(exportPages.map((page) => [page.id, page]))
    const sheets: {
      blob?: Blob
      name?: string
      tiles?: import('@/utils/pdfCompose').PdfComposeTile[]
      watermarkBlob?: Blob | null
      watermarkTiles?: import('@/utils/pdfCompose').PdfComposeTile[]
      watermarkBehind?: boolean
      overlays?: import('@/utils/composeOcrOverlay').ComposeOverlayGlyph[]
      textLines?: string[]
    }[] = []
    const total = Math.max(1, pdfConvert.outputPageCount)
    const watermark = pdfConvert.watermarkRecipe()
    for (let i = 0; i < total; i++) {
      throwIfPdfExportAborted()
      pdfExportStatus.value = t('convert.pdf.exportDialog.rendering')
        .replace('{current}', String(i + 1))
        .replace('{total}', String(total))
      // Leave headroom for packaging after all pages are rasterized.
      const base = needsOcr ? 20 : 0
      const span = needsOcr ? 65 : 85
      pdfExportProgress.value = Math.round(base + ((i + 0.35) / total) * span)
      const pageEdit = pdfConvert.resolvedComposeEdit(i)
      const sourcePages = pdfConvert.pages
      const filtered = await materializeComposeSheetEdit(pageEdit, sourcePages)
      revokeFilterUrls.push(filtered.revoke)
      const sheet = buildPdfComposeSheet(filtered.pages, {
        paper: pdfConvert.paper,
        orientation: pdfConvert.orientation,
        sizePt: composeSizeOverride(),
        marginPt: pdfConvert.effectiveMarginPt(),
        stitchMode: pdfConvert.stitchMode,
        layoutId: pdfConvert.layoutId,
        exportMode: pdfConvert.exportMode,
        outputPageIndex: i,
        freePoses: pdfConvert.freePoses,
        freeSheets: pdfConvert.freeSheets,
      })
      throwIfPdfExportAborted()
      const first =
        pdfConvert.stitchMode === 'free'
          ? exportPages.find((page) => pdfConvert.freeSheets[i]?.includes(page.id))
          : exportPages[i * pdfConvert.cellsPerPage]

      if (kind === 'text') {
        sheets.push({
          blob: first?.blob ?? new Blob(),
          name: first?.name,
          textLines: textLinesForSheet(sheet.items, wordsById, textLinesById),
        })
      } else {
        // Content-sized tiles (no full-page letterbox baked into the image).
        const { tiles, watermarkBlob, watermarkTiles, watermarkBehind } =
          await rasterizePdfComposeTiles(sheet, {
            watermark,
            quality: 0.92,
            keepOriginalImage: pdfConvert.keepOriginalImage,
          })
        throwIfPdfExportAborted()
        const overlayBlob = await rasterizeComposeOverlays(
          pageEdit.overlays,
          sheet.paperW,
          sheet.paperH,
        )
        if (overlayBlob) {
          tiles.push({
            id: `compose-overlay-${i}`,
            blob: overlayBlob,
            left: 0,
            top: 0,
            width: sheet.paperW,
            height: sheet.paperH,
          })
        }
        const overlays =
          kind === 'mixed'
            ? overlayGlyphsForSheet(sheet.items, pageById, wordsById)
            : undefined
        sheets.push({
          tiles,
          watermarkBlob,
          watermarkTiles,
          watermarkBehind,
          name: first?.name,
          overlays,
        })
      }
      pdfExportProgress.value = Math.round(base + ((i + 1) / total) * span)
    }

    throwIfPdfExportAborted()
    pdfExportStatus.value = t('convert.pdf.exportDialog.building')
    pdfExportProgress.value = 90
    const fileStemName = fileStem(workspace.fileName || pdfConvert.pages[0]?.name || 'images')
    const common = {
      paper: pdfConvert.paper,
      orientation: pdfConvert.orientation,
      exportMode: pdfConvert.exportMode,
      exportKind: pdfConvert.exportKind,
      keepOriginalText: pdfConvert.keepOriginalText,
      fileStem: fileStemName,
      fontBytes: pdfFontBytes,
    }
    const result =
      exportTarget === 'word'
        ? await exportDocxFromSheetImages(sheets, common)
        : exportTarget === 'ppt'
          ? await exportPptxFromSheetImages(sheets, {
              exportMode: common.exportMode,
              exportKind: common.exportKind,
              keepOriginalText: common.keepOriginalText,
              fileStem: common.fileStem,
            })
          : await exportPdfFromSheetImages(sheets, common)
    throwIfPdfExportAborted()

    pdfExportFiles.value =
      result.mode === 'merge'
        ? [{ blob: result.blob, name: result.name }]
        : result.files.map((file) => ({ blob: file.blob, name: file.name }))
    pdfExportProgress.value = 100
    pdfExportStatus.value = t('convert.pdf.exportDialog.ready')
    // Let the bar land on 100% briefly before swapping to the checkmark.
    await new Promise<void>((resolve) => setTimeout(resolve, 220))
    throwIfPdfExportAborted()
    pdfExportPhase.value = 'done'
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      pdfExportPhase.value = 'cancelled'
      pdfExportStatus.value = t('convert.pdf.exportDialog.cancelled')
    } else {
      console.error(e)
      const msg =
        e instanceof ConvertActionError
          ? t(CONVERT_ERROR_KEY[e.code])
          : e instanceof Error && e.message
            ? e.message
            : t('convert.pdf.exportFailed')
      pdfExportPhase.value = 'error'
      pdfExportError.value = msg
      emit('error', msg)
    }
  } finally {
    revokePrepared?.()
    for (const revoke of revokeFilterUrls) revoke()
    pdfConvert.busy = false
    pdfExportAbort = false
  }
}

async function backToPreview(opts?: { syncStore?: boolean }) {
  animation.stopPlayback()
  editor.activeTool = null
  workspace.setMode('preview')
  workspace.markDirty(false)
  animation.clearCanvasDirty()
  api.setInteractive(false)
  leaveVisible.value = false
  // Static: reload objectUrl so browse never keeps in-edit canvas pixels after a
  // false-clean leave (e.g. old export cleared dirty). Skip GIF/APNG re-decode.
  if (opts?.syncStore && workspace.objectUrl && !animation.active) {
    try {
      await api.loadFromUrl(workspace.objectUrl)
    } catch {
      // Keep whatever is on stage if reload fails.
    }
  }
  // Wait until RightMenu unmounts and stage width recovers, then fit to window.
  await nextTick()
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  api.fitToView()
  // Resume browse autoplay for multi-frame animations.
  startAnimPlayback()
}

function leaveEdit() {
  // No edits → return immediately; do not prompt or re-decode the GIF/APNG.
  if (!workspace.dirty && !animation.canvasDirty) {
    void backToPreview({ syncStore: true })
    return
  }
  leaveVisible.value = true
}

async function applyCacheBlob(blob: Blob, opts?: { autoplay?: boolean }) {
  const kind = await detectAnimatedKind(blob)
  if (kind) {
    const ext = kind === 'gif' ? 'gif' : 'apng'
    const base = (workspace.fileName || 'image').replace(/\.[^.]+$/, '') || 'image'
    const file = new File([blob], `${base}.${ext}`, { type: mimeForAnimatedKind(kind) })
    // Leave/save restore paths start playback after fitToView.
    await openAnimatedFile(file, kind, { autoplay: opts?.autoplay ?? false })
    return
  }
  animation.clearFrames()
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

async function encodeCacheBlob() {
  if (animation.active) {
    await bakeAnimationSelection()
    return animation.encodeCurrent()
  }
  // Apply crop / annotations into the main image before caching.
  await api.commitPendingEdits()
  api.takePendingAdjustRecipe()
  return api.exportBlob('image/png', 1)
}

/**
 * Persist current canvas into workspace cache; stay in edit.
 * Does NOT replace editBaseline — leave「不保存」still restores enter-edit original.
 * Keeps dirty so 返回 still asks save/discard against that baseline.
 */
async function saveToCache() {
  const resumeAdjust = editor.activeTool === 'adjust'
  const savedShape = workspace.cropShape
  const savedRadius = workspace.cropCornerRadius
  const savedFree = workspace.cropIsFree
  const savedW = workspace.meta?.width
  const savedH = workspace.meta?.height
  try {
    const blob = await encodeCacheBlob()
    await applyCacheBlob(blob, { autoplay: false })
    // Checkpoint only — session discard baseline stays at enterEdit.
    workspace.markDirty()
    animation.clearCanvasDirty()
    api.setInteractive(true)
    await nextTick()
    if (resumeAdjust) {
      workspace.setCropStyle(savedShape, savedRadius)
      workspace.setCropIsFree(savedFree)
      await restartAdjustCropIfNeeded({
        shape: savedShape,
        cornerRadius: savedRadius,
        free: savedFree,
        width: workspace.meta?.width ?? savedW,
        height: workspace.meta?.height ?? savedH,
      })
    } else {
      await restartAdjustCropIfNeeded()
    }
    MessagePlugin.success('已保存到缓存')
  } catch (e) {
    const msg = e instanceof Error ? e.message : '保存失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  }
}

async function saveAndLeave() {
  leaveAction.value = 'save'
  leaveBusy.value = true
  try {
    const blob = await encodeCacheBlob()
    editBaseline.value = blob
    await applyCacheBlob(blob, { autoplay: false })
    await backToPreview()
    MessagePlugin.success('已保存到缓存')
  } catch (e) {
    const msg = e instanceof Error ? e.message : '保存失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  } finally {
    leaveBusy.value = false
    leaveAction.value = null
  }
}

async function discardAndLeave() {
  leaveAction.value = 'discard'
  leaveBusy.value = true
  const baseline = editBaseline.value
  // Close dialog immediately so the Save button never looks like it was chosen.
  leaveVisible.value = false
  try {
    // Drop edit chrome first; heavy GIF restore then happens in browse mode.
    animation.stopPlayback()
    editor.activeTool = null
    workspace.setMode('preview')
    workspace.markDirty(false)
    animation.clearCanvasDirty()
    api.setInteractive(false)
    if (baseline) await applyCacheBlob(baseline, { autoplay: false })
    await nextTick()
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    api.fitToView()
    startAnimPlayback()
  } catch (e) {
    const msg = e instanceof Error ? e.message : '恢复失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  } finally {
    leaveBusy.value = false
    leaveAction.value = null
  }
}

async function exportImage(format: ExportFormat) {
  try {
    let blob: Blob
    if (animation.active) {
      await bakeAnimationSelection()
      if (format === 'image/gif' || format === 'image/apng') {
        const kind: AnimatedKind = format === 'image/gif' ? 'gif' : 'apng'
        blob = await encodeAnimated(kind, animation.toEncodeFrames(), animation.loop)
      } else {
        blob = await api.exportBlob(format, 0.92)
      }
    } else {
      blob = await api.exportBlob(format, 0.92)
    }
    const name = renameWithExt(workspace.fileName || 'image', format)
    downloadBlob(blob, name)
    // Export downloads a file — do not clear dirty / skip the leave prompt.
    emit('saved', { blob, name, mime: format })
    MessagePlugin.success('已导出')
  } catch (e) {
    const msg = e instanceof Error ? e.message : '导出失败'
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

const CONVERT_ERROR_KEY: Record<ConvertErrorCode, MessageKey> = {
  'ocr-empty': 'convert.ocr.empty',
  'ocr-failed': 'convert.ocr.failed',
  'card-miss': 'convert.card.miss',
  'card-failed': 'convert.card.failed',
}

function fileStem(name: string) {
  return name.replace(/\.[^.]+$/, '') || 'image'
}

function convertBusyText(action: BrowseConvertAction): MessageKey {
  if (action === 'pdf') return 'convert.busy.pdf'
  if (action === 'ppt') return 'convert.busy.ppt'
  if (action === 'card') return 'convert.busy.card'
  if (action === 'scan') return 'convert.busy.scan'
  return 'convert.busy.ocr'
}

async function onConvertAction(action: BrowseConvertAction) {
  if (action === 'format') {
    convert.open('convert')
    return
  }
  if (action === 'pdf' || action === 'word' || action === 'ppt') {
    if (convertBusy.value || isComposeMode(workspace.mode)) return
    convertBusy.value = true
    try {
      if (action === 'pdf') await enterPdfMode()
      else if (action === 'word') await enterWordMode()
      else await enterPptMode()
    } catch (e) {
      const msg = e instanceof Error ? e.message : t('convert.failed')
      MessagePlugin.error(msg)
      emit('error', msg)
    } finally {
      convertBusy.value = false
    }
    return
  }
  if (!workspace.hasImage || convertBusy.value || isComposeMode(workspace.mode)) return
  convertBusy.value = true
  let loading = MessagePlugin.loading({
    content: t(convertBusyText(action)),
    duration: 0,
  })
  let done = ''
  try {
    await new Promise((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 0))
    })
    const png = await api.exportBlob('image/png', 1)
    const stem = fileStem(workspace.fileName || 'image')
    if (action === 'excel' || action === 'text') {
      if (!isOcrReady()) {
        MessagePlugin.close(loading)
        loading = MessagePlugin.loading({
          content: t('convert.pdf.exportDialog.ocrLoading'),
          duration: 0,
        })
        await ensureOcrReady()
        MessagePlugin.close(loading)
        loading = MessagePlugin.loading({
          content: t(convertBusyText(action)),
          duration: 0,
        })
      }
      const canvas = await blobToFlatCanvas(png, 2400)
      const recognized = await recognizeImage(canvas)
      if (action === 'text') {
        const body = (recognized.text || tableToLines(recognized.rows).join('\n')).trim()
        if (!body) throw new ConvertActionError('ocr-empty')
        extractedText.value = body
        textVisible.value = true
      } else {
        const lines = tableToLines(recognized.rows)
        if (!lines.length) throw new ConvertActionError('ocr-empty')
        downloadBlob(await tableToXlsx(recognized.rows), `${stem}.xlsx`)
        done = t('convert.done.excel')
      }
    } else if (action === 'card') {
      await applyCacheBlob(await extractCardBlob(png))
      api.fitToView()
      done = t('convert.done.card')
    } else if (action === 'scan') {
      await applyCacheBlob(await scanImageBlob(png))
      api.fitToView()
      done = t('convert.done.scan')
    }
  } catch (e) {
    if (!(e instanceof ConvertActionError)) console.error(e)
    const msg =
      e instanceof ConvertActionError
        ? t(CONVERT_ERROR_KEY[e.code])
        : e instanceof Error && e.message
          ? e.message
          : t('convert.failed')
    MessagePlugin.error(msg)
    emit('error', msg)
  } finally {
    MessagePlugin.close(loading)
    convertBusy.value = false
  }
  if (done) MessagePlugin.success(done)
}

async function copyExtractedText() {
  try {
    await navigator.clipboard.writeText(extractedText.value)
    MessagePlugin.success(t('convert.text.copied'))
  } catch {
    MessagePlugin.error(t('convert.failed'))
  }
}

function downloadExtractedText() {
  const blob = new Blob([extractedText.value], { type: 'text/plain;charset=utf-8' })
  downloadBlob(blob, `${fileStem(workspace.fileName || 'image')}.txt`)
}

function removeImage() {
  animation.clearFrames()
  pdfConvert.resetAll()
  workspace.clearImage()
  api.canvas.value?.clear()
  void clearSession()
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
  if (workspace.mode !== 'edit' && !isComposeMode(workspace.mode)) return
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
    // Browse: open as the document. Compose: append a page. Edit: paste as a sticker.
    if (isComposeMode(workspace.mode)) {
      await pdfSourceList.value?.importFiles([file])
      return
    }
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
  if (workspace.mode !== 'edit' && !isComposeMode(workspace.mode)) return
  if (editor.activeTool !== 'annotate' || !api.hasAnnotationClipboard()) return
  e.preventDefault()
  void api.pasteAnnotations()
}

watch(
  () =>
    [
      workspace.mode,
      pdfConvert.pages.map((page) => page.id).join(','),
      pdfConvert.paper,
      pdfConvert.orientation,
      pdfConvert.margin,
      pdfConvert.marginPt,
      pdfConvert.stitchMode,
      pdfConvert.layoutId,
      pdfConvert.exportMode,
      pdfConvert.outputPageIndex,
      pdfConvert.freeSheets.map((sheet) => sheet.join('+')).join('|'),
    ] as const,
  () => {
    if (!isComposeMode(workspace.mode)) return
    if (pdfConvert.composeSuspended) return
    if (!pdfConvert.outputPageCount) return
    void refreshPdfCompose()
  },
)

watch(
  () => pdfConvert.editScope,
  async (next, prev) => {
    if (!isComposeMode(workspace.mode) || next === prev) return
    captureComposeEdits(lastComposedPageIndex, prev)
    pdfConvert.reconcileEditScope(prev, next)
    lastComposeScope = next
    composeEditReplayLock = true
    try {
      await replayComposeEdits()
    } finally {
      composeEditReplayLock = false
    }
  },
)

let watermarkTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () =>
    [
      workspace.mode,
      pdfConvert.watermarkStyle,
      pdfConvert.watermarkText,
      pdfConvert.watermarkColor,
      pdfConvert.watermarkOpacity,
      pdfConvert.watermarkAngle,
      pdfConvert.watermarkSize,
      pdfConvert.watermarkSpacing,
      pdfConvert.watermarkPattern,
      pdfConvert.watermarkScope,
    ] as const,
  () => {
    if (watermarkTimer) clearTimeout(watermarkTimer)
    watermarkTimer = setTimeout(() => {
      watermarkTimer = null
      if (!isComposeMode(workspace.mode)) return
      void api.setPdfWatermarkOverlay(pdfConvert.watermarkRecipe())
    }, 80)
  },
)

watch(
  () => pdfConvert.outputPageCount,
  (count) => {
    if (!isComposeMode(workspace.mode)) return
    if (!count) {
      pdfConvert.setOutputPageIndex(0)
      return
    }
    if (pdfConvert.outputPageIndex > count - 1) {
      pdfConvert.setOutputPageIndex(count - 1)
    }
  },
)

/** §0 tool switch also bakes into selected animation frames. */
watch(
  () => editor.activeTool,
  async () => {
    if (skipToolBake || animationBusy) return
    if (isComposeMode(workspace.mode)) {
      captureComposeEdits()
      return
    }
    if (!animation.active || workspace.mode !== 'edit') return
    try {
      await nextTick()
      await bakeAnimationSelection()
    } catch {
      // Tool switch already applied canvas side; bake failure is non-fatal.
    }
  },
)

onMounted(async () => {
  syncThemeScope()
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('paste', onPaste)
  try {
    if (props.initialFile instanceof File) {
      finishSessionBoot()
      await openFile(props.initialFile)
    } else if (typeof props.initialFile === 'string' && props.initialFile) {
      finishSessionBoot()
      await openFromSrc(props.initialFile)
    } else if (sessionEnabled.value) {
      await restoreSession()
    } else {
      finishSessionBoot()
    }
  } finally {
    finishSessionBoot()
    emit('ready')
  }
})

onBeforeUnmount(() => {
  if (watermarkTimer) clearTimeout(watermarkTimer)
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
    :class="{ 'is-booting': sessionBooting }"
    @dragover.prevent
    @drop="onDrop"
  >
    <PreviewChrome
      v-if="!sessionBooting && isPreview"
      :embedded="embedded"
      :convert-busy="convertBusy || pdfConvert.busy"
      @edit="enterEdit"
      @print="printImage"
      @convert-action="onConvertAction"
      @compress="convert.open('compress')"
      @copy="copyImage"
      @remove="removeImage"
      @open="onPick"
    />
    <PdfConvertChrome
      v-else-if="!sessionBooting && isCompose"
      :embedded="embedded"
      :kind="composeChromeKind"
      @back="leaveComposeMode"
      @reset="resetComposeWorkspace"
      @switch="switchComposeKind"
      @export="runComposeExport"
    />
    <EditChrome
      v-else-if="!sessionBooting"
      :embedded="embedded"
      @back="leaveEdit"
      @undo="api.history.undo()"
      @redo="api.history.redo()"
      @save="saveToCache"
      @export="exportImage"
      @delete="api.deleteActive()"
    />

    <div class="body">
      <PdfSourceList
        v-if="!sessionBooting && isCompose"
        ref="pdfSourceList"
        @empty="onPdfSourcesEmpty"
        @compose="refreshPdfCompose"
      />
      <FrameSourceList
        v-else-if="!sessionBooting && showFrameList"
        @select="onAnimationSelect"
        @reorder="onAnimationReorder"
        @add-blank="onAnimationAddBlank"
        @add-files="onAnimationAddFiles"
        @duplicate="onAnimationDuplicate"
        @remove="onAnimationRemove"
        @delay-change="onAnimationDelayChange"
        @loop-change="onAnimationLoopChange"
      />
      <div class="main-column">
        <div ref="stageBox" class="stage-wrap">
          <CanvasStage />
          <EmptyDropzone
            v-if="!sessionBooting && !workspace.hasImage && !isCompose"
            @open="onPick"
          />
        </div>
        <BottomStatusBar
          v-if="!sessionBooting"
          @zoom-in="zoomBy(1.1)"
          @zoom-out="zoomBy(1 / 1.1)"
          @fit="api.fitToView()"
          @fullscreen="toggleFullscreen"
          @zoom-to="zoomTo"
          @anim-play-toggle="onStatusAnimPlayToggle"
          @anim-prev="onStatusAnimStep(-1)"
          @anim-next="onStatusAnimStep(1)"
          @anim-first="onStatusAnimJump(0)"
          @anim-last="onStatusAnimJump(animation.frameCount - 1)"
          @anim-replay="onStatusAnimReplay"
        />
      </div>
      <RightMenu v-if="!sessionBooting && showRightMenu" />
    </div>

    <div
      v-if="sessionBooting"
      class="session-boot"
      role="status"
      aria-live="polite"
      :aria-label="t('session.restoring')"
    />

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
        <t-button
          theme="primary"
          :loading="leaveBusy && leaveAction === 'save'"
          :disabled="leaveBusy"
          @click="saveAndLeave"
        >
          {{ t('leave.save') }}
        </t-button>
        <t-button
          theme="default"
          variant="outline"
          :loading="leaveBusy && leaveAction === 'discard'"
          :disabled="leaveBusy"
          @click="discardAndLeave"
        >
          {{ t('leave.discard') }}
        </t-button>
        <t-button theme="default" variant="outline" :disabled="leaveBusy" @click="leaveVisible = false">
          {{ t('leave.cancel') }}
        </t-button>
      </div>
    </t-dialog>
    <ConvertDialog />
    <PdfExportDialog
      v-model:visible="pdfExportVisible"
      :phase="pdfExportPhase"
      :progress="pdfExportProgress"
      :status="pdfExportStatus"
      :error="pdfExportError"
      :download-label="pdfExportDownloadLabel"
      @cancel="cancelPdfExport"
      @download="downloadPdfExportFiles"
      @close="closePdfExportDialog"
    />
    <BatchProgressDialog
      :visible="adjustBatchVisible"
      :progress="adjustBatchProgress"
      :status="adjustBatchStatus"
    />
    <t-dialog
      v-model:visible="textVisible"
      :header="t('convert.text.title')"
      width="560px"
      :footer="false"
    >
      <textarea class="text-out" readonly :value="extractedText" />
      <p class="text-hint">{{ t('convert.text.hint') }}</p>
      <div class="leave-actions">
        <t-button theme="primary" @click="copyExtractedText">{{ t('convert.text.copy') }}</t-button>
        <t-button variant="outline" @click="downloadExtractedText">
          {{ t('convert.text.download') }}
        </t-button>
      </div>
    </t-dialog>
    <input ref="fileInput" type="file" :accept="OPEN_ACCEPT" hidden @change="onFileChange" />
  </div>
</template>

<style scoped>
.workspace {
  min-height: 100%;
  position: relative;
}
.session-boot {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: var(--tt-workspace-bg);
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
.text-out {
  width: 100%;
  min-height: 220px;
  resize: vertical;
  box-sizing: border-box;
  border: 1px solid var(--tt-border);
  border-radius: 8px;
  background: var(--tt-workspace-bg);
  color: var(--tt-text);
  padding: 10px 12px;
  font: inherit;
  line-height: 1.55;
}
.text-hint {
  margin: 8px 0 16px;
  color: var(--tt-text-secondary);
  font-size: 12px;
  line-height: 1.5;
}
</style>
