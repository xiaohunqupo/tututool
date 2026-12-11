import { blobToFlatCanvas, canvasToJpegBytes, fitBox } from '@/utils/flatCanvas'
import {
  chunkPages,
  layoutCells,
  layoutCellRects,
  pageSizePt,
  resolveLayoutId,
  resolveMarginPt,
  type PdfExportKind,
  type PdfExportMode,
  type PdfLayoutId,
  type PdfMarginPreset,
  type PdfOrientation,
  type PdfPaperSize,
  type PdfStitchMode,
} from '@/utils/pdfLayouts'
import { recognizeImage } from '@/utils/ocrRecognize'
import { tableToLines } from '@/utils/ocrTable'

export type PdfSourcePage = {
  name: string
  blob: Blob
  width: number
  height: number
}

export type PdfExportOptions = {
  paper: PdfPaperSize
  orientation: PdfOrientation
  margin: PdfMarginPreset
  /** Used when margin is `custom`; ignored for named presets. */
  marginPt?: number
  stitchMode: PdfStitchMode
  layoutId: PdfLayoutId
  exportMode: PdfExportMode
  exportKind: PdfExportKind
  fileStem: string
}

type PdfLib = typeof import('pdf-lib')
type PdfDoc = Awaited<ReturnType<PdfLib['PDFDocument']['create']>>
type PdfImage = Awaited<ReturnType<PdfDoc['embedJpg']>>
type PdfFont = Awaited<ReturnType<PdfDoc['embedFont']>>
type PdfPage = ReturnType<PdfDoc['addPage']>

type EmbeddedImage = {
  name: string
  width: number
  height: number
  jpg: PdfImage
  textLines: string[]
}

async function loadEmbedded(
  pdf: PdfDoc,
  source: PdfSourcePage,
  exportKind: PdfExportKind,
): Promise<EmbeddedImage> {
  const canvas = await blobToFlatCanvas(source.blob, 2400)
  const jpg = await pdf.embedJpg(await canvasToJpegBytes(canvas, 0.92))
  let textLines: string[] = []
  if (exportKind === 'searchable') {
    try {
      const recognized = await recognizeImage(canvas)
      textLines = tableToLines(recognized.rows)
      if (!textLines.length && recognized.text.trim()) {
        textLines = recognized.text
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
      }
    } catch {
      textLines = []
    }
  }
  return {
    name: source.name,
    width: canvas.width,
    height: canvas.height,
    jpg,
    textLines,
  }
}

function drawImagesOnPage(
  page: PdfPage,
  images: EmbeddedImage[],
  layoutId: PdfLayoutId,
  margin: number,
  font: PdfFont | null,
) {
  const pageW = page.getWidth()
  const pageH = page.getHeight()
  const innerW = Math.max(1, pageW - margin * 2)
  const innerH = Math.max(1, pageH - margin * 2)
  const cells = layoutCellRects(innerW, innerH, layoutId, margin)
  const fontSize = 8

  images.forEach((image, index) => {
    const cell = cells[index]
    if (!cell) return
    const box = fitBox(cell.width, cell.height, image.width, image.height)
    const drawX = margin + cell.left + box.x
    const drawY = pageH - (margin + cell.top + box.y + box.h)
    page.drawImage(image.jpg, {
      x: drawX,
      y: drawY,
      width: box.w,
      height: box.h,
    })
  })

  if (!font) return
  const searchable = images.flatMap((image) => image.textLines).filter(Boolean)
  if (!searchable.length) return
  let cursorY = pageH - margin - fontSize
  for (const line of searchable) {
    const safe = line.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim()
    if (!safe) continue
    if (cursorY < margin) break
    try {
      page.drawText(safe, {
        x: margin,
        y: cursorY,
        size: fontSize,
        font,
        opacity: 0.01,
        maxWidth: innerW,
      })
    } catch {
      // Skip glyphs the standard font cannot encode.
    }
    cursorY -= fontSize * 1.2
  }
}

async function buildMergedPdf(sources: PdfSourcePage[], options: PdfExportOptions): Promise<Blob> {
  const { PDFDocument, StandardFonts } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  const font =
    options.exportKind === 'searchable' ? await pdf.embedFont(StandardFonts.Helvetica) : null
  const size = pageSizePt(options.paper, options.orientation)
  const margin = resolveMarginPt(options.margin, options.marginPt ?? 0)
  const layoutId = resolveLayoutId(options.stitchMode, options.layoutId)
  const perPage = layoutCells(layoutId)
  const embedded: EmbeddedImage[] = []
  for (const source of sources) embedded.push(await loadEmbedded(pdf, source, options.exportKind))

  for (const chunk of chunkPages(embedded, perPage)) {
    const page = pdf.addPage([size.width, size.height])
    drawImagesOnPage(page, chunk, layoutId, margin, font)
  }

  const bytes = await pdf.save()
  const packed = new Uint8Array(bytes.byteLength)
  packed.set(bytes)
  return new Blob([packed], { type: 'application/pdf' })
}

