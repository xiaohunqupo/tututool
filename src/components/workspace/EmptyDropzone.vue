<script setup lang="ts">
import { FolderOpenIcon, ImageIcon } from 'tdesign-icons-vue-next'
import { useI18n } from '@/composables/useI18n'

const emit = defineEmits<{ open: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="empty" @click="emit('open')" @dragover.prevent @drop.prevent>
    <div class="card">
      <div class="icon-wrap">
        <image-icon size="36px" />
      </div>
      <p class="title">{{ t('empty.title') }}</p>
      <p class="desc">{{ t('empty.desc') }}</p>
      <t-button theme="primary">
        <template #icon><folder-open-icon /></template>
        {{ t('empty.pick') }}
      </t-button>
    </div>
  </div>
</template>

<style scoped>
.empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  cursor: pointer;
  z-index: 2;
  background:
    radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--tt-brand) 10%, transparent), transparent 52%),
    transparent;
}
.card {
  text-align: center;
  padding: 36px 44px;
  border: 1px dashed var(--tt-border);
  border-radius: var(--td-radius-extraLarge);
  background: color-mix(in srgb, var(--tt-chrome-bg) 92%, transparent);
  box-shadow: 0 12px 40px color-mix(in srgb, #000 10%, transparent);
  backdrop-filter: blur(8px);
}
.icon-wrap {
  width: 64px;
  height: 64px;
  margin: 0 auto 14px;
  border-radius: var(--td-radius-extraLarge);
  display: grid;
  place-items: center;
  color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 12%, transparent);
}
.title {
  margin: 0 0 8px;
  font-size: 18px;
  font-weight: 600;
}
.desc {
  margin: 0 0 18px;
  color: var(--tt-text-secondary);
}
</style>
