import { ConvertActionError } from '@/utils/convertErrors'
import { wordsToTable, type OcrWord } from '@/utils/ocrTable'

type OcrWordBox = {
  text?: string
  confidence?: number
  bbox?: { x0: number; y0: number; x1: number; y1: number }
}

type OcrPage = {
  text?: string
  words?: OcrWordBox[]
}

type OcrWorker = {
  recognize: (image: HTMLCanvasElement) => Promise<{ data: OcrPage }>
}

let workerPromise: Promise<OcrWorker> | null = null

function getWorker() {
  if (!workerPromise) {
    workerPromise = import('tesseract.js')
      .then((mod) => {
        const Tesseract = mod.default ?? mod
        return Tesseract.createWorker('chi_sim+eng')
      })
      .catch((error: unknown) => {
        workerPromise = null
        throw error
      })
  }
  return workerPromise
}

function scaledForOcr(source: HTMLCanvasElement) {
  const maxEdge = 2000
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height, 1))
  if (scale === 1) return source
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return source
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function recognizeImage(canvas: HTMLCanvasElement) {
  try {
    const worker = await getWorker()
    const result = await worker.recognize(scaledForOcr(canvas))
    const page = result.data as OcrPage
    const words: OcrWord[] = (page.words ?? []).map((word) => ({
      text: word.text ?? '',
      confidence: word.confidence ?? 0,
      x0: word.bbox?.x0 ?? 0,
      y0: word.bbox?.y0 ?? 0,
      x1: word.bbox?.x1 ?? 0,
      y1: word.bbox?.y1 ?? 0,
    }))
    let rows = wordsToTable(words)
    const text = (page.text ?? '').replace(/\s+$/g, '').trim()
    if (!rows.length && text) {
      rows = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => [line])
    }
    return { text, rows }
  } catch (error) {
    if (error instanceof ConvertActionError) throw error
    console.error(error)
    throw new ConvertActionError('ocr-failed')
  }
}
