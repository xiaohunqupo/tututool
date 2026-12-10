<script setup lang="ts">
import { computed } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import { useI18n } from '@/composables/useI18n'
import { isEyeDropperSupported, pickScreenColor } from '@/utils/eyeDropper'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'

const emit = defineEmits<{
  pick: [color: string]
}>()

const { t } = useI18n()
const supported = computed(() => isEyeDropperSupported())

async function onClick() {
  if (!supported.value) {
    MessagePlugin.warning(t('color.eyedropperUnsupported'))
    return
  }
  const color = await pickScreenColor()
  if (color) emit('pick', color)
}
</script>

<template>
  <TtTooltip :content="t('color.eyedropper')">
    <button
      type="button"
      class="tool-btn color-eyedropper"
      :disabled="!supported"
      :aria-label="t('color.eyedropper')"
      @click="onClick"
    >
      <SvgIcon name="eyedropper" :size="14" />
    </button>
  </TtTooltip>
</template>

<style scoped>
.color-eyedropper {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--td-radius-default);
  background: transparent;
  color: var(--tt-text-secondary);
  cursor: pointer;
  flex: 0 0 auto;
}
.color-eyedropper:hover:not(:disabled) {
  color: var(--tt-text);
  background: var(--td-bg-color-container-hover);
}
.color-eyedropper:disabled {
  color: var(--td-text-color-disabled);
  cursor: not-allowed;
}
</style>
