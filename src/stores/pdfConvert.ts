import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type {
  PdfExportKind,
  PdfExportMode,
  PdfLayoutId,
  PdfMarginPreset,
  PdfOrientation,
  PdfPaperSize,
  PdfStitchMode,
  PdfWatermarkMode,
  PdfWatermarkPattern,
  PdfWatermarkScope,
  PdfWatermarkStyle,
} from '@/utils/pdfLayouts'
import {
  cellsPerOutputPage,
  DEFAULT_PDF_WATERMARK,
  normalizePdfWatermarkScope,
  MARGIN_PT,
  marginPresetForPt,
  normalizePdfExportKind,
  resolveMarginPt,
} from '@/utils/pdfLayouts'
import {
  cloneComposeSheetEdit,
  clonePageEditMap,
  emptyComposeSheetEdit,
  remapPageEditMapAfterInsert,
  remapPageEditMapAfterRemove,
  resolveComposeEditForPage,
  type ComposeSheetEdit,
} from '@/utils/composeEditStack'

export type PdfPageItem = {
  id: string
  name: string
  url: string
  width: number
  height: number
  /** Monotonic import / selection order (stable across renames). */
  seq: number
  /** Owned blob for export; revoked with the page. */
  blob: Blob
}

/**
 * How the source list is ordered.
 * `custom` = current manual / received order (via `seq`); name modes re-sort by filename.
 * Native file-picker click order is unavailable on Web — desktop can add “selection order” later.
 */
export type PdfPageSortMode = 'custom' | 'name' | 'nameDesc'

/** Free-stitch pose on the PDF paper (document px, center origin). */
export type PdfFreePose = {
  left: number
  top: number
  scaleX: number
  scaleY: number
  angle: number
}

/** Whether annotate / filter / tone edits target the current sheet or every sheet. */
export type PdfEditScope = 'page' | 'all'

const DEFAULTS = {
  stitchMode: 'template' as PdfStitchMode,
  layoutId: '1x1' as PdfLayoutId,
  paper: 'A4' as PdfPaperSize,
  orientation: 'portrait' as PdfOrientation,
  margin: 'wide' as PdfMarginPreset,
  marginPt: MARGIN_PT.wide,
  watermarkStyle: DEFAULT_PDF_WATERMARK.style,
  watermarkMode: DEFAULT_PDF_WATERMARK.mode,
  watermarkScope: DEFAULT_PDF_WATERMARK.scope,
  watermarkText: DEFAULT_PDF_WATERMARK.text,
  watermarkColor: DEFAULT_PDF_WATERMARK.color,
  watermarkOpacity: DEFAULT_PDF_WATERMARK.opacity,
  watermarkAngle: DEFAULT_PDF_WATERMARK.angle,
  watermarkSize: DEFAULT_PDF_WATERMARK.size,
  watermarkSpacing: DEFAULT_PDF_WATERMARK.spacing,
  watermarkPattern: DEFAULT_PDF_WATERMARK.pattern,
  exportMode: 'merge' as PdfExportMode,
  exportKind: 'image' as PdfExportKind,
  /** When exportKind is mixed (图文型): keep OCR text painted over the original glyphs. */
  keepOriginalText: true,
  /**
   * Bake tiles at native pixel size; export still places them at the on-page display
   * rect so PDF/Word/PPT can re-scale without quality loss from fit-to-cell resampling.
   */
  keepOriginalImage: false,
  editScope: 'page' as PdfEditScope,
  exportFontFamily: 'LXGW975HazyGoSC',
}

let pageSeq = 0

