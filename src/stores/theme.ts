import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { ThemePreference } from '@/types'

const STORAGE_KEY = 'tututool-theme'

function resolveDark(preference: ThemePreference) {
  if (preference === 'dark') return true
  if (preference === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function applyDom(preference: ThemePreference) {
  if (typeof document === 'undefined') return
  if (resolveDark(preference)) {
    document.documentElement.setAttribute('theme-mode', 'dark')
  } else {
    document.documentElement.removeAttribute('theme-mode')
  }
}

export const useThemeStore = defineStore('theme', () => {
  const preference = ref<ThemePreference>(
    (localStorage.getItem(STORAGE_KEY) as ThemePreference) || 'system',
  )

  const isDark = computed(() => resolveDark(preference.value))

  function setPreference(next: ThemePreference) {
    preference.value = next
    localStorage.setItem(STORAGE_KEY, next)
    applyDom(next)
  }

  function toggleLightDark() {
    setPreference(isDark.value ? 'light' : 'dark')
  }

  applyDom(preference.value)

  if (typeof window !== 'undefined') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', () => {
      if (preference.value === 'system') applyDom('system')
    })
  }

  watch(preference, (v) => applyDom(v))

  return { preference, isDark, setPreference, toggleLightDark }
})
