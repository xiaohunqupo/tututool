import type { OcrWord } from '@/utils/ocrTable'

export type InpaintRect = {
  x0: number
  y0: number
  x1: number
  y1: number
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}

function expandRect(rect: InpaintRect, pad: number, width: number, height: number): InpaintRect {
  return {
    x0: clamp(Math.floor(rect.x0 - pad), 0, width),
    y0: clamp(Math.floor(rect.y0 - pad), 0, height),
    x1: clamp(Math.ceil(rect.x1 + pad), 0, width),
    y1: clamp(Math.ceil(rect.y1 + pad), 0, height),
  }
}

function sampleBorderMedian(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  rect: InpaintRect,
): [number, number, number] {
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    // Skip interior samples — only the ring around the wipe box.
    if (x > rect.x0 && x < rect.x1 - 1 && y > rect.y0 && y < rect.y1 - 1) return
    const i = (y * width + x) * 4
    rs.push(data[i] ?? 255)
    gs.push(data[i + 1] ?? 255)
    bs.push(data[i + 2] ?? 255)
  }

  for (let x = rect.x0; x < rect.x1; x++) {
    push(x, rect.y0)
    push(x, rect.y1 - 1)
  }
  for (let y = rect.y0 + 1; y < rect.y1 - 1; y++) {
    push(rect.x0, y)
    push(rect.x1 - 1, y)
  }

  const median = (values: number[]) => {
    if (!values.length) return 255
    const sorted = [...values].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)] ?? 255
  }
  return [median(rs), median(gs), median(bs)]
}

function fillRect(
  data: Uint8ClampedArray,
  width: number,
  rect: InpaintRect,
  color: [number, number, number],
) {
  const [r, g, b] = color
  for (let y = rect.y0; y < rect.y1; y++) {
    for (let x = rect.x0; x < rect.x1; x++) {
      const i = (y * width + x) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = 255
    }
  }
}

/** Expand OCR word boxes into wipe rectangles (merged lightly by overlap). */
export function wipeRectsFromWords(words: OcrWord[], pad = 3): InpaintRect[] {
  return words
    .filter((word) => word.text.trim())
    .map((word) => ({
      x0: word.x0,
      y0: word.y0,
      x1: word.x1,
      y1: word.y1,
    }))
    .map((rect) => ({
      x0: rect.x0 - pad,
      y0: rect.y0 - pad,
      x1: rect.x1 + pad,
      y1: rect.y1 + pad,
    }))
}

/**
 * Wipe text-like rectangles by filling each with the median color of its border.
 * Mutates the canvas pixels in place and returns the same canvas.
 */
export function wipeTextRegions(canvas: HTMLCanvasElement, rects: InpaintRect[], pad = 2) {
  const ctx = canvas.getContext('2d')
  if (!ctx || !rects.length) return canvas
  const { width, height } = canvas
  const image = ctx.getImageData(0, 0, width, height)
  const data = image.data
  for (const raw of rects) {
    const rect = expandRect(raw, pad, width, height)
    if (rect.x1 - rect.x0 < 1 || rect.y1 - rect.y0 < 1) continue
    const color = sampleBorderMedian(data, width, height, rect)
    fillRect(data, width, rect, color)
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

export function wipeOcrWords(canvas: HTMLCanvasElement, words: OcrWord[], pad = 3) {
  return wipeTextRegions(canvas, wipeRectsFromWords(words, pad), 0)
}

function luma(r: number, g: number, b: number) {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

/**
 * Sample the original glyph ink color inside an OCR box (call before wipe).
 * Picks pixels that differ from the local border/background; falls back to a
 * contrasting black/white if the box is too flat.
 */
export function sampleWordInkColor(
  canvas: HTMLCanvasElement,
  word: Pick<OcrWord, 'x0' | 'y0' | 'x1' | 'y1'>,
): { r: number; g: number; b: number } {
  const ctx = canvas.getContext('2d')
  const width = canvas.width
  const height = canvas.height
  if (!ctx || !width || !height) return { r: 20, g: 20, b: 20 }

  const x0 = clamp(Math.floor(word.x0), 0, width)
  const y0 = clamp(Math.floor(word.y0), 0, height)
  const x1 = clamp(Math.ceil(word.x1), 0, width)
  const y1 = clamp(Math.ceil(word.y1), 0, height)
  if (x1 - x0 < 1 || y1 - y0 < 1) return { r: 20, g: 20, b: 20 }

  const { data } = ctx.getImageData(0, 0, width, height)
  const [br, bg, bb] = sampleBorderMedian(data, width, height, { x0, y0, x1, y1 })
  const bgL = luma(br, bg, bb)
  const threshold = 48

  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  const stepX = Math.max(1, Math.floor((x1 - x0) / 48))
  const stepY = Math.max(1, Math.floor((y1 - y0) / 48))
  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const i = (y * width + x) * 4
      const r = data[i] ?? 0
      const g = data[i + 1] ?? 0
      const b = data[i + 2] ?? 0
      const dist = Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb)
      if (dist >= threshold) {
        rs.push(r)
        gs.push(g)
        bs.push(b)
      }
    }
  }

  const median = (values: number[]) => {
    if (!values.length) return 0
    const sorted = [...values].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)] ?? 0
  }

  if (rs.length >= 3) {
    return { r: median(rs), g: median(gs), b: median(bs) }
  }

  // Flat / tiny box: choose readable contrast against the wipe fill color.
  return bgL < 140 ? { r: 245, g: 245, b: 245 } : { r: 20, g: 20, b: 20 }
}

/** Attach sampled ink colors to words (mutates copies; call before wipe). */
export function withSampledInkColors(canvas: HTMLCanvasElement, words: OcrWord[]): OcrWord[] {
  return words.map((word) => ({
    ...word,
    color: sampleWordInkColor(canvas, word),
  }))
}
