import { canvasToJpegBytes, fitBox } from '@/utils/flatCanvas'
import { padTable } from '@/utils/ocrTable'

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
