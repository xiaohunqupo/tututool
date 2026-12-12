<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@/composables/useI18n'

const props = defineProps<{
  visible: boolean
  /** 0–100 */
  progress: number
  status: string
}>()

defineEmits<{
  'update:visible': [value: boolean]
}>()

const { t } = useI18n()

const progressValue = computed(() => Math.max(0, Math.min(100, Math.round(props.progress))))
</script>

<template>
  <t-dialog
    :visible="visible"
    :header="t('adjust.batch.title')"
    width="420px"
    :close-on-overlay-click="false"
    :close-btn="false"
    :footer="false"
    destroy-on-close
    @update:visible="() => undefined"
  >
    <div class="batch-body">
      <p class="status">{{ status }}</p>
      <t-progress :percentage="progressValue" :label="true" />
      <p class="hint">{{ t('adjust.batch.noCancel') }}</p>
    </div>
  </t-dialog>
</template>

<style scoped>
.batch-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 88px;
  justify-content: center;
}
.status {
  margin: 0;
  font: var(--td-font-body-medium);
  color: var(--td-text-color-primary);
  line-height: 1.5;
  text-align: center;
}
.hint {
  margin: 0;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
  text-align: center;
}
</style>
