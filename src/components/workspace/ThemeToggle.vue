<script setup lang="ts">
import { computed } from 'vue'
import { SunnyIcon, MoonIcon } from 'tdesign-icons-vue-next'
import { useThemeStore } from '@/stores/theme'
import type { ThemePreference } from '@/types'

const theme = useThemeStore()

const options: { content: string; value: ThemePreference }[] = [
  { content: '浅色', value: 'light' },
  { content: '深色', value: 'dark' },
  { content: '跟随系统', value: 'system' },
]

const label = computed(() => {
  if (theme.preference === 'system') return '系统'
  return theme.isDark ? '深色' : '浅色'
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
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
