import {
  paperSizeInches,
  type ComposeOverlayGlyph,
} from '@/utils/composeOcrOverlay'
import { canvasToJpegBytes, fitBox } from '@/utils/flatCanvas'
import { padTable } from '@/utils/ocrTable'
import { PDF_COMPOSE_SCALE, type PdfComposeTile } from '@/utils/pdfCompose'
import {
  pageSizePt,
  PPT_SLIDE_INCHES,
  type PdfExportKind,
  type PdfExportMode,
  type PdfOrientation,
  type PdfPaperSize,
} from '@/utils/pdfLayouts'

/** docx `w:pgSz` uses twentieths of a point (twips). 1pt = 20 twip. */
function ptToTwip(pt: number) {
  return Math.round(pt * 20)
}

const A4_SHORT = 595.28
const A4_LONG = 841.89

export async function imageToPdf(canvas: HTMLCanvasElement) {
  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  const jpg = await pdf.embedJpg(await canvasToJpegBytes(canvas))
  const landscape = canvas.width > canvas.height
  const pageW = landscape ? A4_LONG : A4_SHORT
  const pageH = landscape ? A4_SHORT : A4_LONG
  const margin = 28
  const box = fitBox(pageW - margin * 2, pageH - margin * 2, canvas.width, canvas.height)
  const page = pdf.addPage([pageW, pageH])
  page.drawImage(jpg, {
    x: margin + box.x,
    y: margin + box.y,
    width: box.w,
    height: box.h,
  })
  const bytes = await pdf.save()
  const packed = new Uint8Array(bytes.byteLength)
  packed.set(bytes)
  return new Blob([packed], { type: 'application/pdf' })
}

export async function imageToPpt(canvas: HTMLCanvasElement) {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  const slideW = PPT_SLIDE_INCHES.width
  const slideH = PPT_SLIDE_INCHES.height
  const margin = 0.35
  const box = fitBox(slideW - margin * 2, slideH - margin * 2, canvas.width, canvas.height)
  const slide = pptx.addSlide()
  slide.addImage({
    data: canvas.toDataURL('image/jpeg', 0.92),
    x: margin + box.x,
    y: margin + box.y,
    w: box.w,
    h: box.h,
  })
  const out = await pptx.write({ outputType: 'blob' })
  if (!(out instanceof Blob)) throw new Error('导出失败')
  return out
}

export async function linesToDocx(lines: string[]) {
  const { Document, Packer, Paragraph, TextRun } = await import('docx')
  const doc = new Document({
    sections: [
      {
        children: lines.map(
          (line) =>
            new Paragraph({
              children: [new TextRun({ text: line })],
            }),
        ),
      },
    ],
  })
  return Packer.toBlob(doc)
}

export async function tableToXlsx(rows: string[][]) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const padded = padTable(rows)
  const cols = padded[0]?.length ?? 1
  const data = padded.map((row) =>
    row.map((value) => (value ? { value, type: String } : null)),
  )
  return writeXlsxFile(data, {
    sheet: 'Text',
    columns: Array.from({ length: cols }, () => ({ width: cols === 1 ? 60 : 22 })),
  }).toBlob()
}

export type DocxSheetImage = {
  /** @deprecated Prefer tiles. */
  blob?: Blob
  name?: string
  tiles?: PdfComposeTile[]
  watermarkBlob?: Blob | null
  watermarkTiles?: PdfComposeTile[]
  watermarkBehind?: boolean
  overlays?: ComposeOverlayGlyph[]
  textLines?: string[]
}

export type DocxExportOptions = {
  paper: PdfPaperSize
  orientation: PdfOrientation
  exportMode: PdfExportMode
  exportKind: PdfExportKind
  keepOriginalText?: boolean
  fileStem: string
}

export type DocxExportResult =
  | { mode: 'merge'; blob: Blob; name: string }
  | { mode: 'perPage'; files: { blob: Blob; name: string }[] }

async function blobToPngBytes(blob: Blob): Promise<Uint8Array> {
  if (blob.type === 'image/png') {
    return new Uint8Array(await blob.arrayBuffer())
  }
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Canvas 不可用')
  }
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const png = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((next) => resolve(next), 'image/png')
  })
  if (!png) throw new Error('导出页面失败')
  return new Uint8Array(await png.arrayBuffer())
}