export const usePdfConvertStore = defineStore('pdfConvert', () => {
  const pages = ref<PdfPageItem[]>([])
  const stitchMode = ref<PdfStitchMode>(DEFAULTS.stitchMode)
  const layoutId = ref<PdfLayoutId>(DEFAULTS.layoutId)
  const paper = ref<PdfPaperSize>(DEFAULTS.paper)
  const orientation = ref<PdfOrientation>(DEFAULTS.orientation)
  const margin = ref<PdfMarginPreset>(DEFAULTS.margin)
  const marginPt = ref(DEFAULTS.marginPt)
  const watermarkStyle = ref<PdfWatermarkStyle>(DEFAULTS.watermarkStyle)
  const watermarkMode = ref<PdfWatermarkMode>(DEFAULTS.watermarkMode)
  const watermarkScope = ref<PdfWatermarkScope>(DEFAULTS.watermarkScope)
  const watermarkText = ref(DEFAULTS.watermarkText)
  const watermarkColor = ref(DEFAULTS.watermarkColor)
  const watermarkOpacity = ref(DEFAULTS.watermarkOpacity)
  const watermarkAngle = ref(DEFAULTS.watermarkAngle)
  const watermarkSize = ref(DEFAULTS.watermarkSize)
  const watermarkSpacing = ref(DEFAULTS.watermarkSpacing)
  const watermarkPattern = ref<PdfWatermarkPattern>(DEFAULTS.watermarkPattern)
  const exportMode = ref<PdfExportMode>(DEFAULTS.exportMode)
  const exportKind = ref<PdfExportKind>(DEFAULTS.exportKind)
  const keepOriginalText = ref(DEFAULTS.keepOriginalText)
  const keepOriginalImage = ref(DEFAULTS.keepOriginalImage)
  const exportFontFamily = ref(DEFAULTS.exportFontFamily)
  const exportFontFileName = ref('')
  const exportFontBlob = ref<Blob | null>(null)
  const busy = ref(false)
  /**
   * When true, WorkspacePage skips auto compose refreshes (batch import).
   * Caller must refresh once afterward if the current sheet actually changed.
   */
  const composeSuspended = ref(false)
  /** Current source-list sort; default is name ascending. */
  const sortMode = ref<PdfPageSortMode>('name')
  /** 0-based index into composed PDF output sheets. */
  const outputPageIndex = ref(0)
  const freePoses = ref<Record<string, PdfFreePose>>({})
  /**
   * Free-stitch output pages: each entry is the ordered list of source ids on that sheet.
   * Empty until free mode is used; then always ≥1 sheet while free stitch stays active.
   */
  const freeSheets = ref<string[][]>([])
  const activeSourceId = ref<string | null>(null)
  const editScope = ref<PdfEditScope>(DEFAULTS.editScope)
  const composeAllEdit = ref<ComposeSheetEdit>(emptyComposeSheetEdit())
  const composePageEdits = ref<Record<string, ComposeSheetEdit>>({})

  const pageCount = computed(() => pages.value.length)
  const cellsPerPage = computed(() =>
    cellsPerOutputPage({
      stitchMode: stitchMode.value,
      layoutId: layoutId.value,
      exportMode: exportMode.value,
    }),
  )
  const outputPageCount = computed(() => {
    if (stitchMode.value === 'free') return freeSheets.value.length
    const n = pages.value.length
    if (!n) return 0
    return Math.ceil(n / cellsPerPage.value)
  })

  /** Source ids placed on the currently viewed free-stitch sheet. */
  const currentFreeSheetIds = computed(() => {
    if (stitchMode.value !== 'free') return [] as string[]
    return freeSheets.value[outputPageIndex.value] ?? []
  })

  function revokePage(page: PdfPageItem) {
    URL.revokeObjectURL(page.url)
  }

  function clearPages() {
    for (const page of pages.value) revokePage(page)
    pages.value = []
    outputPageIndex.value = 0
    freePoses.value = {}
    freeSheets.value = []
    activeSourceId.value = null
    sortMode.value = 'name'
    composeAllEdit.value = emptyComposeSheetEdit()
    composePageEdits.value = {}
  }

  function setOutputPageIndex(next: number) {
    const max = Math.max(0, outputPageCount.value - 1)
    outputPageIndex.value = Math.min(max, Math.max(0, Math.round(next)))
  }

  /** Pose key is `${sheetIndex}:${sourceId}` so one source can differ per page. */
  function freePoseKey(sheetIndex: number, sourceId: string) {
    return `${sheetIndex}:${sourceId}`
  }

  function setFreePose(id: string, pose: PdfFreePose, sheetIndex = outputPageIndex.value) {
    const key = freePoseKey(sheetIndex, id)
    freePoses.value = { ...freePoses.value, [key]: pose }
  }

  function getFreePose(id: string, sheetIndex = outputPageIndex.value): PdfFreePose | undefined {
    return freePoses.value[freePoseKey(sheetIndex, id)]
  }

  function stripPosesForSource(id: string) {
    if (!Object.keys(freePoses.value).length) return
    const next: Record<string, PdfFreePose> = {}
    const suffix = `:${id}`
    for (const [key, pose] of Object.entries(freePoses.value)) {
      if (key.endsWith(suffix)) continue
      next[key] = pose
    }
    freePoses.value = next
  }

  function remapFreePosesAfterSheetRemoved(removedIndex: number) {
    if (!Object.keys(freePoses.value).length) return
    const next: Record<string, PdfFreePose> = {}
    for (const [key, pose] of Object.entries(freePoses.value)) {
      const sep = key.indexOf(':')
      if (sep < 0) continue
      const sheet = Number(key.slice(0, sep))
      if (!Number.isFinite(sheet)) continue
      if (sheet === removedIndex) continue
      const sourceId = key.slice(sep + 1)
      const newSheet = sheet > removedIndex ? sheet - 1 : sheet
      next[freePoseKey(newSheet, sourceId)] = pose
    }
    freePoses.value = next
  }

  function remapFreePosesAfterSheetInserted(insertedIndex: number) {
    if (!Object.keys(freePoses.value).length) return
    const next: Record<string, PdfFreePose> = {}
    for (const [key, pose] of Object.entries(freePoses.value)) {
      const sep = key.indexOf(':')
      if (sep < 0) continue
      const sheet = Number(key.slice(0, sep))
      if (!Number.isFinite(sheet)) continue
      const sourceId = key.slice(sep + 1)
      const newSheet = sheet >= insertedIndex ? sheet + 1 : sheet
      next[freePoseKey(newSheet, sourceId)] = pose
    }
    freePoses.value = next
  }

  function setActiveSourceId(id: string | null) {
    activeSourceId.value = id
  }

  function setEditScope(scope: PdfEditScope) {
    editScope.value = scope === 'all' ? 'all' : 'page'
  }

  function storeComposeEdit(scope: PdfEditScope, pageIndex: number, edit: ComposeSheetEdit) {
    const next = cloneComposeSheetEdit(edit)
    if (scope === 'all') {
      composeAllEdit.value = next
      return
    }
    composePageEdits.value = {
      ...composePageEdits.value,
      [String(Math.max(0, Math.round(pageIndex)))]: next,
    }
  }

  function resolvedComposeEdit(pageIndex = outputPageIndex.value) {
    return resolveComposeEditForPage({
      scope: editScope.value,
      pageIndex,
      allEdit: composeAllEdit.value,
      pageEdits: composePageEdits.value,
    })
  }

  function reconcileEditScope(prev: PdfEditScope, next: PdfEditScope) {
    if (prev === next) return
    if (prev === 'all' && next === 'page') {
      const shared = cloneComposeSheetEdit(composeAllEdit.value)
      const map: Record<string, ComposeSheetEdit> = {}
      const count = Math.max(outputPageCount.value, 1)
      for (let i = 0; i < count; i++) map[String(i)] = cloneComposeSheetEdit(shared)
      composePageEdits.value = map
      return
    }
    if (prev === 'page' && next === 'all') {
      const local = composePageEdits.value[String(outputPageIndex.value)]
      if (local) composeAllEdit.value = cloneComposeSheetEdit(local)
    }
  }

  /** Ensure freeSheets exists when entering / staying in free stitch. */
  function ensureFreeSheets() {
    if (freeSheets.value.length) return
    freeSheets.value = pages.value.length
      ? pages.value.map((page) => [page.id])
      : [[]]
    outputPageIndex.value = Math.min(
      outputPageIndex.value,
      Math.max(0, freeSheets.value.length - 1),
    )
  }

  function setStitchMode(mode: PdfStitchMode) {
    stitchMode.value = mode
    if (mode === 'free') ensureFreeSheets()
  }

  /** Insert an empty sheet before or after the current page, then jump to it. */
  function insertFreeSheet(where: 'before' | 'after') {
    ensureFreeSheets()
    const cur = Math.min(outputPageIndex.value, Math.max(0, freeSheets.value.length - 1))
    const insertAt = where === 'before' ? cur : cur + 1
    const sheets = [...freeSheets.value]
    sheets.splice(insertAt, 0, [])
    freeSheets.value = sheets
    remapFreePosesAfterSheetInserted(insertAt)
    composePageEdits.value = remapPageEditMapAfterInsert(composePageEdits.value, insertAt)
    outputPageIndex.value = insertAt
  }

  /** Remove an output sheet; keeps at least one (possibly empty) sheet. */
  function removeFreeSheet(index = outputPageIndex.value) {
    ensureFreeSheets()
    if (freeSheets.value.length <= 1) {
      freeSheets.value = [[]]
      freePoses.value = {}
      outputPageIndex.value = 0
      return
    }
    const clamped = Math.min(Math.max(0, index), freeSheets.value.length - 1)
    const next = freeSheets.value.filter((_, i) => i !== clamped)
    freeSheets.value = next
    remapFreePosesAfterSheetRemoved(clamped)
    composePageEdits.value = remapPageEditMapAfterRemove(composePageEdits.value, clamped)
    if (outputPageIndex.value >= next.length) {
      outputPageIndex.value = next.length - 1
    } else if (outputPageIndex.value > clamped) {
      outputPageIndex.value -= 1
    }
  }

  /**
   * Place a source on the current free sheet. The same source may sit on multiple
   * sheets; each sheet keeps its own pose. Already-on-page click only activates it.
   */
  function addSourceToCurrentSheet(id: string) {
    if (!pages.value.some((page) => page.id === id)) return
    ensureFreeSheets()
    const idx = Math.min(outputPageIndex.value, freeSheets.value.length - 1)
    if (freeSheets.value[idx]?.includes(id)) {
      activeSourceId.value = id
      return
    }
    const sheets = freeSheets.value.map((sheet) => [...sheet])
    sheets[idx] = [...sheets[idx], id]
    freeSheets.value = sheets
    activeSourceId.value = id
  }

  /**
   * Append a new free-stitch page containing this source (does not change
   * the current page index — used by batch import so the live stage stays put).
   */
  function appendFreeSheetWithSource(id: string) {
    if (!pages.value.some((page) => page.id === id)) return
    if (!freeSheets.value.length) {
      freeSheets.value = [[id]]
    } else if (!freeSheets.value.some((sheet) => sheet.includes(id))) {
      freeSheets.value = [...freeSheets.value, [id]]
    }
    activeSourceId.value = id
  }

  /** Signature of images currently shown on the active output page. */
  function currentSheetSignature() {
    if (stitchMode.value === 'free') {
      return (freeSheets.value[outputPageIndex.value] ?? []).join(',')
    }
    const per = Math.max(1, cellsPerPage.value)
    const start = outputPageIndex.value * per
    return pages.value
      .slice(start, start + per)
      .map((page) => page.id)
      .join(',')
  }

  /** First source image on the active output page (filter / tone thumbnails). */
  function currentSheetFirstPage(): PdfPageItem | null {
    if (stitchMode.value === 'free') {
      const id = freeSheets.value[outputPageIndex.value]?.[0]
      if (!id) return null
      return pages.value.find((page) => page.id === id) ?? null
    }
    const per = Math.max(1, cellsPerPage.value)
    const start = outputPageIndex.value * per
    return pages.value[start] ?? null
  }

  function setComposeSuspended(next: boolean) {
    composeSuspended.value = next
  }

  function stripSourceFromFreeSheets(id: string) {
    if (!freeSheets.value.length) return
    freeSheets.value = freeSheets.value.map((sheet) => sheet.filter((sid) => sid !== id))
  }

  function resetSettings() {
    stitchMode.value = DEFAULTS.stitchMode
    layoutId.value = DEFAULTS.layoutId
    paper.value = DEFAULTS.paper
    orientation.value = DEFAULTS.orientation
    margin.value = DEFAULTS.margin
    marginPt.value = DEFAULTS.marginPt
    watermarkStyle.value = DEFAULTS.watermarkStyle
    watermarkMode.value = DEFAULTS.watermarkMode
    watermarkScope.value = DEFAULTS.watermarkScope
    watermarkText.value = DEFAULTS.watermarkText
    watermarkColor.value = DEFAULTS.watermarkColor
    watermarkOpacity.value = DEFAULTS.watermarkOpacity
    watermarkAngle.value = DEFAULTS.watermarkAngle
    watermarkSize.value = DEFAULTS.watermarkSize
    watermarkSpacing.value = DEFAULTS.watermarkSpacing
    watermarkPattern.value = DEFAULTS.watermarkPattern
    exportMode.value = DEFAULTS.exportMode
    exportKind.value = DEFAULTS.exportKind
    keepOriginalText.value = DEFAULTS.keepOriginalText
    keepOriginalImage.value = DEFAULTS.keepOriginalImage
    exportFontFamily.value = DEFAULTS.exportFontFamily
    exportFontFileName.value = ''
    exportFontBlob.value = null
    editScope.value = DEFAULTS.editScope
  }

  function setExportFontFile(blob: Blob | null, name = '') {
    exportFontBlob.value = blob
    exportFontFileName.value = blob ? name : ''
  }

  function clearExportFontFile() {
    setExportFontFile(null)
  }

  function setMarginPreset(preset: PdfMarginPreset) {
    margin.value = preset
    if (preset !== 'custom') marginPt.value = MARGIN_PT[preset]
  }

  /** Set margin from PDF points; snaps to a named preset when exact. */
  function setMarginPt(pt: number) {
    const next = resolveMarginPt('custom', pt)
    marginPt.value = next
    margin.value = marginPresetForPt(next)
  }

  function effectiveMarginPt() {
    return resolveMarginPt(margin.value, marginPt.value)
  }

  function setWatermarkStyle(style: PdfWatermarkStyle) {
    watermarkStyle.value = style
    if (style !== 'none' && !watermarkText.value.trim()) {
      watermarkText.value = DEFAULT_PDF_WATERMARK.text
    }
  }

  function watermarkRecipe() {
    return {
      style: watermarkStyle.value,
      mode: watermarkMode.value,
      scope: watermarkScope.value,
      text: watermarkText.value,
      color: watermarkColor.value,
      opacity: watermarkOpacity.value,
      angle: watermarkAngle.value,
      size: watermarkSize.value,
      spacing: watermarkSpacing.value,
      pattern: watermarkPattern.value,
    }
  }

  function resetAll() {
    clearPages()
    resetSettings()
  }

  async function addFromBlob(blob: Blob, name: string) {
    const bitmap = await createImageBitmap(blob)
    const url = URL.createObjectURL(blob)
    const seq = ++pageSeq
    const item: PdfPageItem = {
      id: `pdf-page-${seq}`,
      name: name || `page-${seq}.png`,
      url,
      width: bitmap.width,
      height: bitmap.height,
      seq,
      blob,
    }
    bitmap.close()
    pages.value = [...pages.value, item]
    return item
  }

  /**
   * Replace the PDF workspace from a session snapshot (refresh restore).
   * Preserves page ids so freeSheets / freePoses keep working.
   */
  function hydrateFromSession(input: {
    pages: Array<{
      id: string
      name: string
      width: number
      height: number
      seq: number
      blob: Blob
    }>
    stitchMode: PdfStitchMode
    layoutId: PdfLayoutId
    paper: PdfPaperSize
    orientation: PdfOrientation
    margin: PdfMarginPreset
    marginPt: number
    watermarkStyle: PdfWatermarkStyle
    watermarkMode: PdfWatermarkMode
    watermarkScope?: PdfWatermarkScope
    watermarkText: string
    watermarkColor: string
    watermarkOpacity: number
    watermarkAngle: number
    watermarkSize: number
    watermarkSpacing: number
    watermarkPattern: PdfWatermarkPattern
    exportMode: PdfExportMode
    exportKind: PdfExportKind
    keepOriginalText?: boolean
    keepOriginalImage?: boolean
    exportFontFamily?: string
    exportFontFileName?: string
    exportFontBlob?: Blob | null
    editScope: PdfEditScope
    composeAllEdit?: ComposeSheetEdit
    composePageEdits?: Record<string, ComposeSheetEdit>
    sortMode: PdfPageSortMode
    outputPageIndex: number
    freePoses: Record<string, PdfFreePose>
    freeSheets: string[][]
    activeSourceId: string | null
  }) {
    clearPages()
    const nextPages: PdfPageItem[] = input.pages.map((page) => ({
      id: page.id,
      name: page.name,
      width: page.width,
      height: page.height,
      seq: page.seq,
      blob: page.blob,
      url: URL.createObjectURL(page.blob),
    }))
    pages.value = nextPages
    let maxSeq = pageSeq
    for (const page of nextPages) {
      if (page.seq > maxSeq) maxSeq = page.seq
      const match = /^pdf-page-(\d+)$/.exec(page.id)
      if (match) {
        const n = Number(match[1])
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n
      }
    }
    pageSeq = maxSeq

    stitchMode.value = input.stitchMode
    layoutId.value = input.layoutId
    paper.value = input.paper
    orientation.value = input.orientation
    margin.value = input.margin
    marginPt.value = input.marginPt
    watermarkStyle.value = input.watermarkStyle
    watermarkMode.value = input.watermarkMode
    watermarkScope.value = normalizePdfWatermarkScope(input.watermarkScope)
    watermarkText.value = input.watermarkText
    watermarkColor.value = input.watermarkColor
    watermarkOpacity.value = input.watermarkOpacity
    watermarkAngle.value = input.watermarkAngle
    watermarkSize.value = input.watermarkSize
    watermarkSpacing.value = input.watermarkSpacing
    watermarkPattern.value = input.watermarkPattern
    exportMode.value = input.exportMode
    exportKind.value = normalizePdfExportKind(input.exportKind)
    keepOriginalText.value = input.keepOriginalText ?? DEFAULTS.keepOriginalText
    keepOriginalImage.value = input.keepOriginalImage ?? DEFAULTS.keepOriginalImage
    exportFontFamily.value = input.exportFontFamily || DEFAULTS.exportFontFamily
    exportFontBlob.value = input.exportFontBlob ?? null
    exportFontFileName.value = input.exportFontBlob ? input.exportFontFileName || '' : ''
    editScope.value = input.editScope
    composeAllEdit.value = cloneComposeSheetEdit(input.composeAllEdit)
    composePageEdits.value = clonePageEditMap(input.composePageEdits)
    sortMode.value = input.sortMode
    freePoses.value = { ...input.freePoses }
    freeSheets.value = input.freeSheets.map((sheet) => [...sheet])
    activeSourceId.value = input.activeSourceId
    outputPageIndex.value = Math.max(0, Math.round(input.outputPageIndex))
  }

  function snapshotForSession() {
    return {
      pages: pages.value.map((page) => ({
        id: page.id,
        name: page.name,
        width: page.width,
        height: page.height,
        seq: page.seq,
        blob: page.blob,
      })),
      stitchMode: stitchMode.value,
      layoutId: layoutId.value,
      paper: paper.value,
      orientation: orientation.value,
      margin: margin.value,
      marginPt: marginPt.value,
      watermarkStyle: watermarkStyle.value,
      watermarkMode: watermarkMode.value,
      watermarkScope: watermarkScope.value,
      watermarkText: watermarkText.value,
      watermarkColor: watermarkColor.value,
      watermarkOpacity: watermarkOpacity.value,
      watermarkAngle: watermarkAngle.value,
      watermarkSize: watermarkSize.value,
      watermarkSpacing: watermarkSpacing.value,
      watermarkPattern: watermarkPattern.value,
      exportMode: exportMode.value,
      exportKind: exportKind.value,
      keepOriginalText: keepOriginalText.value,
      keepOriginalImage: keepOriginalImage.value,
      exportFontFamily: exportFontFamily.value,
      exportFontFileName: exportFontFileName.value,
      exportFontBlob: exportFontBlob.value,
      editScope: editScope.value,
      composeAllEdit: cloneComposeSheetEdit(composeAllEdit.value),
      composePageEdits: clonePageEditMap(composePageEdits.value),
      sortMode: sortMode.value,
      outputPageIndex: outputPageIndex.value,
      freePoses: { ...freePoses.value },
      freeSheets: freeSheets.value.map((sheet) => [...sheet]),
      activeSourceId: activeSourceId.value,
    }
  }

  function removePage(id: string) {
    const next: PdfPageItem[] = []
    for (const page of pages.value) {
      if (page.id === id) revokePage(page)
      else next.push(page)
    }
    pages.value = next
    stripSourceFromFreeSheets(id)
    stripPosesForSource(id)
    if (!next.length) {
      freeSheets.value = []
      freePoses.value = {}
      outputPageIndex.value = 0
      activeSourceId.value = null
    }
  }

  function sortPages(mode: PdfPageSortMode) {
    const next = [...pages.value]
    if (mode === 'custom') {
      next.sort((a, b) => a.seq - b.seq)
    } else if (mode === 'name') {
      next.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
      )
    } else {
      next.sort((a, b) =>
        b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: 'base' }),
      )
    }
    pages.value = next
    sortMode.value = mode
  }

  /**
   * Drag-reorder the source list. Renumbers `seq` and switches to custom order.
   */
  function movePage(fromIndex: number, toIndex: number) {
    const from = Math.max(0, Math.min(pages.value.length - 1, Math.round(fromIndex)))
    const to = Math.max(0, Math.min(pages.value.length - 1, Math.round(toIndex)))
    if (from === to) return
    const next = [...pages.value]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    pages.value = next.map((page, index) => ({ ...page, seq: index + 1 }))
    sortMode.value = 'custom'
  }

  return {
    pages,
    stitchMode,
    layoutId,
    paper,
    orientation,
    margin,
    marginPt,
    watermarkStyle,
    watermarkMode,
    watermarkScope,
    watermarkText,
    watermarkColor,
    watermarkOpacity,
    watermarkAngle,
    watermarkSize,
    watermarkSpacing,
    watermarkPattern,
    exportMode,
    exportKind,
    keepOriginalText,
    keepOriginalImage,
    exportFontFamily,
    exportFontFileName,
    exportFontBlob,
    setExportFontFile,
    clearExportFontFile,
    busy,
    composeSuspended,
    sortMode,
    outputPageIndex,
    freePoses,
    freeSheets,
    activeSourceId,
    editScope,
    composeAllEdit,
    composePageEdits,
    pageCount,
    cellsPerPage,
    outputPageCount,
    currentFreeSheetIds,
    clearPages,
    resetSettings,
    resetAll,
    addFromBlob,
    hydrateFromSession,
    snapshotForSession,
    removePage,
    sortPages,
    movePage,
    setOutputPageIndex,
    setFreePose,
    getFreePose,
    freePoseKey,
    setActiveSourceId,
    setEditScope,
    storeComposeEdit,
    resolvedComposeEdit,
    reconcileEditScope,
    setStitchMode,
    ensureFreeSheets,
    insertFreeSheet,
    removeFreeSheet,
    addSourceToCurrentSheet,
    appendFreeSheetWithSource,
    currentSheetSignature,
    currentSheetFirstPage,
    setComposeSuspended,
    setMarginPreset,
    setMarginPt,
    effectiveMarginPt,
    setWatermarkStyle,
    watermarkRecipe,
  }
})
