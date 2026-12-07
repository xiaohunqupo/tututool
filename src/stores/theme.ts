import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { ThemePreference } from '@/types'

const STORAGE_KEY = 'tututool-theme'

export function resolveDark(preference: ThemePreference, matchMediaDark?: boolean) {
  if (preference === 'dark') return true
  if (preference === 'light') return false
  if (typeof matchMediaDark === 'boolean') return matchMediaDark
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * Apply light/dark to a DOM root via TDesign's `theme-mode` attribute.
 * SPA: documentElement. Embed island: the `.tt-page` element only (§D.4) —
 * never force the host document into dark mode.
 */
export function applyThemeMode(
  preference: ThemePreference,
  root: Element | null | undefined,
  matchMediaDark?: boolean,
) {
  const target =
    root ?? (typeof document !== 'undefined' ? document.documentElement : null)
  if (!target) return
  if (resolveDark(preference, matchMediaDark)) {
    target.setAttribute('theme-mode', 'dark')
  } else {
    target.removeAttribute('theme-mode')
  }
}

export const useThemeStore = defineStore('theme', () => {
  const preference = ref<ThemePreference>(
    (typeof localStorage !== 'undefined'
      ? (localStorage.getItem(STORAGE_KEY) as ThemePreference)
      : null) || 'system',
  )

  /** When set (embedded), theme-mode is applied here instead of <html>. */
  const domScope = ref<Element | null>(null)

  const isDark = computed(() => resolveDark(preference.value))

  function refreshDom() {
    applyThemeMode(preference.value, domScope.value)
  }

  function setDomScope(el: Element | null) {
    const prev = domScope.value
    if (prev && prev !== el && prev !== document.documentElement) {
      prev.removeAttribute('theme-mode')
    }
    domScope.value = el
    refreshDom()
  }

  function setPreference(next: ThemePreference) {
    preference.value = next
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, next)
    }
    refreshDom()
  }

  function toggleLightDark() {
    setPreference(isDark.value ? 'light' : 'dark')
  }

  refreshDom()

  if (typeof window !== 'undefined') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', () => {
      if (preference.value === 'system') refreshDom()
    })
  }

  watch(preference, () => refreshDom())

  return {
    preference,
    isDark,
    domScope,
    setPreference,
    toggleLightDark,
    setDomScope,
    refreshDom,
  }
})
