import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { LocaleCode } from '@/types'

const STORAGE_KEY = 'tututool-locale'

function normalize(raw: string | null): LocaleCode {
  return raw === 'en' ? 'en' : 'zh'
}

function applyDom(locale: LocaleCode) {
  if (typeof document === 'undefined') return
  document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN'
}

export const useLocaleStore = defineStore('locale', () => {
  const locale = ref<LocaleCode>(normalize(localStorage.getItem(STORAGE_KEY)))

  function setLocale(next: LocaleCode) {
    locale.value = next
    localStorage.setItem(STORAGE_KEY, next)
    applyDom(next)
  }

  applyDom(locale.value)
  watch(locale, (v) => applyDom(v))

  return { locale, setLocale }
})
