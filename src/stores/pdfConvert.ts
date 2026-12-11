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
  PdfWatermarkStyle,
} from '@/utils/pdfLayouts'
import {
  cellsPerOutputPage,
  DEFAULT_PDF_WATERMARK,
  MARGIN_PT,
  marginPresetForPt,
  resolveMarginPt,
} from '@/utils/pdfLayouts'

export type PdfPageItem = {
  id: string
  name: string
  url: string
  width: number
  height: number
  /** Owned blob for export; revoked with the page. */
  blob: Blob
}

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
  watermarkText: DEFAULT_PDF_WATERMARK.text,
  watermarkColor: DEFAULT_PDF_WATERMARK.color,
  watermarkOpacity: DEFAULT_PDF_WATERMARK.opacity,
  watermarkAngle: DEFAULT_PDF_WATERMARK.angle,
  watermarkSize: DEFAULT_PDF_WATERMARK.size,
  watermarkSpacing: DEFAULT_PDF_WATERMARK.spacing,
  watermarkPattern: DEFAULT_PDF_WATERMARK.pattern,
  exportMode: 'merge' as PdfExportMode,
  exportKind: 'image' as PdfExportKind,
  editScope: 'page' as PdfEditScope,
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
  const watermarkText = ref(DEFAULTS.watermarkText)
  const watermarkColor = ref(DEFAULTS.watermarkColor)
  const watermarkOpacity = ref(DEFAULTS.watermarkOpacity)
  const watermarkAngle = ref(DEFAULTS.watermarkAngle)
  const watermarkSize = ref(DEFAULTS.watermarkSize)
  const watermarkSpacing = ref(DEFAULTS.watermarkSpacing)
  const watermarkPattern = ref<PdfWatermarkPattern>(DEFAULTS.watermarkPattern)
  const exportMode = ref<PdfExportMode>(DEFAULTS.exportMode)
  const exportKind = ref<PdfExportKind>(DEFAULTS.exportKind)
  const busy = ref(false)
  /** 0-based index into composed PDF output sheets. */
  const outputPageIndex = ref(0)
  const freePoses = ref<Record<string, PdfFreePose>>({})
  const activeSourceId = ref<string | null>(null)
  const editScope = ref<PdfEditScope>(DEFAULTS.editScope)

  const pageCount = computed(() => pages.value.length)
  const cellsPerPage = computed(() =>
    cellsPerOutputPage({
      stitchMode: stitchMode.value,
      layoutId: layoutId.value,
      exportMode: exportMode.value,
    }),
  )
  const outputPageCount = computed(() => {
    const n = pages.value.length
    if (!n) return 0
    return Math.ceil(n / cellsPerPage.value)
  })

  function revokePage(page: PdfPageItem) {
    URL.revokeObjectURL(page.url)
  }

  function clearPages() {
    for (const page of pages.value) revokePage(page)
    pages.value = []
    outputPageIndex.value = 0
    freePoses.value = {}
    activeSourceId.value = null
  }

  function setOutputPageIndex(next: number) {
    const max = Math.max(0, outputPageCount.value - 1)
    outputPageIndex.value = Math.min(max, Math.max(0, Math.round(next)))
  }

  function setFreePose(id: string, pose: PdfFreePose) {
    freePoses.value = { ...freePoses.value, [id]: pose }
  }

  function setActiveSourceId(id: string | null) {
    activeSourceId.value = id
  }

  function setEditScope(scope: PdfEditScope) {
    editScope.value = scope === 'all' ? 'all' : 'page'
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
    watermarkText.value = DEFAULTS.watermarkText
    watermarkColor.value = DEFAULTS.watermarkColor
    watermarkOpacity.value = DEFAULTS.watermarkOpacity
    watermarkAngle.value = DEFAULTS.watermarkAngle
    watermarkSize.value = DEFAULTS.watermarkSize
    watermarkSpacing.value = DEFAULTS.watermarkSpacing
    watermarkPattern.value = DEFAULTS.watermarkPattern
    exportMode.value = DEFAULTS.exportMode
    exportKind.value = DEFAULTS.exportKind
    editScope.value = DEFAULTS.editScope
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
    const item: PdfPageItem = {
      id: `pdf-page-${++pageSeq}`,
      name: name || `page-${pageSeq}.png`,
      url,
      width: bitmap.width,
      height: bitmap.height,
      blob,
    }
    bitmap.close()
    pages.value = [...pages.value, item]
    return item
  }

  function removePage(id: string) {
    const next: PdfPageItem[] = []
    for (const page of pages.value) {
      if (page.id === id) revokePage(page)
      else next.push(page)
    }
    pages.value = next
  }

  function reversePages() {
    pages.value = [...pages.value].reverse()
  }

  function sortPagesByName() {
    pages.value = [...pages.value].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
    )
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
    watermarkText,
    watermarkColor,
    watermarkOpacity,
    watermarkAngle,
    watermarkSize,
    watermarkSpacing,
    watermarkPattern,
    exportMode,
    exportKind,
    busy,
    outputPageIndex,
    freePoses,
    activeSourceId,
    editScope,
    pageCount,
    cellsPerPage,
    outputPageCount,
    clearPages,
    resetSettings,
    resetAll,
    addFromBlob,
    removePage,
    reversePages,
    sortPagesByName,
    setOutputPageIndex,
    setFreePose,
    setActiveSourceId,
    setEditScope,
    setMarginPreset,
    setMarginPt,
    effectiveMarginPt,
    setWatermarkStyle,
    watermarkRecipe,
  }
})
