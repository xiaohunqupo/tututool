<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { usePdfConvertStore, type PdfEditScope } from '@/stores/pdfConvert'

const pdf = usePdfConvertStore()
const { t } = useI18n()

function onChange(value: string | number | boolean) {
  const next = String(value) as PdfEditScope
  pdf.setEditScope(next === 'all' ? 'all' : 'page')
}
</script>

<template>
  <t-radio-group
    class="pdf-scope-seg"
    size="small"
    variant="default-filled"
    :model-value="pdf.editScope"
    @change="onChange"
  >
    <t-radio-button value="page">
      <t-tooltip :content="t('convert.pdf.scope.page.hint')">
        <span>{{ t('convert.pdf.scope.page') }}</span>
      </t-tooltip>
    </t-radio-button>
    <t-radio-button value="all">
      <t-tooltip :content="t('convert.pdf.scope.all.hint')">
        <span>{{ t('convert.pdf.scope.all') }}</span>
      </t-tooltip>
    </t-radio-button>
  </t-radio-group>
</template>

<style scoped>
.pdf-scope-seg {
  flex: 0 0 auto;
  width: auto !important;
  margin-left: auto;
}
.pdf-scope-seg :deep(.t-radio-button) {
  flex: 0 0 auto;
  min-width: 0;
  padding-inline: 10px;
}
.pdf-scope-seg :deep(.t-radio-button__label) {
  font-size: 12px;
}
</style>