/** Approximate YaHei advance width in points (CJK ≈ em, Latin ≈ 0.55em). */
function estimateTextWidthPt(text: string, fontPt: number) {
  let units = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    units += code > 0xff ? 1 : 0.55
  }
  return Math.max(fontPt * 0.4, units * fontPt)
}

/**
 * docx Textbox always emits `mso-fit-shape-to-text:t` and omits `inset`, so Word
 * keeps ~0.1" padding on each side and the shaded box looks much larger than
 * the glyphs. Patch the packed document to zero insets and keep fixed size.
 */
async function patchDocxTextboxTightness(blob: Blob): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(blob)
  const file = zip.file('word/document.xml')
  if (!file) return blob
  let xml = await file.async('string')
  xml = xml
    .replace(/mso-fit-shape-to-text:t/g, 'mso-fit-shape-to-text:f')
    .replace(/<v:textbox\b([^>]*)>/g, (_m, attrs: string) => {
      let next = String(attrs)
      if (/\binset\s*=/.test(next)) {
        next = next.replace(/\binset\s*=\s*"[^"]*"/, 'inset="0,0,0,0"')
      } else {
        next += ' inset="0,0,0,0"'
      }
      return `<v:textbox${next}>`
    })
  zip.file('word/document.xml', xml)
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
  })
}

function overlayTextboxes(
  Textbox: typeof import('docx').Textbox,
  Paragraph: typeof import('docx').Paragraph,
  TextRun: typeof import('docx').TextRun,
  ShadingType: typeof import('docx').ShadingType,
  LineRuleType: typeof import('docx').LineRuleType,
  overlays: ComposeOverlayGlyph[] | undefined,
  keepOriginalText: boolean,
  paperW: number,
  paperH: number,
) {
  if (!overlays?.length) return []
  const scale = PDF_COMPOSE_SCALE
  const children: InstanceType<typeof Textbox>[] = []
  for (const glyph of overlays) {
    const text = glyph.text.trim()
    if (!text) continue
    // OCR box top-left in inches (compose center → top-left of OCR rect).
    const ocrWIn = Math.max(0.08, glyph.width / scale / 72)
    const ocrHIn = Math.max(0.08, glyph.height / scale / 72)
    const leftIn = Math.max(0, glyph.x / scale / 72 - ocrWIn / 2)
    const topIn = Math.max(0, glyph.y / scale / 72 - ocrHIn / 2)
    if (leftIn > paperW || topIn > paperH) continue

    const fontPt = Math.max(5, Math.round((glyph.fontSize / scale) * 2) / 2)
    // Prefer tight text metrics; OCR boxes are often padded larger than glyphs.
    const textWIn = estimateTextWidthPt(text, fontPt) / 72
    const widthIn = Math.max(0.08, Math.min(ocrWIn, textWIn * 1.08))
    const heightIn = Math.max(fontPt / 72, Math.min(ocrHIn, (fontPt * 1.2) / 72))

    // Word VML absolute shapes use margin-left/top from the page anchor.
    const marginLeft = `${(leftIn * 72).toFixed(2)}pt` as `${number}pt`
    const marginTop = `${(topIn * 72).toFixed(2)}pt` as `${number}pt`
    children.push(
      new Textbox({
        children: [
          new Paragraph({
            spacing: {
              before: 0,
              after: 0,
              line: Math.max(100, Math.round(fontPt * 20)),
              lineRule: LineRuleType.EXACT,
            },
            indent: { left: 0, right: 0 },
            shading: keepOriginalText
              ? { type: ShadingType.CLEAR, fill: 'FFFFFF' }
              : undefined,
            children: [
              new TextRun({
                text,
                font: 'Microsoft YaHei',
                size: Math.round(fontPt * 2),
                color: glyph.color
                  ? [glyph.color.r, glyph.color.g, glyph.color.b]
                      .map((n) => n.toString(16).padStart(2, '0'))
                      .join('')
                  : '141414',
              }),
            ],
          }),
        ],
        style: {
          width: `${widthIn.toFixed(3)}in` as `${number}in`,
          height: `${heightIn.toFixed(3)}in` as `${number}in`,
          position: 'absolute',
          marginLeft,
          marginTop,
          wrapStyle: 'none',
          positionHorizontal: 'absolute',
          positionVertical: 'absolute',
          positionHorizontalRelative: 'page',
          positionVerticalRelative: 'page',
          zIndex: 251660288,
        },
      }),
    )
  }
  return children
}

