import {
  composePxToPdfPt,
  type ComposeOverlayGlyph,
} from '@/utils/composeOcrOverlay'
import { blobToFlatCanvas, canvasToJpegBytes } from '@/utils/flatCanvas'
import {
  drawPdfTextSafe,
  embedLatinFont,
  embedPdfExportFont,
  safeWidthOfMixedText,
} from '@/utils/pdfFont'
import { PDF_COMPOSE_SCALE, type PdfComposeTile } from '@/utils/pdfCompose'
import {
  pageSizePt,
  type PdfExportKind,
  type PdfExportMode,
  type PdfOrientation,
  type PdfPaperSize,
} from '@/utils/pdfLayouts'

export type PdfSheetImage = {
  /** @deprecated Prefer tiles — kept for text-only placeholder blobs. */
  blob?: Blob
  name?: string
  /** Content-sized images placed by page rect (compose px). */
  tiles?: PdfComposeTile[]
  /** Full-paper transparent watermark PNG (one per page). */
  watermarkBlob?: Blob | null
  /** Per-image watermark objects (object + image scope). */
  watermarkTiles?: PdfComposeTile[]
  /** Draw `watermarkBlob` under content tiles (baked underlay). */
  watermarkBehind?: boolean
  /** Compose-pixel overlays drawn as real PDF text on top of the sheet image. */
  overlays?: ComposeOverlayGlyph[]
  /** Plain OCR lines for text-only export. */
  textLines?: string[]
}

export type PdfExportOptions = {
  paper: PdfPaperSize
  orientation: PdfOrientation
  exportMode: PdfExportMode
  exportKind: PdfExportKind
  keepOriginalText?: boolean
  fileStem: string
  /** User-selected font bytes; omitted → bundled open-source CJK face. */
  fontBytes?: Uint8Array | null
}

type PdfLib = typeof import('pdf-lib')
type PdfDoc = Awaited<ReturnType<PdfLib['PDFDocument']['create']>>
type PdfFont = Awaited<ReturnType<PdfDoc['embedFont']>>

export type PdfExportResult =
  | { mode: 'merge'; blob: Blob; name: string }
  | { mode: 'perPage'; files: { blob: Blob; name: string }[] }

async function embedTileImage(pdf: PdfDoc, blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  if (blob.type === 'image/png') {
    return pdf.embedPng(bytes)
  }
  try {
    return await pdf.embedJpg(bytes)
  } catch {
    const canvas = await blobToFlatCanvas(blob, 3600)
    return pdf.embedJpg(await canvasToJpegBytes(canvas, 0.92))
  }
}

async function appendMixedSheet(
  pdf: PdfDoc,
  font: PdfFont | null,
  latinFont: PdfFont | null,
  sheet: PdfSheetImage,
  size: { width: number; height: number },
  keepOriginalText: boolean,
) {
  const { rgb, degrees } = await import('pdf-lib')
  const page = pdf.addPage([size.width, size.height])
  const scale = PDF_COMPOSE_SCALE

  const tiles = sheet.tiles?.length
    ? sheet.tiles
    : sheet.blob
      ? [
          {
            id: 'sheet',
            blob: sheet.blob,
            left: 0,
            top: 0,
            width: size.width * scale,
            height: size.height * scale,
          } satisfies PdfComposeTile,
        ]
      : []

  const drawTile = async (tile: PdfComposeTile) => {
    const img = await embedTileImage(pdf, tile.blob)
    const x = composePxToPdfPt(tile.left, scale)
    const w = composePxToPdfPt(tile.width, scale)
    const h = composePxToPdfPt(tile.height, scale)
    const y = size.height - composePxToPdfPt(tile.top, scale) - h
    page.drawImage(img, { x, y, width: w, height: h })
  }

  // Optional full-page underlay (baked), then content, then page/object marks, then OCR.
  if (sheet.watermarkBlob && sheet.watermarkBehind) {
    const mark = await embedTileImage(pdf, sheet.watermarkBlob)
    page.drawImage(mark, { x: 0, y: 0, width: size.width, height: size.height })
  }

  for (const tile of tiles) {
    await drawTile(tile)
  }

  if (sheet.watermarkBlob && !sheet.watermarkBehind) {
    const mark = await embedTileImage(pdf, sheet.watermarkBlob)
    page.drawImage(mark, { x: 0, y: 0, width: size.width, height: size.height })
  }

  for (const markTile of sheet.watermarkTiles ?? []) {
    await drawTile(markTile)
  }

  if (!font || !latinFont || !sheet.overlays?.length) return

  for (const glyph of sheet.overlays) {
    const text = glyph.text
    if (!text) continue
    const fontSize = Math.max(4, composePxToPdfPt(glyph.fontSize, scale))
    let width = Math.max(fontSize * 0.6, composePxToPdfPt(glyph.width, scale))
    width = Math.max(width, safeWidthOfMixedText(font, latinFont, text, fontSize) * 1.04)
    const height = Math.max(fontSize, composePxToPdfPt(glyph.height, scale) * 1.1)
    const cx = composePxToPdfPt(glyph.x, scale)
    const cy = size.height - composePxToPdfPt(glyph.y, scale)
    const rot = degrees(-(glyph.angle ?? 0))

    if (keepOriginalText) {
      page.drawRectangle({
        x: cx - width / 2,
        y: cy - height / 2,
        width,
        height,
        color: rgb(1, 1, 1),
        opacity: 0.94,
        rotate: rot,
        borderWidth: 0,
      })
    }

    const ink = glyph.color
    const textColor = ink
      ? rgb(ink.r / 255, ink.g / 255, ink.b / 255)
      : rgb(0.08, 0.08, 0.08)

    drawPdfTextSafe(page, text, {
      x: cx - width / 2 + fontSize * 0.05,
      y: cy - fontSize * 0.25,
      size: fontSize,
      font,
      latinFont,
      color: textColor,
      rotate: rot,
    })
  }
}

