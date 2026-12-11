export type PdfPaperSize = 'A4' | 'A3' | 'A5' | 'Letter'

export type PdfOrientation = 'portrait' | 'landscape'

export type PdfMarginPreset = 'none' | 'narrow' | 'normal' | 'wide'

export type PdfLayoutId = '1x1' | '1x2' | '2x1' | '2x2' | '1x3' | '3x1' | '2x3' | '3x2'

export type PdfStitchMode = 'template' | 'free'

export type PdfExportMode = 'merge' | 'perPage'

export type PdfExportKind = 'searchable' | 'image'

/** How watermark is written into the PDF on export. */
export type PdfWatermarkMode = 'baked' | 'object'

/** Visual preset for the watermark mark itself. */
export type PdfWatermarkStyle = 'none' | 'text' | 'seal' | 'badge' | 'stamp'

export type PdfWatermarkSize = 's' | 'm' | 'l'

/** Tile across the page, or a single centered mark. */
export type PdfWatermarkPattern = 'tile' | 'single'

export type PdfWatermarkRecipe = {
  style: PdfWatermarkStyle
  mode: PdfWatermarkMode
  text: string
  color: string
  /** 0–100 */
  opacity: number
  /** Degrees; negative tilts like CAD defaults. */
  angle: number
  size: PdfWatermarkSize
  pattern: PdfWatermarkPattern
}

export const DEFAULT_PDF_WATERMARK: PdfWatermarkRecipe = {
  style: 'none',
  mode: 'baked',
  text: '严禁复制',
  color: '#000000',
  opacity: 60,
  angle: -15,
  size: 'l',
  pattern: 'tile',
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

/** Points (1/72 inch). */
export const PAPER_SIZE_PT: Record<PdfPaperSize, { short: number; long: number }> = {
  A4: { short: 595.28, long: 841.89 },
  A3: { short: 841.89, long: 1190.55 },
  A5: { short: 419.53, long: 595.28 },
  Letter: { short: 612, long: 792 },
}

export const MARGIN_PT: Record<PdfMarginPreset, number> = {
  none: 0,
  narrow: 18,
  normal: 36,
  wide: 54,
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

/** Raster size for the compose canvas (PDF points × scale). */
export function pageSizePx(
  paper: PdfPaperSize,
  orientation: PdfOrientation,
  scale = 2,
) {
  const pt = pageSizePt(paper, orientation)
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
