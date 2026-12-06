import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { ExportFormat } from '@/types'
import type { CompressMethod, TargetSizeUnit } from '@/utils/imageCompress'
import {
  defaultIcoEncodeOptions,
  type IcoColorDepth,
  type IcoEncodeOptions,
  type IcoSize,
} from '@/utils/icoOptions'

export type ConvertIntent = 'convert' | 'compress'

export const useConvertStore = defineStore('convert', () => {
  const visible = ref(false)
  const intent = ref<ConvertIntent>('convert')
  const format = ref<ExportFormat>('image/jpeg')
  const quality = ref(0.8)
  const compressMethod = ref<CompressMethod>('standard')
  const targetValue = ref(200)
  const targetUnit = ref<TargetSizeUnit>('KB')
  const outWidth = ref(0)
  const outHeight = ref(0)
  const lockRatio = ref(true)
  const icoColorDepth = ref<IcoColorDepth>(32)
  const icoSizes = ref<IcoSize[]>(defaultIcoEncodeOptions().sizes)

  function open(next: ConvertIntent = 'convert') {
    intent.value = next
    visible.value = true
    if (next === 'compress') {
      quality.value = 0.7
      compressMethod.value = 'standard'
      format.value = 'image/jpeg'
    }
  }

  function close() {
    visible.value = false
  }

  function resetOutputSize(width: number, height: number) {
    outWidth.value = width
    outHeight.value = height
  }

  function icoOptions(): IcoEncodeOptions {
    return {
      colorDepth: icoColorDepth.value,
      sizes: icoSizes.value,
    }
  }

  return {
    visible,
    intent,
    format,
    quality,
    compressMethod,
    targetValue,
    targetUnit,
    outWidth,
    outHeight,
    lockRatio,
    icoColorDepth,
    icoSizes,
    open,
    close,
    resetOutputSize,
    icoOptions,
  }
})
