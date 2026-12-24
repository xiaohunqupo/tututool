import type { InjectionKey } from 'vue'
import type { FabricCanvasApi } from '@/composables/useFabricCanvas'

export const fabricApiKey: InjectionKey<FabricCanvasApi> = Symbol('fabricApi')

/** Right-rail Apply: commit in-tool edits and stay on the current tool. */
export const panelApplyKey: InjectionKey<() => Promise<void>> = Symbol('panelApply')
