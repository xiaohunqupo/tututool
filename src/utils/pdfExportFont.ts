/** PDF text-layer font choice. Bundled face is the official open-source default. */

export const PDF_BUNDLED_FONT = 'LXGW975HazyGoSC'

export const PDF_EXPORT_FONT_PRESETS = [
  { label: '霞鹜黑体', value: PDF_BUNDLED_FONT },
  { label: '微软雅黑', value: 'Microsoft YaHei' },
  { label: '黑体', value: 'SimHei' },
  { label: '宋体', value: 'SimSun' },
  { label: '楷体', value: 'KaiTi' },
  { label: 'Arial', value: 'Arial' },
] as const

type LocalFontData = {
  family: string
  fullName: string
  postscriptName: string
  style: string
  blob: () => Promise<Blob>
}

type QueryLocalFonts = (options?: { postscriptNames?: string[] }) => Promise<LocalFontData[]>

export function isBundledPdfFont(family: string | null | undefined) {
  const value = (family ?? '').trim()
  return !value || value === PDF_BUNDLED_FONT || value === 'sans-serif'
}

export function canQueryLocalFonts() {
  return typeof (globalThis as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts === 'function'
}

export function pickRegularLocalFont(fonts: LocalFontData[], family: string) {
  const wanted = family.trim().toLowerCase()
  const matched = fonts.filter((font) => {
    return (
      font.family.toLowerCase() === wanted ||
      font.fullName.toLowerCase() === wanted ||
      font.postscriptName.toLowerCase() === wanted
    )
  })
  if (!matched.length) return null
  const regular = matched.find((font) => /^(regular|normal|roman|book|常规|標準|标准)$/i.test(font.style))
  return regular ?? matched[0] ?? null
}

async function bytesFromBlob(blob: Blob) {
  const buffer = await blob.arrayBuffer()
  if (buffer.byteLength < 1000) throw new Error('字体文件无效')
  return new Uint8Array(buffer)
}

async function queryLocalFontBytes(family: string) {
  const query = (globalThis as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts
  if (typeof query !== 'function') {
    throw new Error('当前浏览器无法读取本机字体，请改用开源字体或选择字体文件')
  }
  const fonts = await query()
  const hit = pickRegularLocalFont(fonts, family)
  if (!hit) throw new Error(`未找到字体：${family}`)
  return bytesFromBlob(await hit.blob())
}

export type PdfExportFontLoad = {
  /** `null` means embed the bundled open-source face. */
  bytes: Uint8Array | null
  /** True when the chosen local/system face could not be read and bundled is used. */
  fallback: boolean
}

/** Resolve bytes for the user-selected PDF export font. */
export async function loadPdfExportFontBytes(
  family: string | null | undefined,
  fileBytes?: Uint8Array | null,
): Promise<PdfExportFontLoad> {
  if (fileBytes?.byteLength) return { bytes: fileBytes, fallback: false }
  if (isBundledPdfFont(family)) return { bytes: null, fallback: false }
  try {
    return { bytes: await queryLocalFontBytes(String(family)), fallback: false }
  } catch {
    return { bytes: null, fallback: true }
  }
}

export async function listLocalFontFamilies() {
  const query = (globalThis as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts
  if (typeof query !== 'function') return [] as string[]
  const fonts = await query()
  return [...new Set(fonts.map((font) => font.family).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'zh'),
  )
}
