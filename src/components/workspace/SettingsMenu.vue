<script setup lang="ts">
import { computed, ref } from 'vue'
import { SettingIcon } from 'tdesign-icons-vue-next'
import { useI18n } from '@/composables/useI18n'
import { useThemeStore } from '@/stores/theme'
import TtTooltip from '@/components/TtTooltip.vue'
import type { LocaleCode } from '@/types'

const visible = ref(false)
const { t, locale, setLocale } = useI18n()
const theme = useThemeStore()

const themeValue = computed<'light' | 'dark'>({
  get: () => (theme.isDark ? 'dark' : 'light'),
  set: (next) => theme.setPreference(next),
})

const localeValue = computed<LocaleCode>({
  get: () => locale.value,
  set: (next) => setLocale(next),
})
</script>

<template>
  <t-popup
    v-model:visible="visible"
    trigger="click"
    placement="bottom-right"
    :destroy-on-close="false"
    :overlay-inner-style="{ padding: '0', borderRadius: '12px' }"
  >
    <TtTooltip :content="t('settings.title')">
      <t-button
        class="tt-chrome-btn"
        variant="text"
        shape="square"
        :aria-label="t('settings.title')"
      >
        <template #icon><setting-icon /></template>
      </t-button>
    </TtTooltip>
    <template #content>
      <div class="panel" @click.stop>
        <div class="section">
          <div class="label">{{ t('settings.language') }}</div>
          <t-radio-group v-model="localeValue" variant="default-filled">
            <t-radio-button value="zh">{{ t('settings.lang.zh') }}</t-radio-button>
            <t-radio-button value="en">{{ t('settings.lang.en') }}</t-radio-button>
          </t-radio-group>
        </div>

        <div class="section">
          <div class="label">{{ t('settings.theme') }}</div>
          <t-radio-group v-model="themeValue" variant="default-filled">
            <t-radio-button value="light">{{ t('settings.theme.light') }}</t-radio-button>
            <t-radio-button value="dark">{{ t('settings.theme.dark') }}</t-radio-button>
          </t-radio-group>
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
  border-radius: var(--td-radius-extraLarge);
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
</style>
