import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { ExportFormat } from '@/types'

export type ConvertIntent = 'convert' | 'compress'

export const useConvertStore = defineStore('convert', () => {
  const visible = ref(false)
  const intent = ref<ConvertIntent>('convert')
  const format = ref<ExportFormat>('image/jpeg')
  const quality = ref(0.8)

  function open(next: ConvertIntent = 'convert') {
    intent.value = next
    visible.value = true
    if (next === 'compress') {
      quality.value = 0.7
    }
  }

  function close() {
    visible.value = false
  }

  return { visible, intent, format, quality, open, close }
})
