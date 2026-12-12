import type { ExportFormat } from '@/types'

export type OpenMimeHint =
  | ExportFormat
  | 'image/heic'
  | 'image/heif'
  | 'image/svg+xml'
  | 'image/*'

export interface ExportFormatOption {
  mime: ExportFormat
  label: string
  ext: string
  /** Show quality slider in convert/compress UI. */
  quality: boolean
  /** Fill white under translucent pixels before encode. */
  opaqueBackground: boolean
}

/** Formats the app can write via canvas / codec helpers. */
export const EXPORT_FORMAT_OPTIONS: ExportFormatOption[] = [
  { mime: 'image/png', label: 'PNG', ext: 'png', quality: false, opaqueBackground: false },
  { mime: 'image/jpeg', label: 'JPG', ext: 'jpg', quality: true, opaqueBackground: true },
  { mime: 'image/webp', label: 'WebP', ext: 'webp', quality: true, opaqueBackground: false },
  { mime: 'image/avif', label: 'AVIF', ext: 'avif', quality: true, opaqueBackground: false },
  { mime: 'image/gif', label: 'GIF', ext: 'gif', quality: false, opaqueBackground: false },
  { mime: 'image/apng', label: 'APNG', ext: 'apng', quality: false, opaqueBackground: false },
  { mime: 'image/bmp', label: 'BMP', ext: 'bmp', quality: false, opaqueBackground: true },
  { mime: 'image/tiff', label: 'TIFF', ext: 'tiff', quality: false, opaqueBackground: false },
  { mime: 'image/x-icon', label: 'ICO', ext: 'ico', quality: false, opaqueBackground: false },
]

export const EXPORT_FORMATS = EXPORT_FORMAT_OPTIONS.map((o) => o.mime)

/** File input accept list (open / convert). */
export const OPEN_ACCEPT = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/apng',
  'image/bmp',
  'image/tiff',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/heic',
  'image/heif',
  'image/svg+xml',
  '.tif',
  '.tiff',
  '.heic',
  '.heif',
  '.ico',
  '.apng',
  'image/*',
].join(',')

const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  apng: 'image/apng',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  ico: 'image/x-icon',
  heic: 'image/heic',
  heif: 'image/heif',
  svg: 'image/svg+xml',
}

const OPEN_EXT = new Set(Object.keys(EXT_MIME))

export function exportOption(mime: ExportFormat): ExportFormatOption {
  return (
    EXPORT_FORMAT_OPTIONS.find((o) => o.mime === mime) ||
    EXPORT_FORMAT_OPTIONS[0]!
  )
}

export function isExportFormat(value: string): value is ExportFormat {
  return EXPORT_FORMATS.includes(value as ExportFormat)
}

export function formatSupportsQuality(mime: ExportFormat): boolean {
  return exportOption(mime).quality
}

export function formatNeedsOpaqueBackground(mime: ExportFormat): boolean {
  return exportOption(mime).opaqueBackground
}

export function extForMime(mime: ExportFormat): string {
  return exportOption(mime).ext
}

export function mimeFromFileName(name: string): string | null {
  const ext = name.split('.').pop()?.toLowerCase()
  if (!ext) return null
  return EXT_MIME[ext] ?? null
}

export function resolveInputMime(file: Blob | File): string {
  const typed = (file.type || '').toLowerCase()
  if (typed && typed !== 'application/octet-stream') {
    if (typed === 'image/jpg') return 'image/jpeg'
    if (typed === 'image/tif') return 'image/tiff'
    if (typed === 'image/vnd.microsoft.icon') return 'image/x-icon'
    return typed
  }
  if (file instanceof File) {
    return mimeFromFileName(file.name) || 'application/octet-stream'
  }
  return 'application/octet-stream'
}

export function isHeicMime(mime: string): boolean {
  return mime === 'image/heic' || mime === 'image/heif'
}

export function isTiffMime(mime: string): boolean {
  return mime === 'image/tiff' || mime === 'image/tif'
}

/** Browser `<img>` / Fabric can usually decode these without a polyfill. */
export function isBrowserDecodableMime(mime: string): boolean {
  return (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    mime === 'image/gif' ||
    mime === 'image/apng' ||
    mime === 'image/bmp' ||
    mime === 'image/avif' ||
    mime === 'image/svg+xml' ||
    mime === 'image/x-icon' ||
    mime === 'image/vnd.microsoft.icon' ||
    mime === 'image/*'
  )
}

export function isAnimatedMime(mime: string): boolean {
  return mime === 'image/gif' || mime === 'image/apng'
}

export function isOpenableImageFile(file: File): boolean {
  const mime = resolveInputMime(file)
  if (mime.startsWith('image/') || isHeicMime(mime) || isTiffMime(mime)) return true
  const ext = file.name.split('.').pop()?.toLowerCase()
  return Boolean(ext && OPEN_EXT.has(ext))
}
