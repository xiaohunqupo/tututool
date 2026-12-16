/** ISO 216 A/B series + US Letter. Sizes stored as short × long edge. */
export type PdfPaperSize =
  | 'A0'
  | 'A1'
  | 'A2'
  | 'A3'
  | 'A4'
  | 'A5'
  | 'B0'
  | 'B1'
  | 'B2'
  | 'B3'
  | 'B4'
  | 'B5'
  | 'Letter'

export type PdfOrientation = 'portrait' | 'landscape'

export type PdfMarginPreset = 'none' | 'narrow' | 'normal' | 'wide' | 'custom'

export type PdfLayoutId = '1x1' | '1x2' | '2x1' | '2x2' | '1x3' | '3x1' | '2x3' | '3x2'

export type PdfStitchMode = 'template' | 'free'

export type PdfExportMode = 'merge' | 'perPage'

/**
 * - `image`: raster pages only
 * - `mixed`: raster + OCR text overlay (图文型)
 * - `text`: OCR plain text only, no page image (文字型)
 * Legacy session value `searchable` maps to `mixed`.
 */
export type PdfExportKind = 'image' | 'mixed' | 'text'

export function normalizePdfExportKind(value: unknown): PdfExportKind {
  if (value === 'text') return 'text'
  if (value === 'mixed' || value === 'searchable') return 'mixed'
  return 'image'
}

/** How watermark is written into the PDF on export. */
export type PdfWatermarkMode = 'baked' | 'object'

/**
 * Watermark extent:
 * - `image`: sized to each content image (multi-image → one per image)
 * - `page`: sized to the full paper / slide (one per output page)
 */
export type PdfWatermarkScope = 'image' | 'page'

/** Visual preset for the watermark mark itself. */
export type PdfWatermarkStyle = 'none' | 'text' | 'seal' | 'badge' | 'stamp'

/** Tile across the page, or a single centered mark. */
export type PdfWatermarkPattern = 'tile' | 'single'

export type PdfWatermarkRecipe = {
  style: PdfWatermarkStyle
  mode: PdfWatermarkMode
  /** Image-sized vs full-page watermark. */
  scope: PdfWatermarkScope
  text: string
  color: string
  /** 0–100 */
  opacity: number
  /** Degrees; negative tilts like CAD defaults. */
  angle: number
  /** Relative mark size 1–100. */
  size: number
  /** Tile gap 0–100; ignored when pattern is single. */
  spacing: number
  pattern: PdfWatermarkPattern
}

export const DEFAULT_PDF_WATERMARK: PdfWatermarkRecipe = {
  style: 'none',
  mode: 'baked',
  scope: 'page',
  text: '严禁复制',
  color: '#000000',
  opacity: 60,
  angle: -15,
  size: 70,
  spacing: 40,
  pattern: 'tile',
}

export function normalizePdfWatermarkScope(value: unknown): PdfWatermarkScope {
  return value === 'image' ? 'image' : 'page'
}

export const PDF_WATERMARK_STYLES: PdfWatermarkStyle[] = [
  'none',
  'text',
  'seal',
  'badge',
  'stamp',
]

export type PdfLayoutDef = {
  id: PdfLayoutId
  cols: number
  rows: number
}

/** Points (1/72 inch). ISO mm × 72/25.4. */
export const PAPER_SIZE_PT: Record<PdfPaperSize, { short: number; long: number }> = {
  A0: { short: 2383.94, long: 3370.39 },
  A1: { short: 1683.78, long: 2383.94 },
  A2: { short: 1190.55, long: 1683.78 },
  A3: { short: 841.89, long: 1190.55 },
  A4: { short: 595.28, long: 841.89 },
  A5: { short: 419.53, long: 595.28 },
  B0: { short: 2834.65, long: 4008.19 },
  B1: { short: 2004.09, long: 2834.65 },
  B2: { short: 1417.32, long: 2004.09 },
  B3: { short: 1000.63, long: 1417.32 },
  B4: { short: 708.66, long: 1000.63 },
  B5: { short: 498.9, long: 708.66 },
  Letter: { short: 612, long: 792 },
}

export const PDF_PAPER_OPTIONS: { label: string; value: PdfPaperSize }[] = (
  Object.keys(PAPER_SIZE_PT) as PdfPaperSize[]
).map((value) => ({ label: value, value }))

/** Preset margins in PDF points (1/72″). */
export const MARGIN_PT: Record<Exclude<PdfMarginPreset, 'custom'>, number> = {
  none: 0,
  narrow: 18,
  normal: 36,
  wide: 54,
}

export const MARGIN_PT_MAX = 283 // ≈100 mm

const PT_PER_MM = 72 / 25.4

export function marginPtToMm(pt: number) {
  return Math.round((pt / PT_PER_MM) * 10) / 10
}

