import { ConvertActionError } from '@/utils/convertErrors'
import { wordsToTable, type OcrWord } from '@/utils/ocrTable'
import { resolvePublicAssetUrl } from '@/utils/publicAssetBase'

type OcrWordBox = {
  text?: string
  confidence?: number
  bbox?: { x0: number; y0: number; x1: number; y1: number }
}

type OcrLine = { words?: OcrWordBox[] }
type OcrParagraph = { lines?: OcrLine[] }
type OcrBlock = { paragraphs?: OcrParagraph[] }

type OcrPage = {
  text?: string
  words?: OcrWordBox[]
  blocks?: OcrBlock[] | null
}

type OcrWorker = {
  recognize: (
    image: HTMLCanvasElement,
    options?: Record<string, unknown>,
    output?: { text?: boolean; blocks?: boolean },
  ) => Promise<{ data: OcrPage }>
  terminate?: () => Promise<void>
}

export type OcrRecognizeResult = {
  text: string
  rows: string[][]
  /** Word boxes in source-canvas pixel space (after undoing OCR downscale). */
  words: OcrWord[]
  /** Scale applied when sending pixels to the OCR worker (≤ 1). */
  scale: number
}

export type OcrProgress = {
  /** Worker phase, e.g. loading language / recognizing text. */
  status: string
  /** 0..1 within the current worker job. */
  progress: number
}

/** First-time OCR module load (assets + worker), separate from per-image recognize. */
export type OcrLoadProgress = {
  /** 0..1 overall first-load progress. */
  progress: number
}

const WORKER_INIT_TIMEOUT_MS = 45_000
const WORKER_PING_TIMEOUT_MS = 2_500
/** Bump when traineddata packaging changes so stale IndexedDB caches are ignored. */
const OCR_CACHE_KEY = 'tututool-tess-v3'

let workerPromise: Promise<OcrWorker> | null = null
let workerReady = false
/** Invalidates in-flight createWorker after abort/timeout so retries are not stuck. */
let loadGeneration = 0
let progressHandler: ((info: OcrProgress) => void) | null = null
let loadProgressHandler: ((info: OcrLoadProgress) => void) | null = null

/** Public asset directory under the host-set (or default relative) base. */
function publicAsset(dir: string) {
  return resolvePublicAssetUrl(dir).replace(/\/$/, '')
}

function abortError() {
  const err = new Error('Aborted')
  err.name = 'AbortError'
  return err
}

function throwIfAborted(isAborted?: () => boolean) {
  if (isAborted?.()) throw abortError()
}

function reportLoad(progress: number) {
  loadProgressHandler?.({
    progress: Math.max(0, Math.min(1, progress)),
  })
}

