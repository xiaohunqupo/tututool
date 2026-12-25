import type { InjectionKey } from 'vue'
import type { FabricCanvasApi } from '@/composables/useFabricCanvas'

export const fabricApiKey: InjectionKey<FabricCanvasApi> = Symbol('fabricApi')

/** Right-rail Apply: commit in-tool edits and stay on the current tool. */
export const panelApplyKey: InjectionKey<() => Promise<void>> = Symbol('panelApply')

/** Capture live compose overlays/filters before free-sheet insert/remove. */
export const composeCaptureKey: InjectionKey<() => void> = Symbol('composeCapture')
export const insertComposeFreeSheetKey: InjectionKey<(where: 'before' | 'after') => void> =
  Symbol('insertComposeFreeSheet')
export const removeComposeFreeSheetKey: InjectionKey<() => void> = Symbol('removeComposeFreeSheet')
