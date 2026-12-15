import {
  paperSizeInches,
  type ComposeOverlayGlyph,
} from '@/utils/composeOcrOverlay'
import { canvasToJpegBytes, fitBox } from '@/utils/flatCanvas'
import { padTable } from '@/utils/ocrTable'
import { PDF_COMPOSE_SCALE } from '@/utils/pdfCompose'
import type {
  PdfExportKind,
  PdfExportMode,
  PdfOrientation,
  PdfPaperSize,
} from '@/utils/pdfLayouts'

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
  const slideW = 13.333
  const slideH = 7.5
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
  blob: Blob
  name?: string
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

function overlayTextboxes(
  Textbox: typeof import('docx').Textbox,
  Paragraph: typeof import('docx').Paragraph,
  TextRun: typeof import('docx').TextRun,
  ShadingType: typeof import('docx').ShadingType,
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
    const widthIn = Math.max(0.15, glyph.width / scale / 72)
    const heightIn = Math.max(0.12, glyph.height / scale / 72)
    const leftIn = Math.max(0, glyph.x / scale / 72 - widthIn / 2)
    const topIn = Math.max(0, glyph.y / scale / 72 - heightIn / 2)
    if (leftIn > paperW || topIn > paperH) continue
    const fontPt = Math.max(6, Math.round((glyph.fontSize / scale) * 2) / 2)
    children.push(
      new Textbox({
        children: [
          new Paragraph({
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
          left: `${leftIn.toFixed(3)}in` as `${number}in`,
          top: `${topIn.toFixed(3)}in` as `${number}in`,
          wrapStyle: 'none',
          positionHorizontalRelative: 'page',
          positionVerticalRelative: 'page',
          // Keep textboxes above the full-page sheet image (image uses zIndex 0).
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
    ShadingType,
    TextWrappingType,
  } = await import('docx')
  const size = paperSizeInches(options.paper, options.orientation)
  const keepOriginalText = options.keepOriginalText ?? true
  const kind = options.exportKind
  const widthEmu = Math.round(size.widthIn * 914400)
  const heightEmu = Math.round(size.heightIn * 914400)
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
              size: { width: widthEmu, height: heightEmu },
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
  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i]
    const bytes = await blobToPngBytes(sheet.blob)
    children.push(
      new Paragraph({
        children: [
          new ImageRun({
            type: 'png',
            data: bytes,
            transformation: {
              width: Math.round(size.widthIn * 96),
              height: Math.round(size.heightIn * 96),
            },
            floating: {
              horizontalPosition: { relative: 'page', align: 'left', offset: 0 },
              verticalPosition: { relative: 'page', align: 'top', offset: 0 },
              wrap: { type: TextWrappingType.NONE },
              allowOverlap: true,
              // Mixed export: sheet image must sit under OCR textboxes.
              behindDocument: mixed,
              // docx maps `relativeHeight` with `zIndex ? zIndex : …`, so 0 is ignored.
              zIndex: mixed ? 1 : undefined,
            },
          }),
        ],
      }),
    )
    if (mixed) {
      children.push(
        ...overlayTextboxes(
          Textbox,
          Paragraph,
          TextRun,
          ShadingType,
          sheet.overlays,
          keepOriginalText,
          size.widthIn,
          size.heightIn,
        ),
      )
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
              width: widthEmu,
              height: heightEmu,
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
  return Packer.toBlob(doc)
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