async function appendTextSheet(
  pdf: PdfDoc,
  font: PdfFont,
  latinFont: PdfFont,
  lines: string[],
  size: { width: number; height: number },
) {
  const { rgb } = await import('pdf-lib')
  const page = pdf.addPage([size.width, size.height])
  const margin = 48
  const fontSize = 11
  const lineHeight = fontSize * 1.45
  const maxWidth = Math.max(40, size.width - margin * 2)
  let cursorY = size.height - margin - fontSize

  const writeLine = (raw: string) => {
    const text = raw.replace(/\s+/g, ' ').trim()
    if (!text) {
      cursorY -= lineHeight * 0.6
      return
    }
    let rest = text
    while (rest) {
      if (cursorY < margin) return
      let fit = rest.length
      while (
        fit > 1 &&
        safeWidthOfMixedText(font, latinFont, rest.slice(0, fit), fontSize) > maxWidth
      ) {
        fit -= 1
      }
      if (fit < rest.length) {
        const spaced = rest.lastIndexOf(' ', fit)
        if (spaced > 0) fit = spaced
      }
      const chunk = rest.slice(0, fit)
      rest = rest.slice(fit).trimStart()
      drawPdfTextSafe(page, chunk, {
        x: margin,
        y: cursorY,
        size: fontSize,
        font,
        latinFont,
        color: rgb(0.1, 0.1, 0.1),
      })
      cursorY -= lineHeight
    }
  }

  if (!lines.length) {
    drawPdfTextSafe(page, ' ', {
      x: margin,
      y: cursorY,
      size: fontSize,
      font,
      latinFont,
    })
    return
  }
  for (const line of lines) writeLine(line)
}

/** Build a PDF from content tiles + optional OCR overlays (page-sized layout). */
export async function exportPdfFromSheetImages(
  sheets: PdfSheetImage[],
  options: Pick<
    PdfExportOptions,
    | 'paper'
    | 'orientation'
    | 'exportMode'
    | 'exportKind'
    | 'fileStem'
    | 'keepOriginalText'
    | 'fontBytes'
  >,
): Promise<PdfExportResult> {
  if (!sheets.length) throw new Error('没有可导出的页面')
  const stem = options.fileStem || 'images'
  const size = pageSizePt(options.paper, options.orientation)
  const keepOriginalText = options.keepOriginalText ?? true
  const kind = options.exportKind

  async function buildDoc(subset: PdfSheetImage[]): Promise<Blob> {
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.create()
    if (kind === 'text') {
      const font = (await embedPdfExportFont(pdf, options.fontBytes)) as PdfFont
      const latinFont = (await embedLatinFont(pdf)) as PdfFont
      for (const sheet of subset) {
        await appendTextSheet(pdf, font, latinFont, sheet.textLines ?? [], size)
      }
    } else {
      const font = kind === 'mixed' ? ((await embedPdfExportFont(pdf, options.fontBytes)) as PdfFont) : null
      const latinFont = kind === 'mixed' ? ((await embedLatinFont(pdf)) as PdfFont) : null
      for (const sheet of subset) {
        await appendMixedSheet(pdf, font, latinFont, sheet, size, keepOriginalText)
      }
    }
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
