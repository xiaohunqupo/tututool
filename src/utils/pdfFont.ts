import fontkit from '@pdf-lib/fontkit'
import { onPublicAssetBaseChange, resolvePublicAssetUrl } from '@/utils/publicAssetBase'

type PdfDoc = {
  registerFontkit: (kit: typeof fontkit) => void
  embedFont: (
    bytes: Uint8Array,
    options?: { subset?: boolean },
  ) => Promise<{
    widthOfTextAtSize: (text: string, size: number) => number
    heightAtSize: (size: number) => number
  }>
}

let fontBytesPromise: Promise<Uint8Array> | null = null

/** Open CJK faces shipped under /public/fonts (subset-embedded into PDF). */
const FONT_CANDIDATES = [
  'fonts/LXGW975HazyGoSC-Regular.ttf',
  'fonts/NotoSansSC-Regular.otf',
  'fonts/SourceHanSansSC-Regular.otf',
]

onPublicAssetBaseChange(() => {
  fontBytesPromise = null
})

/** Relative font URL under the host-set (or default `./`) public asset base. */
function publicFontUrl(path: string) {
  return resolvePublicAssetUrl(path)
}

async function loadFontBytes(): Promise<Uint8Array> {
  if (!fontBytesPromise) {
    fontBytesPromise = (async () => {
      let lastError: unknown
      for (const path of FONT_CANDIDATES) {
        try {
          const res = await fetch(publicFontUrl(path))
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const buffer = await res.arrayBuffer()
          if (buffer.byteLength < 10_000) throw new Error('font too small')
          return new Uint8Array(buffer)
        } catch (error) {
          lastError = error
        }
      }
      throw lastError instanceof Error
        ? lastError
        : new Error('无法加载中文字体，文字型导出需要站点 fonts 目录下的开源 CJK 字体')
    })().catch((error) => {
      fontBytesPromise = null
      throw error
    })
  }
  return fontBytesPromise
}

async function embedFontBytes(pdf: PdfDoc, bytes: Uint8Array) {
  pdf.registerFontkit(fontkit)
  try {
    return await pdf.embedFont(bytes, { subset: true })
  } catch {
    // TTC / some OTFs reject subsetting — embed the full face.
    return await pdf.embedFont(bytes)
  }
}

/** Embed a CJK-capable font into a pdf-lib document (subset when possible). */
export async function embedCjkFont(pdf: PdfDoc) {
  return embedFontBytes(pdf, await loadFontBytes())
}

/** Embed user-selected bytes, or the bundled open-source CJK face when bytes are omitted. */
export async function embedPdfExportFont(pdf: PdfDoc, bytes?: Uint8Array | null) {
  if (bytes?.byteLength) return embedFontBytes(pdf, bytes)
  return embedCjkFont(pdf)
}

type MeasurableFont = {
  widthOfTextAtSize: (text: string, size: number) => number
}

/**
 * Some fontkit layouts throw on odd runs. Fall back to a stable advance
 * estimate so text export does not abort.
 */
export function safeWidthOfTextAtSize(font: MeasurableFont, text: string, size: number) {
  try {
    return font.widthOfTextAtSize(text, size)
  } catch {
    let units = 0
    for (const ch of text) {
      const code = ch.codePointAt(0) ?? 0
      units += code > 0xff ? 1 : 0.55
    }
    return units * size
  }
}

type PdfDrawPage = {
  drawText: (
    text: string,
    options: {
      x: number
      y: number
      size: number
      font: MeasurableFont
      color?: unknown
      rotate?: { angle: number }
    },
  ) => void
}

/** Prefer the embedded CJK face; latinFont is only a measure/draw fallback. */
export function safeWidthOfMixedText(
  font: MeasurableFont,
  latinFont: MeasurableFont,
  text: string,
  size: number,
) {
  try {
    return font.widthOfTextAtSize(text, size)
  } catch {
    try {
      return latinFont.widthOfTextAtSize(text, size)
    } catch {
      return safeWidthOfTextAtSize(font, text, size)
    }
  }
}

/**
 * Draw with the embedded open CJK font (霞鹜黑体) for CJK + Latin in one face.
 * Helvetica is only used if a glyph run fails on the primary font.
 */
export function drawPdfTextSafe(
  page: PdfDrawPage,
  text: string,
  options: {
    x: number
    y: number
    size: number
    font: MeasurableFont
    latinFont: MeasurableFont
    color?: unknown
    rotate?: { angle: number }
  },
) {
  const { x, y, size, font, latinFont, color, rotate } = options
  try {
    page.drawText(text, { x, y, size, font, color, rotate })
    return
  } catch {
    // Per-glyph fallback below.
  }

  const angleDeg = rotate?.angle ?? 0
  const rad = (angleDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  let cx = x
  let cy = y

  for (const ch of text) {
    let drawnFace: MeasurableFont | null = null
    for (const candidate of [font, latinFont]) {
      try {
        page.drawText(ch, { x: cx, y: cy, size, font: candidate, color, rotate })
        drawnFace = candidate
        break
      } catch {
        // try next face
      }
    }
    const w = drawnFace
      ? safeWidthOfTextAtSize(drawnFace, ch, size)
      : size * ((ch.codePointAt(0) ?? 0) > 0xff ? 1 : 0.55)
    cx += w * cos
    cy += w * sin
  }
}

/** WinAnsi fallback when a rare glyph fails on the primary CJK face. */
export async function embedLatinFont(pdf: {
  embedFont: (font: unknown) => Promise<MeasurableFont>
}) {
  const { StandardFonts } = await import('pdf-lib')
  return pdf.embedFont(StandardFonts.Helvetica)
}