async function buildDocxFromSheets(
  sheets: DocxSheetImage[],
  options: DocxExportOptions,
): Promise<Blob> {
  const {
    Document,
    Packer,
    Paragraph,
    ImageRun,
    Textbox,
    TextRun,
    PageBreak,
    PageOrientation,
    ShadingType,
    LineRuleType,
    TextWrappingType,
  } = await import('docx')
  // Oriented size for image + OCR overlay placement (matches compose raster).
  const size = paperSizeInches(options.paper, options.orientation)
  // docx createPageSize swaps w/h when orientation is landscape — pass physical
  // (portrait) paper twips + orient flag, not already-swapped inches-as-EMU.
  const physical = pageSizePt(options.paper, 'portrait')
  const pageWidthTwip = ptToTwip(physical.width)
  const pageHeightTwip = ptToTwip(physical.height)
  const pageOrientation =
    options.orientation === 'landscape'
      ? PageOrientation.LANDSCAPE
      : PageOrientation.PORTRAIT
  const keepOriginalText = options.keepOriginalText ?? true
  const kind = options.exportKind
  const children: (InstanceType<typeof Paragraph> | InstanceType<typeof Textbox>)[] = []

  if (kind === 'text') {
    const marginTwip = 720
    for (let i = 0; i < sheets.length; i++) {
      const lines = sheets[i]?.textLines ?? []
      if (!lines.length) {
        children.push(new Paragraph({ children: [new TextRun({ text: '' })] }))
      } else {
        for (const line of lines) {
          children.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: line,
                  font: 'Microsoft YaHei',
                  size: 22,
                }),
              ],
            }),
          )
        }
      }
      if (i < sheets.length - 1) {
        children.push(new Paragraph({ children: [new PageBreak()] }))
      }
    }
    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: {
                width: pageWidthTwip,
                height: pageHeightTwip,
                orientation: pageOrientation,
              },
              margin: {
                top: marginTwip,
                right: marginTwip,
                bottom: marginTwip,
                left: marginTwip,
              },
            },
          },
          children,
        },
      ],
    })
    return Packer.toBlob(doc)
  }

  const mixed = kind === 'mixed'
  const scale = PDF_COMPOSE_SCALE
  const emuPerComposePx = 914400 / (scale * 72) // compose px → inch → EMU

  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i]
    const tiles: PdfComposeTile[] = sheet.tiles?.length
      ? sheet.tiles
      : sheet.blob
        ? [
            {
              id: 'sheet',
              blob: sheet.blob,
              left: 0,
              top: 0,
              width: size.widthIn * scale * 72,
              height: size.heightIn * scale * 72,
            },
          ]
        : []

    const runs: (InstanceType<typeof ImageRun> | InstanceType<typeof Textbox>)[] = []
    const pushFloatingImage = async (
      tile: PdfComposeTile,
      opts: { behind: boolean; zIndex: number; fullPage?: boolean },
    ) => {
      const bytes = await blobToPngBytes(tile.blob)
      const widthIn = opts.fullPage ? size.widthIn : tile.width / scale / 72
      const heightIn = opts.fullPage ? size.heightIn : tile.height / scale / 72
      runs.push(
        new ImageRun({
          type: 'png',
          data: bytes,
          transformation: {
            width: Math.max(1, Math.round(widthIn * 96)),
            height: Math.max(1, Math.round(heightIn * 96)),
          },
          floating: {
            // Use offset only — docx drops posOffset when align is also set.
            horizontalPosition: {
              relative: 'page',
              offset: opts.fullPage
                ? 0
                : Math.round(Math.max(0, tile.left) * emuPerComposePx),
            },
            verticalPosition: {
              relative: 'page',
              offset: opts.fullPage
                ? 0
                : Math.round(Math.max(0, tile.top) * emuPerComposePx),
            },
            wrap: { type: TextWrappingType.NONE },
            allowOverlap: true,
            behindDocument: opts.behind,
            zIndex: opts.zIndex,
          },
        }),
      )
    }

    // Baked underlay sits below content; object marks sit above.
    if (sheet.watermarkBlob && sheet.watermarkBehind) {
      await pushFloatingImage(
        {
          id: 'wm-page',
          blob: sheet.watermarkBlob,
          left: 0,
          top: 0,
          width: size.widthIn * scale * 72,
          height: size.heightIn * scale * 72,
        },
        { behind: true, zIndex: 1, fullPage: true },
      )
    }

    for (let ti = 0; ti < tiles.length; ti++) {
      await pushFloatingImage(tiles[ti]!, {
        behind: mixed,
        zIndex: mixed ? 10 + ti : 10 + ti,
      })
    }

    if (sheet.watermarkBlob && !sheet.watermarkBehind) {
      await pushFloatingImage(
        {
          id: 'wm-page',
          blob: sheet.watermarkBlob,
          left: 0,
          top: 0,
          width: size.widthIn * scale * 72,
          height: size.heightIn * scale * 72,
        },
        { behind: false, zIndex: 100, fullPage: true },
      )
    }

    const markTiles = sheet.watermarkTiles ?? []
    for (let mi = 0; mi < markTiles.length; mi++) {
      await pushFloatingImage(markTiles[mi]!, {
        behind: false,
        zIndex: 110 + mi,
      })
    }

    if (mixed) {
      runs.push(
        ...overlayTextboxes(
          Textbox,
          Paragraph,
          TextRun,
          ShadingType,
          LineRuleType,
          sheet.overlays,
          keepOriginalText,
          size.widthIn,
          size.heightIn,
        ),
      )
    }

    children.push(new Paragraph({ children: runs }))
    if (i < sheets.length - 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }))
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: pageWidthTwip,
              height: pageHeightTwip,
              orientation: pageOrientation,
            },
            margin: {
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
            },
          },
        },
        children,
      },
    ],
  })
  const packed = await Packer.toBlob(doc)
  return mixed ? patchDocxTextboxTightness(packed) : packed
}

