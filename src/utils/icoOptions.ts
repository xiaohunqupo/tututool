/** ICO color depth (bits per pixel). */
export type IcoColorDepth = 1 | 4 | 8 | 24 | 32

export type IcoSize = { width: number; height: number }

export type IcoEncodeOptions = {
  colorDepth: IcoColorDepth
  sizes: IcoSize[]
}

/** Preset square sizes shown in the convert UI (px). */
export const ICO_PRESET_SIZES = [256, 128, 96, 80, 72, 64, 48, 32, 24, 16] as const

/** Defaults matching common Windows icon sets (checked in the reference UI). */
export const ICO_DEFAULT_PRESET_SIZES: readonly number[] = [256, 128, 64, 48, 32, 24, 16]

export const ICO_COLOR_OPTIONS: { value: IcoColorDepth; label: string; labelEn: string }[] = [
  { value: 32, label: '24位真色彩+Alpha通道 (32位)', labelEn: 'True Color + Alpha (32-bit)' },
  { value: 24, label: '24位真色彩 (24位)', labelEn: 'True Color (24-bit)' },
  { value: 8, label: '256色 (8位)', labelEn: '256 colors (8-bit)' },
  { value: 4, label: '16色 (4位)', labelEn: '16 colors (4-bit)' },
  { value: 1, label: '单色 (1位)', labelEn: 'Monochrome (1-bit)' },
]

export const ICO_MAX_SIDE = 256
export const ICO_MIN_SIDE = 1
export const ICO_DEFAULT_CUSTOM = { width: 96, height: 96 }

export function clampIcoSide(n: number): number {
  if (!Number.isFinite(n)) return ICO_DEFAULT_CUSTOM.width
  return Math.min(ICO_MAX_SIDE, Math.max(ICO_MIN_SIDE, Math.round(n)))
}

export function defaultIcoEncodeOptions(): IcoEncodeOptions {
  return {
    colorDepth: 32,
    sizes: ICO_DEFAULT_PRESET_SIZES.map((s) => ({ width: s, height: s })),
  }
}

/** Deduplicate and clamp sizes; drop empties. */
export function normalizeIcoSizes(sizes: IcoSize[]): IcoSize[] {
  const seen = new Set<string>()
  const out: IcoSize[] = []
  for (const s of sizes) {
    const width = clampIcoSide(s.width)
    const height = clampIcoSide(s.height)
    const key = `${width}x${height}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ width, height })
  }
  return out
}

export function formatIcoSizeLabel(size: IcoSize): string {
  return `${size.width}*${size.height}`
}

export function summarizeIcoSizes(sizes: IcoSize[]): string {
  if (!sizes.length) return ''
  return sizes.map(formatIcoSizeLabel).join(',')
}
