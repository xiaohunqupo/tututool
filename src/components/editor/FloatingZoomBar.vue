<script setup lang="ts">
import { ZoomInIcon, ZoomOutIcon, Fullscreen1Icon } from 'tdesign-icons-vue-next'
import ZoomSelect from '@/components/workspace/ZoomSelect.vue'
import { useI18n } from '@/composables/useI18n'

const emit = defineEmits<{
  'zoom-in': []
  'zoom-out': []
  fit: []
  'zoom-to': [zoom: number]
}>()

const { t } = useI18n()
</script>

<template>
  <div class="bar">
    <t-tooltip :content="t('zoom.out')">
      <t-button size="small" variant="text" shape="square" @click="emit('zoom-out')">
        <template #icon><zoom-out-icon /></template>
      </t-button>
    </t-tooltip>
    <ZoomSelect @change="(z) => emit('zoom-to', z)" @fit="emit('fit')" />
    <t-tooltip :content="t('zoom.in')">
      <t-button size="small" variant="text" shape="square" @click="emit('zoom-in')">
        <template #icon><zoom-in-icon /></template>
      </t-button>
    </t-tooltip>
    <span class="sep" />
    <t-tooltip :content="t('zoom.fit')">
      <t-button size="small" variant="text" shape="square" @click="emit('fit')">
        <template #icon><fullscreen1-icon /></template>
      </t-button>
    </t-tooltip>
  </div>
</template>

<style scoped>
.bar {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--tt-chrome-bg) 88%, transparent);
  border: 1px solid var(--tt-border);
  backdrop-filter: blur(10px);
  z-index: 5;
  font-size: 12px;
  box-shadow: 0 8px 24px color-mix(in srgb, #000 16%, transparent);
}
.sep {
  width: 1px;
  height: 16px;
  margin: 0 2px;
  background: var(--tt-border);
}
</style>
