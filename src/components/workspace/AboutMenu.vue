<script setup lang="ts">
import { ref } from 'vue'
import { InfoCircleIcon, LogoGithubIcon } from 'tdesign-icons-vue-next'
import { useI18n } from '@/composables/useI18n'
import TtTooltip from '@/components/TtTooltip.vue'
import iconUrl from '@/assets/brand/icon-64.png'

const REPO_URL = 'https://github.com/xiaohunqupo/tututool'
const VERSION = '0.1.0'

const visible = ref(false)
const { t } = useI18n()

function openRepo() {
  window.open(REPO_URL, '_blank', 'noopener,noreferrer')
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
    <TtTooltip :content="t('about.title')">
      <t-button
        class="tt-chrome-btn"
        variant="text"
        shape="square"
        :aria-label="t('about.title')"
      >
        <template #icon><info-circle-icon /></template>
      </t-button>
    </TtTooltip>
    <template #content>
      <div class="panel" @click.stop>
        <div class="brand">
          <img class="mark" :src="iconUrl" alt="" draggable="false" width="36" height="36" />
          <div class="meta">
            <div class="name">{{ t('about.name') }}</div>
            <div class="version">v{{ VERSION }}</div>
          </div>
        </div>
        <p class="desc">{{ t('about.desc') }}</p>
        <t-button class="repo-btn" variant="outline" block @click="openRepo">
          <template #icon><logo-github-icon /></template>
          {{ t('about.repo') }}
        </t-button>
      </div>
    </template>
  </t-popup>
</template>

<style scoped>
.panel {
  width: 260px;
  padding: 14px;
  background: var(--tt-chrome-bg);
  border: 1px solid var(--tt-border);
  border-radius: var(--td-radius-extraLarge);
  box-shadow: 0 12px 32px color-mix(in srgb, #000 18%, transparent);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.mark {
  width: 36px;
  height: 36px;
  object-fit: contain;
  display: block;
  flex-shrink: 0;
}
.meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.name {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--tt-text);
}
.version {
  font-size: 12px;
  line-height: 1;
  color: var(--tt-text-secondary);
}
.desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--tt-text-secondary);
}
.repo-btn {
  margin-top: 2px;
}
</style>
