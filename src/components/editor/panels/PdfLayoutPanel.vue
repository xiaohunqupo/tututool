<script setup lang="ts">
import { computed } from 'vue'
import { RefreshIcon } from 'tdesign-icons-vue-next'
import ColorField from '@/components/editor/ColorField.vue'
import PdfLayoutIcon from '@/components/convert/PdfLayoutIcon.vue'
import PdfWatermarkStyleIcon from '@/components/convert/PdfWatermarkStyleIcon.vue'
import { useI18n } from '@/composables/useI18n'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import {
  PDF_LAYOUTS,
  PDF_WATERMARK_STYLES,
  type PdfLayoutId,
  type PdfWatermarkStyle,
} from '@/utils/pdfLayouts'
import type { MessageKey } from '@/i18n/messages'

const pdf = usePdfConvertStore()
const { t } = useI18n()

const paperOptions = computed(() => [
  { label: 'A4', value: 'A4' },
  { label: 'A3', value: 'A3' },
  { label: 'A5', value: 'A5' },
  { label: 'Letter', value: 'Letter' },
])

const marginOptions = computed(() => [
  { label: t('convert.pdf.margin.none'), value: 'none' },
  { label: t('convert.pdf.margin.narrow'), value: 'narrow' },
  { label: t('convert.pdf.margin.normal'), value: 'normal' },
  { label: t('convert.pdf.margin.wide'), value: 'wide' },
])

const watermarkEnabled = computed(() => pdf.watermarkStyle !== 'none')

const styleTitleKey: Record<PdfWatermarkStyle, MessageKey> = {
  none: 'convert.pdf.watermark.none',
  text: 'convert.pdf.watermark.style.text',
  seal: 'convert.pdf.watermark.style.seal',
  badge: 'convert.pdf.watermark.style.badge',
  stamp: 'convert.pdf.watermark.style.stamp',
}

function pickLayout(id: PdfLayoutId) {
  pdf.layoutId = id
}

function pickWatermarkStyle(style: PdfWatermarkStyle) {
  pdf.setWatermarkStyle(style)
}
</script>

