import type { DefineComponent } from 'vue'

export type WorkspaceMode = 'preview' | 'edit' | 'pdf' | 'word' | 'ppt'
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
export type BrushLayout =
  | 'free'
  | 'brushPen'
  | 'brushInk'
  | 'brushAir'
  | 'brushMarker'
  | 'brushOil'
  | 'brushPencil'
  | 'brushWater'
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

type WorkspacePageProps = {
  theme?: ThemePreference
  initialFile?: File | string | null
  embedded?: boolean
  /** Directory that holds `fonts/`, `tessdata/`, and `tesseract/`. Default relative `./`. */
  assetBase?: string | null
}

type ConvertPageProps = {
  theme?: ThemePreference
  initialFile?: File | string | null
  embedded?: boolean
  intent?: 'convert' | 'compress'
  /** Directory that holds `fonts/`, `tessdata/`, and `tesseract/`. Default relative `./`. */
  assetBase?: string | null
}

export const WorkspacePage: DefineComponent<WorkspacePageProps>
export const ConvertPage: DefineComponent<ConvertPageProps>

export declare function useThemeStore(): {
  preference: ThemePreference
  isDark: boolean
  domScope: Element | null
  setPreference: (next: ThemePreference) => void
  toggleLightDark: () => void
  setDomScope: (el: Element | null) => void
  refreshDom: () => void
}

export declare function useLocaleStore(): {
  locale: LocaleCode
  setLocale: (next: LocaleCode) => void
}

export declare function useWorkspaceStore(): Record<string, unknown>
export declare function useEditorStore(): Record<string, unknown>
export declare function useConvertStore(): Record<string, unknown>

export declare function getPublicAssetBase(): string
export declare function setPublicAssetBase(base: string | null | undefined): void
