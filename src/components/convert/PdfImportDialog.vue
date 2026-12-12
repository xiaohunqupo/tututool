<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@/composables/useI18n'

const props = withDefaults(
  defineProps<{
    visible: boolean
    progress: number
    /** Primary line, e.g. preparing / cancelling / "正在添加第 186 / 360 张". */
    status: string
    /** Optional secondary line — long filenames ellipsis here. */
    detail?: string
  }>(),
  { detail: '' },
)

const emit = defineEmits<{
  'update:visible': [value: boolean]
  cancel: []
}>()

const { t } = useI18n()
const progressValue = computed(() => Math.max(0, Math.min(100, Math.round(props.progress))))

function onVisible(next: boolean) {
  if (!next) {
    emit('cancel')
    emit('update:visible', true)
    return
  }
  emit('update:visible', next)
}
</script>

<template>
  <t-dialog
    :visible="visible"
    :header="t('convert.pdf.importDialog.title')"
    width="420px"
    :close-on-overlay-click="false"
    :close-btn="false"
    :footer="false"
    destroy-on-close
    @update:visible="onVisible"
  >
    <div class="import-body">
      <div class="copy">
        <p class="status">{{ status }}</p>
        <p v-if="detail" class="detail" :title="detail">{{ detail }}</p>
      </div>
      <t-progress :percentage="progressValue" :label="true" />
      <div class="actions">
        <t-button variant="outline" @click="emit('cancel')">
          {{ t('convert.pdf.importDialog.cancel') }}
        </t-button>
      </div>
    </div>
  </t-dialog>
</template>

<style scoped>
.import-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: center;
}
.status {
  margin: 0;
  font: var(--td-font-body-medium);
  color: var(--td-text-color-primary);
  line-height: 1.4;
}
.detail {
  margin: 0;
  min-width: 0;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.actions {
  display: flex;
  justify-content: flex-end;
}
</style>
