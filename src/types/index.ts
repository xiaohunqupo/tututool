export type WorkspaceMode = 'preview' | 'edit'

export type ThemePreference = 'light' | 'dark' | 'system'

export type LocaleCode = 'zh' | 'en'

export type EditorTool =
  | 'adjust'
  | 'annotate'
  | 'mask'
  | 'tone'
  | 'filter'
  | 'optimize'
  | null

/** Sub-layouts inside the unified annotate tool (text / shapes / draw / icons). */
export type AnnotateLayout =
  | 'text'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'free'
  | 'line'
  | 'arrow'
  | 'star'
  | 'heart'
  | 'location'
  | 'polygon'

export type ExportFormat =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif'
  | 'image/gif'
  | 'image/bmp'
  | 'image/tiff'
  | 'image/x-icon'

/** Crop-time rotate behavior (adjust panel). */
export type CropRotateMode = 'match' | 'free' | 'internal' | 'size'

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
