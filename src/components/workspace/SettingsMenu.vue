<script setup lang="ts">
import { computed, ref } from 'vue'
import { SettingIcon } from 'tdesign-icons-vue-next'
import { useI18n } from '@/composables/useI18n'
import { useThemeStore } from '@/stores/theme'
import type { LocaleCode, ThemePreference } from '@/types'

const visible = ref(false)
const { t, locale, setLocale } = useI18n()
const theme = useThemeStore()

const themeValue = computed<'light' | 'dark'>(() => (theme.isDark ? 'dark' : 'light'))

function pickLocale(next: LocaleCode) {
  setLocale(next)
}

function pickTheme(next: Extract<ThemePreference, 'light' | 'dark'>) {
  theme.setPreference(next)
}
</script>

<template>
  <t-popup
    v-model:visible="visible"
    trigger="click"
    placement="bottom-right"
    :destroy-on-close="false"
    :overlay-inner-style="{ padding: '0', borderRadius: '12px' }"
  >
    <t-button
      class="tt-chrome-btn"
      variant="text"
      shape="square"
      :title="t('settings.title')"
      :aria-label="t('settings.title')"
    >
      <template #icon><setting-icon /></template>
    </t-button>
    <template #content>
      <div class="panel" @click.stop>
        <div class="section">
          <div class="label">{{ t('settings.language') }}</div>
          <div class="seg" role="group" :aria-label="t('settings.language')">
            <button
              type="button"
              class="seg-item"
              :class="{ active: locale === 'zh' }"
              @click="pickLocale('zh')"
            >
              {{ t('settings.lang.zh') }}
            </button>
            <button
              type="button"
              class="seg-item"
              :class="{ active: locale === 'en' }"
              @click="pickLocale('en')"
            >
              {{ t('settings.lang.en') }}
            </button>
          </div>
        </div>

        <div class="section">
          <div class="label">{{ t('settings.theme') }}</div>
          <div class="seg" role="group" :aria-label="t('settings.theme')">
            <button
              type="button"
              class="seg-item"
              :class="{ active: themeValue === 'light' }"
              @click="pickTheme('light')"
            >
              {{ t('settings.theme.light') }}
            </button>
            <button
              type="button"
              class="seg-item"
              :class="{ active: themeValue === 'dark' }"
              @click="pickTheme('dark')"
            >
              {{ t('settings.theme.dark') }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </t-popup>
</template>

<style scoped>
.panel {
  width: 220px;
  padding: 14px;
  background: var(--tt-chrome-bg);
  border: 1px solid var(--tt-border);
  border-radius: 12px;
  box-shadow: 0 12px 32px color-mix(in srgb, #000 18%, transparent);
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.label {
  font-size: 13px;
  line-height: 1;
  color: var(--tt-text-secondary);
}
.seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--tt-text) 8%, transparent);
}
.seg-item {
  appearance: none;
  border: 0;
  margin: 0;
  padding: 7px 10px;
  border-radius: 6px;
  background: transparent;
  color: var(--tt-text-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 1.2;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}
.seg-item:hover:not(.active) {
  color: var(--tt-text);
}
.seg-item.active {
  background: color-mix(in srgb, var(--tt-chrome-bg) 88%, #fff 12%);
  color: var(--tt-text);
  box-shadow: 0 1px 2px color-mix(in srgb, #000 18%, transparent);
  font-weight: 600;
}

[theme-mode='dark'] .seg {
  background: color-mix(in srgb, #000 35%, transparent);
}
[theme-mode='dark'] .seg-item.active {
  background: color-mix(in srgb, #fff 14%, transparent);
  box-shadow: none;
}
</style>