export async function exportDocxFromSheetImages(
  sheets: DocxSheetImage[],
  options: DocxExportOptions,
): Promise<DocxExportResult> {
  if (!sheets.length) throw new Error('没有可导出的页面')
  const stem = options.fileStem || 'images'

  if (options.exportMode === 'merge') {
    return {
      mode: 'merge',
      blob: await buildDocxFromSheets(sheets, options),
      name: `${stem}.docx`,
    }
  }

  const files: { blob: Blob; name: string }[] = []
  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i]
    const base = sheet.name?.replace(/\.[^.]+$/, '') || `${stem}-${i + 1}`
    files.push({
      blob: await buildDocxFromSheets([sheet], { ...options, exportMode: 'merge' }),
      name: `${base}.docx`,
    })
  }
  return { mode: 'perPage', files }
}

/** Same sheet payload as PDF/Word; slide size is fixed widescreen (no paper/orient). */
export type PptSheetImage = DocxSheetImage

export type PptExportOptions = {
  exportMode: PdfExportMode
  exportKind: PdfExportKind
  keepOriginalText?: boolean
  fileStem: string
}

export type PptExportResult =
  | { mode: 'merge'; blob: Blob; name: string }
  | { mode: 'perPage'; files: { blob: Blob; name: string }[] }

async function blobToDataUrl(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const chunk = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  const mime = blob.type || 'image/png'
  return `data:${mime};base64,${btoa(binary)}`
}

function composePxToInches(px: number, scale = PDF_COMPOSE_SCALE) {
  return px / scale / 72
}

function inkHex(color: ComposeOverlayGlyph['color'] | undefined) {
  if (!color) return '141414'
  return [color.r, color.g, color.b].map((n) => n.toString(16).padStart(2, '0')).join('')
}

