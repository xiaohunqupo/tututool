import type { PdfComposeItem } from '@/composables/useFabricCanvas'
import type { PdfPageItem } from '@/stores/pdfConvert'
import { blobToFlatCanvas, canvasToJpegBytes } from '@/utils/flatCanvas'
import { wipeOcrWords, withSampledInkColors } from '@/utils/ocrInpaint'
import { recognizeImage, type OcrProgress } from '@/utils/ocrRecognize'
import { tableToLines, wordsToTable, type OcrWord } from '@/utils/ocrTable'
import { PDF_COMPOSE_SCALE } from '@/utils/pdfCompose'
import { pageSizePt, type PdfOrientation, type PdfPaperSize } from '@/utils/pdfLayouts'

export type ComposeOverlayGlyph = {
  text: string
  /** Compose-canvas pixel coordinates (top-left origin). */
  x: number
  y: number
  width: number
  height: number
  angle: number
  fontSize: number
  /** Ink color from the source image (0–255). */
  color?: { r: number; g: number; b: number }
}

export type PreparedComposeSources = {
  pages: PdfPageItem[]
  wordsById: Record<string, OcrWord[]>
  /** Plain text lines per source (Excel/Word-style fallback when word boxes are thin). */
  textLinesById: Record<string, string[]>
  revoke: () => void
}

function throwIfAborted(isAborted?: () => boolean) {
  if (!isAborted?.()) return
  const err = new Error('Aborted')
  err.name = 'AbortError'
  throw err
}

/**
 * OCR each source; optionally wipe glyphs from a temporary export copy of the blob.
 * Callers must invoke `revoke()` when temporary object URLs are no longer needed.
 */
export async function prepareComposeSourcesForTextExport(
  pages: PdfPageItem[],
  options: {
    keepOriginalText: boolean
    isAborted?: () => boolean
    onProgress?: (info: {
      pageIndex: number
      pageCount: number
      worker?: OcrProgress
    }) => void
  },
): Promise<PreparedComposeSources> {
  const wordsById: Record<string, OcrWord[]> = {}
  const textLinesById: Record<string, string[]> = {}
  const tempUrls: string[] = []
  const nextPages: PdfPageItem[] = []
  const pageCount = Math.max(1, pages.length)
  let workerReady = false

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const page = pages[pageIndex]!
    throwIfAborted(options.isAborted)
    options.onProgress?.({ pageIndex, pageCount })
    // Same input size as the Excel/Word convert path used previously.
    const canvas = await blobToFlatCanvas(page.blob, 2400)
    throwIfAborted(options.isAborted)
    let words: OcrWord[] = []
    try {
      const recognized = await recognizeImage(canvas, {
        onProgress: (worker) => {
          options.onProgress?.({ pageIndex, pageCount, worker })
        },
      })
      workerReady = true
      textLinesById[page.id] = tableToLines(recognized.rows)
      // Overlays need confident boxes; plain text export can still use textLinesById.
      words = recognized.words.filter((word) => word.text.trim() && word.confidence >= 40)
    } catch (error) {
      // First failure is usually model/worker init — surface it.
      // Later pages may be empty/noisy; keep going with no words.
      if (!workerReady) throw error
      words = []
      textLinesById[page.id] = []
    }
    if (!options.keepOriginalText && words.length) {
      // Sample ink before wipe so overlays match original text color on dark/colored slides.
      words = withSampledInkColors(canvas, words)
    }
    wordsById[page.id] = words

    if (options.keepOriginalText || !words.length) {
      nextPages.push(page)
      continue
    }

    wipeOcrWords(canvas, words, 3)
    const jpeg = await canvasToJpegBytes(canvas, 0.92)
    const packed = new Uint8Array(jpeg.byteLength)
    packed.set(jpeg)
    const blob = new Blob([packed], { type: 'image/jpeg' })
    const url = URL.createObjectURL(blob)
    tempUrls.push(url)
    nextPages.push({
      ...page,
      blob,
      url,
      width: canvas.width,
      height: canvas.height,
    })
  }

  return {
    pages: nextPages,
    wordsById,
    textLinesById,
    revoke: () => {
      for (const url of tempUrls) URL.revokeObjectURL(url)
    },
  }
}

function itemScales(item: PdfComposeItem, natW: number, natH: number) {
  let scaleX = item.scaleX
  let scaleY = item.scaleY
  if (scaleX == null || scaleY == null) {
    const fit = Math.min(item.boxW / natW, item.boxH / natH)
    scaleX = fit
    scaleY = fit
  }
  return { scaleX, scaleY }
}

function mapImagePointToCompose(
  x: number,
  y: number,
  item: PdfComposeItem,
  natW: number,
  natH: number,
) {
  const { scaleX, scaleY } = itemScales(item, natW, natH)
  const lx = x - natW / 2
  const ly = y - natH / 2
  const rad = ((item.angle ?? 0) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const rx = lx * scaleX * cos - ly * scaleY * sin
  const ry = lx * scaleX * sin + ly * scaleY * cos
  return { x: item.left + rx, y: item.top + ry }
}

/** Plain OCR lines for sources placed on a sheet (document reading order). */
export function textLinesForSheet(
  items: PdfComposeItem[],
  wordsById: Record<string, OcrWord[]>,
  textLinesById?: Record<string, string[]>,
): string[] {
  const lines: string[] = []
  const seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    const words = wordsById[item.id]
    if (words?.length) {
      const fromRows = tableToLines(wordsToTable(words))
      if (fromRows.length) {
        lines.push(...fromRows)
        continue
      }
      for (const word of words) {
        const text = word.text.trim()
        if (text) lines.push(text)
      }
      continue
    }
    // Same fallback Excel/Word used: page text lines when word boxes are missing.
    const fallback = textLinesById?.[item.id]
    if (fallback?.length) lines.push(...fallback)
  }
  return lines
}

/** Project OCR words on compose items into page overlay glyphs (compose px). */
export function overlayGlyphsForSheet(
  items: PdfComposeItem[],
  pageById: Map<string, PdfPageItem>,
  wordsById: Record<string, OcrWord[]>,
): ComposeOverlayGlyph[] {
  const glyphs: ComposeOverlayGlyph[] = []
  for (const item of items) {
    const page = pageById.get(item.id)
    const words = wordsById[item.id]
    if (!page || !words?.length) continue
    const natW = Math.max(1, page.width)
    const natH = Math.max(1, page.height)
    const { scaleX, scaleY } = itemScales(item, natW, natH)
    const angle = item.angle ?? 0
    for (const word of words) {
      const text = word.text.trim()
      if (!text) continue
      const cx = (word.x0 + word.x1) / 2
      const cy = (word.y0 + word.y1) / 2
      const w = Math.max(1, (word.x1 - word.x0) * scaleX)
      const h = Math.max(1, (word.y1 - word.y0) * scaleY)
      const center = mapImagePointToCompose(cx, cy, item, natW, natH)
      glyphs.push({
        text,
        x: center.x,
        y: center.y,
        width: w,
        height: h,
        angle,
        fontSize: Math.max(6, h * 0.85),
        color: word.color,
      })
    }
  }
  return glyphs
}

export function composePxToPdfPt(composePx: number, scale = PDF_COMPOSE_SCALE) {
  return composePx / scale
}

export function paperSizeInches(paper: PdfPaperSize, orientation: PdfOrientation) {
  const pt = pageSizePt(paper, orientation)
  return { widthIn: pt.width / 72, heightIn: pt.height / 72, widthPt: pt.width, heightPt: pt.height }
}
