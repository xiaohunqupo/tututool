/* Host must import tdesign-vue-next CSS once (§D.2). Do not re-bundle it here. */
import '@/utils/fabricFilterBackend'
import '@/styles/tokens.css'
import '@/styles/theme.css'
import '@/styles/editor-ui.css'

export { default as WorkspacePage } from '@/pages/WorkspacePage.vue'
export { default as ConvertPage } from '@/pages/ConvertPage.vue'
export { useThemeStore } from '@/stores/theme'
export { useLocaleStore } from '@/stores/locale'
export { useWorkspaceStore } from '@/stores/workspace'
export { useEditorStore } from '@/stores/editor'
export { useConvertStore } from '@/stores/convert'
export { getPublicAssetBase, setPublicAssetBase } from '@/utils/publicAssetBase'
export type {
  WorkspaceMode,
  ThemePreference,
  LocaleCode,
  EditorTool,
  ExportFormat,
  ImageMeta,
  SavedPayload,
} from '@/types'
