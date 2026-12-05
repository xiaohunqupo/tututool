export type WorkspaceMode = 'preview' | 'edit'

export type ThemePreference = 'light' | 'dark' | 'system'

export type LocaleCode = 'zh' | 'en'

export type EditorTool =
  | 'adjust'
  | 'draw'
  | 'shape'
  | 'icon'
  | 'text'
  | 'mask'
  | 'filter'
  | null

export type ExportFormat = 'image/jpeg' | 'image/png' | 'image/webp'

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
