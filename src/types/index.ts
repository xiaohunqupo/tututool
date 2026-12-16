export type WorkspaceMode = 'preview' | 'edit' | 'pdf' | 'word' | 'ppt'

/** PDF / Word / PPT multi-image compose workspace (shared store + chrome). */
export function isComposeMode(mode: WorkspaceMode): boolean {
  return mode === 'pdf' || mode === 'word' || mode === 'ppt'
}

export type ThemePreference = 'light' | 'dark' | 'system'

export type LocaleCode = 'zh' | 'en'

export type EditorTool =
  | 'adjust'
  | 'annotate'
  | 'tone'
  | 'filter'
  | 'common'
  | 'matting'
  | 'pdfLayout'
  | null

/** Sub-layouts inside the unified annotate tool. */
export type AnnotateLayout =
  | 'select'
  | 'selectRect'
  | 'selectFree'
  | 'selectWand'
  | 'text'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'free'
  | 'brushPen'
  | 'brushInk'
  | 'brushAir'
  | 'brushMarker'
  | 'brushOil'
  | 'brushPencil'
  | 'brushWater'
  | 'fill'
  | 'line'
  | 'arrow'
  | 'star'
  | 'heart'
  | 'location'
  | 'polygon'
  | 'sticker'

/** Drag-to-paint brush layouts (excludes paint-bucket fill). */
export type BrushLayout =
  | 'free'
  | 'brushPen'
  | 'brushInk'
  | 'brushAir'
  | 'brushMarker'
  | 'brushOil'
  | 'brushPencil'
  | 'brushWater'

/** Session palette entry for image stickers (annotate → 贴图). */
export type AnnotateSticker = {
  id: string
  name: string
  /** Object URL or data URL used for both palette thumb and Fabric placement. */
  url: string
}

/** Clip shape applied to stickers (detail toolbar). */
export type StickerShape = 'rect' | 'roundRect' | 'circle'

export type ExportFormat =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif'
  | 'image/gif'
  | 'image/apng'
  | 'image/bmp'
  | 'image/tiff'
  | 'image/x-icon'

/** Crop-time rotate behavior (adjust panel). */
export type CropRotateMode = 'match' | 'free' | 'internal' | 'size'

/**
 * How the crop image is resampled when scaled under the hole (preview + apply).
 * - smooth: bilinear / browser default interpolation
 * - nearest: pixel (nearest-neighbor) scaling
 */
export type CropScaleMode = 'smooth' | 'nearest'

/**
 * Viewport zoom rendering only (status bar). Does not change document / export pixels.
 * Same option labels as crop scale mode; separate state.
 */
export type ViewScaleMode = 'smooth' | 'nearest'

export interface ImageMeta {
  name: string
  width: number
  height: number
  size: number
  type: string
}

export interface SavedPayload {
  blob: Blob
  name: string
  mime: ExportFormat
}
