<script setup lang="ts">
import { computed, h } from 'vue'
import { SunnyIcon, MoonIcon, DesktopIcon } from 'tdesign-icons-vue-next'
import { useThemeStore } from '@/stores/theme'
import type { ThemePreference } from '@/types'

const theme = useThemeStore()

const options = [
  {
    content: '浅色',
    value: 'light' as ThemePreference,
    prefixIcon: () => h(SunnyIcon, { size: '16px' }),
  },
  {
    content: '深色',
    value: 'dark' as ThemePreference,
    prefixIcon: () => h(MoonIcon, { size: '16px' }),
  },
  {
    content: '跟随系统',
    value: 'system' as ThemePreference,
    prefixIcon: () => h(DesktopIcon, { size: '16px' }),
  },
]

const label = computed(() => {
  if (theme.preference === 'system') return '系统'
  return theme.isDark ? '深色' : '浅色'
})

function onClick(dropdownItem: any) {
  const value = dropdownItem?.value as ThemePreference | undefined
  if (value === 'light' || value === 'dark' || value === 'system') {
    theme.setPreference(value)
  }
}
</script>

<template>
  <t-dropdown :options="options" trigger="click" @click="onClick">
    <t-button variant="text" size="small">
      <template #icon>
        <moon-icon v-if="theme.isDark" />
        <sunny-icon v-else />
      </template>
      {{ label }}
    </t-button>
  </t-dropdown>
</template>