/** Map tesseract createWorker logger phases onto a smooth 0..1 first-load bar. */
function mapInitProgress(status: string, progress: number) {
  const p = Math.max(0, Math.min(1, progress))
  if (status.includes('core')) return 0.05 + p * 0.2
  if (status.includes('initializing tesseract')) return 0.25 + p * 0.1
  if (status.includes('language') || status.includes('traineddata')) return 0.35 + p * 0.5
  if (status.includes('api')) return 0.85 + p * 0.15
  return 0.35 + p * 0.5
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`))
    }, ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/** Reject if `isAborted` becomes true while `promise` is still pending. */
function awaitWhile<T>(promise: Promise<T>, isAborted?: () => boolean): Promise<T> {
  if (!isAborted) return promise
  return new Promise<T>((resolve, reject) => {
    const timer = window.setInterval(() => {
      if (!isAborted()) return
      window.clearInterval(timer)
      reject(abortError())
    }, 200)
    promise.then(
      (value) => {
        window.clearInterval(timer)
        resolve(value)
      },
      (error: unknown) => {
        window.clearInterval(timer)
        reject(error)
      },
    )
  })
}

/** Fail fast when the environment cannot run Web Workers (e.g. some embedded browsers). */
async function assertWorkersAvailable() {
  await new Promise<void>((resolve, reject) => {
    let settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      try {
        worker.terminate()
      } catch {
        // ignore
      }
      if (error) reject(error)
      else resolve()
    }
    const timer = window.setTimeout(
      () => finish(new Error('Web Worker unavailable')),
      WORKER_PING_TIMEOUT_MS,
    )
    let worker: Worker
    try {
      const src = 'onmessage=function(e){postMessage(e.data)}'
      worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)))
      return
    }
    worker.onmessage = () => finish()
    worker.onerror = () => finish(new Error('Web Worker error'))
    worker.postMessage('ping')
  })
}

async function createOcrWorker(generation: number): Promise<OcrWorker> {
  const mod = await import('tesseract.js')
  if (generation !== loadGeneration) throw abortError()
  const Tesseract = mod.default ?? mod
  // Serve uncompressed `.traineddata` from /public/tessdata.
  // Vite (and many static hosts) treat `*.gz` as Content-Encoding: gzip, so the
  // browser already decompresses the body — Tesseract then fails/hangs gunzipping.
  const worker = await withTimeout(
    Tesseract.createWorker('chi_sim+eng', 1, {
      langPath: publicAsset('tessdata'),
      workerPath: `${publicAsset('tesseract')}/worker.min.js`,
      corePath: publicAsset('tesseract'),
      gzip: false,
      cachePath: OCR_CACHE_KEY,
      cacheMethod: 'write',
      // Direct worker URL is more reliable than blob+importScripts in some browsers.
      workerBlobURL: false,
      logger: (m: { status?: string; progress?: number }) => {
        const status = String(m.status ?? '')
        const progress = typeof m.progress === 'number' ? m.progress : 0
        if (!workerReady) reportLoad(mapInitProgress(status, progress))
        progressHandler?.({ status, progress })
      },
      errorHandler: (error: unknown) => {
        console.error('[ocr]', error)
      },
    }),
    WORKER_INIT_TIMEOUT_MS,
    'OCR model load',
  )
  if (generation !== loadGeneration) {
    try {
      await worker.terminate?.()
    } catch {
      // ignore
    }
    throw abortError()
  }
  return worker as unknown as OcrWorker
}

function invalidateLoad() {
  loadGeneration += 1
  workerPromise = null
  workerReady = false
}

function getWorker(): Promise<OcrWorker> {
  if (!workerPromise) {
    const generation = loadGeneration
    workerPromise = createOcrWorker(generation)
      .then((worker) => {
        if (generation !== loadGeneration) {
          void worker.terminate?.()
          throw abortError()
        }
        workerReady = true
        reportLoad(1)
        return worker
      })
      .catch((error: unknown) => {
        if (generation === loadGeneration) {
          workerPromise = null
          workerReady = false
        }
        throw error
      })
  }
  return workerPromise
}

export function isOcrReady() {
  return workerReady
}

/**
 * Ensure the OCR worker and language models are loaded.
 * Call this before recognize/export so the UI can show a dedicated first-load phase.
 */
export async function ensureOcrReady(options?: {
  onProgress?: (info: OcrLoadProgress) => void
  isAborted?: () => boolean
}): Promise<void> {
  if (workerReady && workerPromise) {
    await workerPromise
    options?.onProgress?.({ progress: 1 })
    return
  }

  const prevLoad = loadProgressHandler
  loadProgressHandler = options?.onProgress ?? null
  try {
    throwIfAborted(options?.isAborted)
    reportLoad(0.02)

    if (!workerPromise) {
      await assertWorkersAvailable()
      throwIfAborted(options?.isAborted)
      reportLoad(0.04)
    }

    await awaitWhile(getWorker(), options?.isAborted)
    throwIfAborted(options?.isAborted)
    reportLoad(1)
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      invalidateLoad()
      throw error
    }
    invalidateLoad()
    if (error instanceof ConvertActionError) throw error
    console.error(error)
    throw new ConvertActionError('ocr-failed')
  } finally {
    loadProgressHandler = prevLoad
  }
}

/**
 * Match the pre-export OCR prep that Excel/Word used successfully:
 * only downscale long edge to 2000, white letterbox, no invert/gray/PSM hacks.
 * (Aggressive preprocess was reducing recall on the same images.)
 */
function scaledForOcr(source: HTMLCanvasElement) {
  const maxEdge = 2000
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height, 1))
  if (scale === 1) return { canvas: source, scale: 1 }
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return { canvas: source, scale: 1 }
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return { canvas, scale }
}

function mapBox(
  box: { x0: number; y0: number; x1: number; y1: number },
  scale: number,
): { x0: number; y0: number; x1: number; y1: number } {
  if (scale === 1) return box
  const inv = 1 / scale
  return {
    x0: box.x0 * inv,
    y0: box.y0 * inv,
    x1: box.x1 * inv,
    y1: box.y1 * inv,
  }
}

/** tesseract.js v7 defaults to text-only; word boxes live under blocks. */
function collectWords(page: OcrPage): OcrWordBox[] {
  if (page.words?.length) return page.words
  const words: OcrWordBox[] = []
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) words.push(word)
      }
    }
  }
  return words
}

export async function recognizeImage(
  canvas: HTMLCanvasElement,
  options?: { onProgress?: (info: OcrProgress) => void },
): Promise<OcrRecognizeResult> {
  const prev = progressHandler
  progressHandler = options?.onProgress ?? null
  try {
    if (!workerReady) await ensureOcrReady()
    const worker = await getWorker()
    const prepared = scaledForOcr(canvas)
    // v7 default output is `{ text: true }` only — request blocks for word boxes.
    const result = await worker.recognize(prepared.canvas, {}, { text: true, blocks: true })
    const page = result.data as OcrPage
    const words: OcrWord[] = collectWords(page).map((word) => {
      const box = mapBox(
        {
          x0: word.bbox?.x0 ?? 0,
          y0: word.bbox?.y0 ?? 0,
          x1: word.bbox?.x1 ?? 0,
          y1: word.bbox?.y1 ?? 0,
        },
        prepared.scale,
      )
      return {
        text: word.text ?? '',
        confidence: word.confidence ?? 0,
        x0: box.x0,
        y0: box.y0,
        x1: box.x1,
        y1: box.y1,
      }
    })
    let rows = wordsToTable(words)
    const text = (page.text ?? '').replace(/\s+$/g, '').trim()
    if (!rows.length && text) {
      rows = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => [line])
    }
    return { text, rows, words, scale: prepared.scale }
  } catch (error) {
    if (error instanceof ConvertActionError) throw error
    console.error(error)
    throw new ConvertActionError('ocr-failed')
  } finally {
    progressHandler = prev
  }
}
