<script setup lang="ts">
import { computed } from 'vue'
import { CheckCircleFilledIcon, DownloadIcon } from 'tdesign-icons-vue-next'
import { useI18n } from '@/composables/useI18n'

export type PdfExportPhase = 'running' | 'done' | 'error' | 'cancelled'

const props = defineProps<{
  visible: boolean
  phase: PdfExportPhase
  /** 0–100 */
  progress: number
  status: string
  error?: string
  /** Label for the download button, e.g. "下载 (1.2 M)". */
  downloadLabel: string
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
  cancel: []
  download: []
  close: []
}>()

const { t } = useI18n()

const header = computed(() => {
  if (props.phase === 'done') return t('convert.pdf.exportDialog.doneTitle')
  if (props.phase === 'error') return t('convert.pdf.exportDialog.errorTitle')
  if (props.phase === 'cancelled') return t('convert.pdf.exportDialog.cancelledTitle')
  return t('convert.pdf.exportDialog.title')
})

const progressValue = computed(() => Math.max(0, Math.min(100, Math.round(props.progress))))

function onVisible(next: boolean) {
  if (!next && props.phase === 'running') {
    emit('cancel')
    // Keep the dialog open until the worker acknowledges cancel.
    emit('update:visible', true)
    return
  }
  if (!next) emit('close')
  emit('update:visible', next)
}
</script>

<template>
  <t-dialog
    :visible="visible"
    :header="header"
    width="420px"
    :close-on-overlay-click="phase !== 'running'"
    :close-btn="phase !== 'running'"
    :footer="false"
    destroy-on-close
    @update:visible="onVisible"
  >
    <div class="export-body">
      <div class="stage">
        <template v-if="phase === 'running'">
          <p class="status">{{ status }}</p>
          <t-progress :percentage="progressValue" :label="true" />
        </template>

        <template v-else-if="phase === 'done'">
          <div class="done-mark" aria-hidden="true">
            <check-circle-filled-icon size="56px" />
          </div>
          <p class="status ok">{{ t('convert.pdf.exportDialog.ready') }}</p>
        </template>

        <template v-else-if="phase === 'error'">
          <p class="status err">{{ error || t('convert.pdf.exportFailed') }}</p>
        </template>

        <template v-else>
          <p class="status">{{ t('convert.pdf.exportDialog.cancelled') }}</p>
        </template>
      </div>

      <div class="actions">
        <t-button v-if="phase === 'running'" variant="outline" @click="emit('cancel')">
          {{ t('convert.pdf.exportDialog.cancel') }}
        </t-button>
        <template v-else-if="phase === 'done'">
          <t-button theme="primary" @click="emit('download')">
            <template #icon><download-icon /></template>
            {{ downloadLabel }}
          </t-button>
          <t-button variant="outline" @click="emit('close')">
            {{ t('convert.pdf.exportDialog.close') }}
          </t-button>
        </template>
        <t-button v-else variant="outline" @click="emit('close')">
          {{ t('convert.pdf.exportDialog.close') }}
        </t-button>
      </div>
    </div>
  </t-dialog>
</template>

<style scoped>
.export-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.stage {
  min-height: 96px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: center;
  gap: 12px;
}
.done-mark {
  display: grid;
  place-items: center;
  color: var(--td-success-color, #2ba471);
  line-height: 0;
}
.status {
  margin: 0;
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
  line-height: 1.5;
  text-align: center;
}
.status.ok {
  color: var(--td-text-color-primary);
}
.status.err {
  color: var(--td-error-color, #e34d59);
  text-align: left;
}
.actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