export type PdfExportResult =
  | { mode: 'merge'; blob: Blob; name: string }
  | { mode: 'perPage'; files: { blob: Blob; name: string }[] }

export async function exportPdfPages(
  sources: PdfSourcePage[],
  options: PdfExportOptions,
): Promise<PdfExportResult> {
  if (!sources.length) throw new Error('没有可导出的页面')
  const stem = options.fileStem || 'images'

  if (options.exportMode === 'merge') {
    return {
      mode: 'merge',
      blob: await buildMergedPdf(sources, options),
      name: `${stem}.pdf`,
    }
  }

  const files: { blob: Blob; name: string }[] = []
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i]
    const base = source.name.replace(/\.[^.]+$/, '') || `${stem}-${i + 1}`
    files.push({
      blob: await buildMergedPdf([source], {
        ...options,
        layoutId: '1x1',
        stitchMode: 'free',
        exportMode: 'merge',
      }),
      name: `${base}.pdf`,
    })
  }
  return { mode: 'perPage', files }
}

export type PdfSheetImage = {
  blob: Blob
  name?: string
}

async function ocrTextLines(canvas: HTMLCanvasElement): Promise<string[]> {
  try {
    const recognized = await recognizeImage(canvas)
    const fromRows = tableToLines(recognized.rows)
    if (fromRows.length) return fromRows
    if (recognized.text.trim()) {
      return recognized.text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    }
  } catch {
    // OCR is best-effort for searchable PDF.
  }
  return []
}

function drawInvisibleText(
  page: PdfPage,
  font: PdfFont,
  lines: string[],
  pageW: number,
  pageH: number,
) {
  const fontSize = 8
  let cursorY = pageH - 36 - fontSize
  for (const line of lines) {
    const safe = line.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim()
    if (!safe) continue
    if (cursorY < 36) break
    try {
      page.drawText(safe, {
        x: 36,
        y: cursorY,
        size: fontSize,
        font,
        opacity: 0.01,
        maxWidth: pageW - 72,
      })
    } catch {
      // Skip glyphs the standard font cannot encode.
    }
    cursorY -= fontSize * 1.2
  }
}

/** Build a PDF from full-page canvas rasters (already composed at paper aspect). */
export async function exportPdfFromSheetImages(
  sheets: PdfSheetImage[],
  options: Pick<
    PdfExportOptions,
    'paper' | 'orientation' | 'exportMode' | 'exportKind' | 'fileStem'
  >,
): Promise<PdfExportResult> {
  if (!sheets.length) throw new Error('没有可导出的页面')
  const stem = options.fileStem || 'images'
  const size = pageSizePt(options.paper, options.orientation)

  async function appendSheet(
    pdf: PdfDoc,
    font: PdfFont | null,
    sheet: PdfSheetImage,
  ) {
    const canvas = await blobToFlatCanvas(sheet.blob, 3600)
    const jpg = await pdf.embedJpg(await canvasToJpegBytes(canvas, 0.92))
    const page = pdf.addPage([size.width, size.height])
    page.drawImage(jpg, {
      x: 0,
      y: 0,
      width: size.width,
      height: size.height,
    })
    if (font) drawInvisibleText(page, font, await ocrTextLines(canvas), size.width, size.height)
  }

  async function buildDoc(subset: PdfSheetImage[]): Promise<Blob> {
    const { PDFDocument, StandardFonts } = await import('pdf-lib')
    const pdf = await PDFDocument.create()
    const font =
      options.exportKind === 'searchable'
        ? await pdf.embedFont(StandardFonts.Helvetica)
        : null
    for (const sheet of subset) await appendSheet(pdf, font, sheet)
    const bytes = await pdf.save()
    const packed = new Uint8Array(bytes.byteLength)
    packed.set(bytes)
    return new Blob([packed], { type: 'application/pdf' })
  }

  if (options.exportMode === 'merge') {
    return {
      mode: 'merge',
      blob: await buildDoc(sheets),
      name: `${stem}.pdf`,
    }
  }

  const files: { blob: Blob; name: string }[] = []
  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i]
    const base = sheet.name?.replace(/\.[^.]+$/, '') || `${stem}-${i + 1}`
    files.push({ blob: await buildDoc([sheet]), name: `${base}.pdf` })
  }
  return { mode: 'perPage', files }
}