async function buildPptxFromSheets(
  sheets: PptSheetImage[],
  options: PptExportOptions,
): Promise<Blob> {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const pptx = new PptxGenJS()
  pptx.defineLayout({
    name: 'TT_WIDE',
    width: PPT_SLIDE_INCHES.width,
    height: PPT_SLIDE_INCHES.height,
  })
  pptx.layout = 'TT_WIDE'
  const slideW = PPT_SLIDE_INCHES.width
  const slideH = PPT_SLIDE_INCHES.height
  const keepOriginalText = options.keepOriginalText ?? true
  const kind = options.exportKind
  const scale = PDF_COMPOSE_SCALE

  for (const sheet of sheets) {
    const slide = pptx.addSlide()

    if (kind === 'text') {
      const lines = sheet.textLines ?? []
      const body = lines.length ? lines.join('\n') : ' '
      slide.addText(body, {
        x: 0.5,
        y: 0.4,
        w: slideW - 1,
        h: slideH - 0.8,
        fontFace: 'Microsoft YaHei',
        fontSize: 14,
        color: '1A1A1A',
        valign: 'top',
        margin: 0,
      })
      continue
    }

    const tiles: PdfComposeTile[] = sheet.tiles?.length
      ? sheet.tiles
      : sheet.blob
        ? [
            {
              id: 'sheet',
              blob: sheet.blob,
              left: 0,
              top: 0,
              width: slideW * scale * 72,
              height: slideH * scale * 72,
            },
          ]
        : []

    const mixed = kind === 'mixed'
    const addTileImage = async (tile: PdfComposeTile) => {
      slide.addImage({
        data: await blobToDataUrl(tile.blob),
        x: Math.max(0, composePxToInches(tile.left, scale)),
        y: Math.max(0, composePxToInches(tile.top, scale)),
        w: Math.max(0.02, composePxToInches(tile.width, scale)),
        h: Math.max(0.02, composePxToInches(tile.height, scale)),
      })
    }

    // pptxgenjs stacks in add order (first = bottom).
    if (sheet.watermarkBlob && sheet.watermarkBehind) {
      slide.addImage({
        data: await blobToDataUrl(sheet.watermarkBlob),
        x: 0,
        y: 0,
        w: slideW,
        h: slideH,
      })
    }

    for (const tile of tiles) {
      await addTileImage(tile)
    }

    if (sheet.watermarkBlob && !sheet.watermarkBehind) {
      slide.addImage({
        data: await blobToDataUrl(sheet.watermarkBlob),
        x: 0,
        y: 0,
        w: slideW,
        h: slideH,
      })
    }

    for (const markTile of sheet.watermarkTiles ?? []) {
      await addTileImage(markTile)
    }

    if (mixed && sheet.overlays?.length) {
      for (const glyph of sheet.overlays) {
        const text = glyph.text.trim()
        if (!text) continue
        const ocrWIn = Math.max(0.08, composePxToInches(glyph.width, scale))
        const ocrHIn = Math.max(0.08, composePxToInches(glyph.height, scale))
        const leftIn = Math.max(0, composePxToInches(glyph.x, scale) - ocrWIn / 2)
        const topIn = Math.max(0, composePxToInches(glyph.y, scale) - ocrHIn / 2)
        if (leftIn > slideW || topIn > slideH) continue

        const fontPt = Math.max(5, Math.round((glyph.fontSize / scale) * 2) / 2)
        const textWIn = estimateTextWidthPt(text, fontPt) / 72
        const widthIn = Math.max(0.08, Math.min(ocrWIn, textWIn * 1.08))
        const heightIn = Math.max(fontPt / 72, Math.min(ocrHIn, (fontPt * 1.2) / 72))

        slide.addText(text, {
          x: leftIn,
          y: topIn,
          w: widthIn,
          h: heightIn,
          fontFace: 'Microsoft YaHei',
          fontSize: fontPt,
          color: inkHex(glyph.color),
          fill: keepOriginalText ? { color: 'FFFFFF' } : undefined,
          valign: 'middle',
          margin: 0,
          rotate: glyph.angle ? -glyph.angle : undefined,
        })
      }
    }
  }

  const out = await pptx.write({ outputType: 'blob' })
  if (!(out instanceof Blob)) throw new Error('导出失败')
  return out
}

export async function exportPptxFromSheetImages(
  sheets: PptSheetImage[],
  options: PptExportOptions,
): Promise<PptExportResult> {
  if (!sheets.length) throw new Error('没有可导出的页面')
  const stem = options.fileStem || 'images'

  if (options.exportMode === 'merge') {
    return {
      mode: 'merge',
      blob: await buildPptxFromSheets(sheets, options),
      name: `${stem}.pptx`,
    }
  }

  const files: { blob: Blob; name: string }[] = []
  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i]
    const base = sheet.name?.replace(/\.[^.]+$/, '') || `${stem}-${i + 1}`
    files.push({
      blob: await buildPptxFromSheets([sheet], { ...options, exportMode: 'merge' }),
      name: `${base}.pptx`,
    })
  }
  return { mode: 'perPage', files }
}