export function marginMmToPt(mm: number) {
  return Math.max(0, Math.min(MARGIN_PT_MAX, Math.round(mm * PT_PER_MM)))
}

/** Effective margin for compose / export. */
export function resolveMarginPt(preset: PdfMarginPreset, customPt: number) {
  if (preset === 'custom') return Math.max(0, Math.min(MARGIN_PT_MAX, Math.round(customPt)))
  return MARGIN_PT[preset]
}

/** Match a pt value back to a named preset when exact; otherwise custom. */
export function marginPresetForPt(pt: number): PdfMarginPreset {
  const rounded = Math.max(0, Math.min(MARGIN_PT_MAX, Math.round(pt)))
  for (const key of Object.keys(MARGIN_PT) as Exclude<PdfMarginPreset, 'custom'>[]) {
    if (MARGIN_PT[key] === rounded) return key
  }
  return 'custom'
}

export const PDF_LAYOUTS: PdfLayoutDef[] = [
  { id: '1x1', cols: 1, rows: 1 },
  { id: '1x2', cols: 1, rows: 2 },
  { id: '2x1', cols: 2, rows: 1 },
  { id: '2x2', cols: 2, rows: 2 },
  { id: '1x3', cols: 1, rows: 3 },
  { id: '3x1', cols: 3, rows: 1 },
  { id: '2x3', cols: 2, rows: 3 },
  { id: '3x2', cols: 3, rows: 2 },
]

export function pageSizePt(paper: PdfPaperSize, orientation: PdfOrientation) {
  const size = PAPER_SIZE_PT[paper]
  return orientation === 'landscape'
    ? { width: size.long, height: size.short }
    : { width: size.short, height: size.long }
}

/**
 * PowerPoint LAYOUT_WIDE (16:9). Slides are always landscape — no paper/orient UI.
 * Inches match pptxgenjs `LAYOUT_WIDE` (13.333 × 7.5).
 */
export const PPT_SLIDE_INCHES = { width: 13.333, height: 7.5 } as const

export const PPT_SLIDE_SIZE_PT = {
  width: PPT_SLIDE_INCHES.width * 72,
  height: PPT_SLIDE_INCHES.height * 72,
} as const

/** Raster size for the compose canvas (PDF points × scale). */
export function pageSizePx(
  paper: PdfPaperSize,
  orientation: PdfOrientation,
  scale = 2,
) {
  const pt = pageSizePt(paper, orientation)
  return pageSizePxFromPt(pt, scale)
}

export function pageSizePxFromPt(pt: { width: number; height: number }, scale = 2) {
  return {
    width: Math.max(1, Math.round(pt.width * scale)),
    height: Math.max(1, Math.round(pt.height * scale)),
  }
}

export function layoutCells(layoutId: PdfLayoutId) {
  const layout = PDF_LAYOUTS.find((item) => item.id === layoutId) ?? PDF_LAYOUTS[0]
  return layout.cols * layout.rows
}

export function gapForMargin(marginPt: number) {
  return Math.max(6, Math.round(marginPt * 0.25))
}

export function resolveLayoutId(stitchMode: PdfStitchMode, layoutId: PdfLayoutId): PdfLayoutId {
  return stitchMode === 'free' ? '1x1' : layoutId
}

export function cellsPerOutputPage(options: {
  stitchMode: PdfStitchMode
  layoutId: PdfLayoutId
  exportMode?: PdfExportMode
}) {
  if (options.exportMode === 'perPage') return 1
  return layoutCells(resolveLayoutId(options.stitchMode, options.layoutId))
}

export function chunkPages<T>(items: T[], perPage: number) {
  const size = Math.max(1, perPage)
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size))
  return chunks
}

export type PdfSheetCell = {
  left: number
  top: number
  width: number
  height: number
}

/** Cell rects inside the content box (0,0 = top-left of margin inset). */
export function layoutCellRects(
  contentW: number,
  contentH: number,
  layoutId: PdfLayoutId,
  marginPt: number,
  /** Multiply gap when content is in scaled px (e.g. pageSizePx scale). */
  unitScale = 1,
): PdfSheetCell[] {
  const layout = PDF_LAYOUTS.find((item) => item.id === layoutId) ?? PDF_LAYOUTS[0]
  const gap = gapForMargin(marginPt) * Math.max(0.01, unitScale)
  const cellW = (contentW - gap * (layout.cols - 1)) / layout.cols
  const cellH = (contentH - gap * (layout.rows - 1)) / layout.rows
  const cells: PdfSheetCell[] = []
  for (let row = 0; row < layout.rows; row++) {
    for (let col = 0; col < layout.cols; col++) {
      cells.push({
        left: col * (cellW + gap),
        top: row * (cellH + gap),
        width: cellW,
        height: cellH,
      })
    }
  }
  return cells
}
