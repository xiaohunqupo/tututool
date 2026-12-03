import type { InjectionKey } from 'vue'
import type { FabricCanvasApi } from '@/composables/useFabricCanvas'

export const fabricApiKey: InjectionKey<FabricCanvasApi> = Symbol('fabricApi')