<template>
  <div class="pdf-layout">
    <div class="head">
      <span class="title">{{ t('convert.pdf.panelTitle') }}</span>
      <t-button variant="text" size="small" @click="pdf.resetSettings()">
        <template #icon><refresh-icon /></template>
        {{ t('convert.pdf.reset') }}
      </t-button>
    </div>

    <div class="body">
      <section class="section">
        <div class="section-title">{{ t('convert.pdf.advanced') }}</div>
        <t-radio-group v-model="pdf.stitchMode" variant="default-filled" class="mode-tabs">
          <t-radio-button value="template">{{ t('convert.pdf.stitch.template') }}</t-radio-button>
          <t-radio-button value="free">{{ t('convert.pdf.stitch.free') }}</t-radio-button>
        </t-radio-group>

        <div v-if="pdf.stitchMode === 'template'" class="layouts">
          <button
            v-for="layout in PDF_LAYOUTS"
            :key="layout.id"
            type="button"
            class="layout-btn"
            :class="{ active: pdf.layoutId === layout.id }"
            :title="layout.id"
            @click="pickLayout(layout.id)"
          >
            <PdfLayoutIcon :layout="layout.id" :active="pdf.layoutId === layout.id" />
          </button>
        </div>
        <p v-else class="hint">{{ t('convert.pdf.stitch.freeHint') }}</p>
      </section>

      <section class="section">
        <div class="section-title">{{ t('convert.pdf.output') }}</div>

        <label class="field">
          <span>{{ t('convert.pdf.paper') }}</span>
          <t-select v-model="pdf.paper" :options="paperOptions" />
        </label>

        <div class="field">
          <span>{{ t('convert.pdf.orientation') }}</span>
          <t-radio-group v-model="pdf.orientation" variant="default-filled">
            <t-radio-button value="portrait">{{ t('convert.pdf.portrait') }}</t-radio-button>
            <t-radio-button value="landscape">{{ t('convert.pdf.landscape') }}</t-radio-button>
          </t-radio-group>
        </div>

        <label class="field">
          <span>{{ t('convert.pdf.margin') }}</span>
          <t-select v-model="pdf.margin" :options="marginOptions" />
        </label>
      </section>

      <section class="section">
        <div class="field">
          <span>{{ t('convert.pdf.exportMode') }}</span>
          <t-radio-group v-model="pdf.exportMode" class="stack-radio">
            <t-radio value="merge">{{ t('convert.pdf.export.merge') }}</t-radio>
            <t-radio value="perPage">{{ t('convert.pdf.export.perPage') }}</t-radio>
          </t-radio-group>
        </div>

        <div class="field">
          <span>{{ t('convert.pdf.exportKind') }}</span>
          <t-radio-group v-model="pdf.exportKind" class="stack-radio">
            <t-radio value="searchable">{{ t('convert.pdf.export.searchable') }}</t-radio>
            <t-radio value="image">{{ t('convert.pdf.export.image') }}</t-radio>
          </t-radio-group>
        </div>
      </section>

      <section class="section">
        <div class="section-title">{{ t('convert.pdf.watermark') }}</div>

        <div class="wm-styles">
          <button
            v-for="style in PDF_WATERMARK_STYLES"
            :key="style"
            type="button"
            class="layout-btn"
            :title="t(styleTitleKey[style])"
            @click="pickWatermarkStyle(style)"
          >
            <PdfWatermarkStyleIcon :style-id="style" :active="pdf.watermarkStyle === style" />
          </button>
        </div>

        <template v-if="watermarkEnabled">
          <label class="wm-row wm-row-text">
            <span>{{ t('convert.pdf.watermark.text') }}</span>
            <t-textarea
              v-model="pdf.watermarkText"
              :autosize="{ minRows: 2, maxRows: 5 }"
              :maxlength="200"
            />
          </label>

          <div class="wm-row">
            <span>{{ t('convert.pdf.watermark.color') }}</span>
            <ColorField v-model="pdf.watermarkColor" :enable-alpha="false" />
          </div>

          <div class="wm-row wm-row-slider">
            <span>{{ t('convert.pdf.watermark.opacity') }}</span>
            <t-slider v-model="pdf.watermarkOpacity" :min="5" :max="100" :step="1" />
            <span class="wm-unit">{{ pdf.watermarkOpacity }}%</span>
          </div>

          <div class="wm-row wm-row-slider">
            <span>{{ t('convert.pdf.watermark.angle') }}</span>
            <t-slider v-model="pdf.watermarkAngle" :min="-90" :max="90" :step="1" />
            <span class="wm-unit">{{ pdf.watermarkAngle }}°</span>
          </div>

          <div class="wm-row">
            <span>{{ t('convert.pdf.watermark.size') }}</span>
            <t-radio-group v-model="pdf.watermarkSize" variant="default-filled" class="wm-seg">
              <t-radio-button value="s">{{ t('convert.pdf.watermark.size.s') }}</t-radio-button>
              <t-radio-button value="m">{{ t('convert.pdf.watermark.size.m') }}</t-radio-button>
              <t-radio-button value="l">{{ t('convert.pdf.watermark.size.l') }}</t-radio-button>
            </t-radio-group>
          </div>

          <div class="wm-row">
            <span>{{ t('convert.pdf.watermark.pattern') }}</span>
            <t-radio-group v-model="pdf.watermarkPattern" variant="default-filled" class="wm-seg">
              <t-radio-button value="tile">{{ t('convert.pdf.watermark.pattern.tile') }}</t-radio-button>
              <t-radio-button value="single">{{ t('convert.pdf.watermark.pattern.single') }}</t-radio-button>
            </t-radio-group>
          </div>

          <div class="wm-row">
            <span>{{ t('convert.pdf.watermarkMode') }}</span>
            <t-radio-group v-model="pdf.watermarkMode" variant="default-filled" class="wm-seg">
              <t-radio-button value="baked">{{ t('convert.pdf.watermarkMode.baked') }}</t-radio-button>
              <t-radio-button value="object">{{ t('convert.pdf.watermarkMode.object') }}</t-radio-button>
            </t-radio-group>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.pdf-layout {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  margin: calc(var(--td-comp-paddingTB-l) * -1) calc(var(--td-comp-paddingLR-l) * -1);
}
.head {
  height: 48px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px;
  border-bottom: 1px solid var(--tt-border);
}
.title {
  font-size: 15px;
  font-weight: 600;
}
.body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--tt-text);
}
.mode-tabs {
  width: 100%;
}
.mode-tabs :deep(.t-radio-button) {
  flex: 1;
  justify-content: center;
}
.layouts,
.wm-styles {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}
.layouts {
  grid-template-columns: repeat(4, 1fr);
}
.layout-btn {
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.hint {
  margin: 0;
  font-size: 12px;
  color: var(--tt-text-secondary);
  line-height: 1.5;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  color: var(--tt-text-secondary);
}
.stack-radio {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.wm-row {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--tt-text-secondary);
}
.wm-row-text {
  align-items: start;
}
.wm-row-text > span {
  padding-top: 8px;
}
.wm-row-slider {
  grid-template-columns: 64px minmax(0, 1fr) 40px;
}
.wm-unit {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--tt-text);
}
.wm-seg {
  width: 100%;
}
.wm-seg :deep(.t-radio-button) {
  flex: 1;
  justify-content: center;
}
</style>
