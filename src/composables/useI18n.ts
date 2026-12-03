import { computed } from 'vue'
import { catalogs, type MessageKey } from '@/i18n/messages'
import { useLocaleStore } from '@/stores/locale'

export function useI18n() {
  const localeStore = useLocaleStore()

  const locale = computed(() => localeStore.locale)

  function t(key: MessageKey): string {
    const table = catalogs[localeStore.locale] || catalogs.zh
    return table[key] ?? catalogs.zh[key] ?? key
  }

  return { t, locale, setLocale: localeStore.setLocale }
}
