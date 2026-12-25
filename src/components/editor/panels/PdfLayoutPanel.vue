<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { FolderOpenIcon } from 'tdesign-icons-vue-next'
import ColorField from '@/components/editor/ColorField.vue'
import MarkRailSlider from '@/components/editor/MarkRailSlider.vue'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import PdfLayoutIcon from '@/components/convert/PdfLayoutIcon.vue'
import PdfWatermarkStyleIcon from '@/components/convert/PdfWatermarkStyleIcon.vue'
import StitchModeHint from '@/components/convert/StitchModeHint.vue'
import { useI18n } from '@/composables/useI18n'
import { insertComposeFreeSheetKey, removeComposeFreeSheetKey } from '@/composables/canvasContext'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import { useWorkspaceStore } from '@/stores/workspace'
import {
  marginMmToPt,
  marginPtToMm,
  PDF_LAYOUTS,
  PDF_PAPER_OPTIONS,
  PDF_WATERMARK_STYLES,
  type PdfLayoutId,
  type PdfMarginPreset,
  type PdfWatermarkStyle,
} from '@/utils/pdfLayouts'
import { colorWithOpacity, splitColorOpacity } from '@/utils/colorFormat'
import type { MessageKey } from '@/i18n/messages'
import {
  canQueryLocalFonts,
  listLocalFontFamilies,
  PDF_BUNDLED_FONT,
  PDF_EXPORT_FONT_PRESETS,
} from '@/utils/pdfExportFont'

const pdf = usePdfConvertStore()
const workspace = useWorkspaceStore()
const { t } = useI18n()
const insertComposeFreeSheet = inject(insertComposeFreeSheetKey, (where: 'before' | 'after') =>
  pdf.insertFreeSheet(where),
)
const removeComposeFreeSheet = inject(removeComposeFreeSheetKey, () => pdf.removeFreeSheet())
const localFontFamilies = ref<string[]>([])
const fontFileName = computed(() => pdf.exportFontFileName)
const fontFileInput = ref<HTMLInputElement | null>(null)
const localFontsReadable = canQueryLocalFonts()

const exportFontOptions = computed(() => {
  const seen = new Set<string>()
  const options: { label: string; value: string }[] = []
  for (const preset of PDF_EXPORT_FONT_PRESETS) {
    if (preset.value !== PDF_BUNDLED_FONT && !localFontsReadable) continue
    seen.add(preset.value)
    options.push({
      label: preset.value === PDF_BUNDLED_FONT ? t('convert.pdf.exportFont.bundled') : preset.label,
      value: preset.value,
    })
  }
  for (const family of localFontFamilies.value) {
    if (seen.has(family)) continue
    seen.add(family)
    options.push({ label: family, value: family })
  }
  return options
})

async function refreshLocalFontFamilies() {
  try {
    localFontFamilies.value = await listLocalFontFamilies()
  } catch {
    localFontFamilies.value = []
  }
}

async function onPickFontFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  pdf.setExportFontFile(file, file.name)
}

function clearPickedFontFile() {
  pdf.clearExportFontFile()
}

const paperOptions = PDF_PAPER_OPTIONS
/** PPT slides are fixed 16:9 landscape — no paper / orientation controls. */
const showPaperOptions = computed(() => workspace.mode !== 'ppt')

const marginOptions = computed(() => [
  { label: t('convert.pdf.margin.none'), value: 'none' },
  { label: t('convert.pdf.margin.narrow'), value: 'narrow' },
  { label: t('convert.pdf.margin.normal'), value: 'normal' },
  { label: t('convert.pdf.margin.wide'), value: 'wide' },
  { label: t('convert.pdf.margin.custom'), value: 'custom' },
])

const WATERMARK_TEXT_MAX = 200

const watermarkEnabled = computed(() => pdf.watermarkStyle !== 'none')
const watermarkTextCount = computed(() => pdf.watermarkText.length)

/** Margin input in mm; writing switches to custom when value leaves presets. */
const marginMm = computed({
  get: () => marginPtToMm(pdf.effectiveMarginPt()),
  set: (value: number) => {
    if (!Number.isFinite(value)) return
    pdf.setMarginPt(marginMmToPt(value))
  },
})

/** Single swatch: RGB from store color + alpha from opacity %. */
const watermarkColorAlpha = computed({
  get: () => colorWithOpacity(pdf.watermarkColor, pdf.watermarkOpacity),
  set: (value: string) => {
    const next = splitColorOpacity(value)
    pdf.watermarkColor = next.color
    pdf.watermarkOpacity = Math.max(5, Math.min(100, next.opacity))
  },
})

const styleTitleKey: Record<PdfWatermarkStyle, MessageKey> = {
  none: 'convert.pdf.watermark.none',
  text: 'convert.pdf.watermark.style.text',
  seal: 'convert.pdf.watermark.style.seal',
  badge: 'convert.pdf.watermark.style.badge',
  stamp: 'convert.pdf.watermark.style.stamp',
}

const layoutTitleKey: Record<PdfLayoutId, MessageKey> = {
  '1x1': 'convert.pdf.layout.1x1',
  '1x2': 'convert.pdf.layout.1x2',
  '2x1': 'convert.pdf.layout.2x1',
  '2x2': 'convert.pdf.layout.2x2',
  '1x3': 'convert.pdf.layout.1x3',
  '3x1': 'convert.pdf.layout.3x1',
  '2x3': 'convert.pdf.layout.2x3',
  '3x2': 'convert.pdf.layout.3x2',
}

function pickLayout(id: PdfLayoutId) {
  pdf.layoutId = id
}

function pickWatermarkStyle(style: PdfWatermarkStyle) {
  pdf.setWatermarkStyle(style)
}

function onMarginPreset(value: PdfMarginPreset) {
  pdf.setMarginPreset(value)
}

function onMarginMm(value: unknown) {
  if (value === null || value === undefined || value === '') {
    pdf.setMarginPt(0)
    return
  }
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return
  marginMm.value = n
}

function onStitchMode(value: string | number | boolean) {
  if (value !== 'template' && value !== 'free') return
  pdf.setStitchMode(value)
}

const canRemoveFreeSheet = computed(
  () => pdf.stitchMode === 'free' && pdf.outputPageCount > 0,
)
</script>

<template>
  <div class="tt-submenu pdf-layout">
    <section class="tt-submenu-section pdf-section">
      <div class="section-title">
        <span class="section-title-main">
          <SvgIcon name="pdfLayout" :size="18" />
          {{ t('tool.pdfLayout') }}
        </span>
      </div>

      <div class="pdf-group">
        <div class="pdf-group-label">{{ t('convert.pdf.advanced') }}</div>
        <t-radio-group
          :model-value="pdf.stitchMode"
          variant="primary-filled"
          class="mode-tabs"
          @change="onStitchMode"
        >
          <t-radio-button value="template">
            <t-tooltip>
              <template #content>
                <div class="tt-hint">
                  <div class="tt-hint-art"><StitchModeHint mode="template" /></div>
                  <p>{{ t('convert.pdf.stitch.templateHint') }}</p>
                </div>
              </template>
              <span>{{ t('convert.pdf.stitch.template') }}</span>
            </t-tooltip>
          </t-radio-button>
          <t-radio-button value="free">
            <t-tooltip>
              <template #content>
                <div class="tt-hint">
                  <div class="tt-hint-art"><StitchModeHint mode="free" /></div>
                  <p>{{ t('convert.pdf.stitch.freeHint') }}</p>
                </div>
              </template>
              <span>{{ t('convert.pdf.stitch.free') }}</span>
            </t-tooltip>
          </t-radio-button>
        </t-radio-group>

        <div v-if="pdf.stitchMode === 'template'" class="layouts">
          <button
            v-for="layout in PDF_LAYOUTS"
            :key="layout.id"
            type="button"
            class="layout-btn"
            :class="{ active: pdf.layoutId === layout.id }"
            :aria-label="t(layoutTitleKey[layout.id])"
            @click="pickLayout(layout.id)"
          >
            <PdfLayoutIcon :layout="layout.id" :active="pdf.layoutId === layout.id" />
          </button>
        </div>
        <div v-else class="free-stitch">
          <div class="free-page-actions">
            <t-button size="small" variant="outline" @click="insertComposeFreeSheet('before')">
              {{ t('convert.pdf.addOutputPageBefore') }}
            </t-button>
            <t-button size="small" variant="outline" @click="insertComposeFreeSheet('after')">
              {{ t('convert.pdf.addOutputPageAfter') }}
            </t-button>
            <t-button
              size="small"
              variant="outline"
              :disabled="!canRemoveFreeSheet"
              @click="removeComposeFreeSheet()"
            >
              {{ t('convert.pdf.removeOutputPage') }}
            </t-button>
          </div>
        </div>
      </div>

      <div class="pdf-group">
        <div class="pdf-group-label">{{ t('convert.pdf.output') }}</div>

        <label v-if="showPaperOptions" class="field field-inline">
          <t-tooltip :content="t('convert.pdf.paper.hint')">
            <span>{{ t('convert.pdf.paper') }}</span>
          </t-tooltip>
          <t-select v-model="pdf.paper" :options="paperOptions" />
        </label>

        <div v-if="showPaperOptions" class="field field-inline">
          <span>{{ t('convert.pdf.orientation') }}</span>
          <t-radio-group v-model="pdf.orientation" variant="primary-filled" class="seg">
            <t-radio-button value="portrait">{{ t('convert.pdf.portrait') }}</t-radio-button>
            <t-radio-button value="landscape">{{ t('convert.pdf.landscape') }}</t-radio-button>
          </t-radio-group>
        </div>

        <div class="field field-inline">
          <t-tooltip :content="t('convert.pdf.margin.hint')">
            <span>{{ t('convert.pdf.margin') }}</span>
          </t-tooltip>
          <div class="margin-controls">
            <t-select
              class="margin-preset"
              :model-value="pdf.margin"
              :options="marginOptions"
              @change="(v) => onMarginPreset(String(v) as PdfMarginPreset)"
            />
            <t-input-number
              class="margin-input"
              theme="normal"
              align="center"
              suffix="mm"
              :model-value="marginMm"
              :min="0"
              :max="100"
              :step="0.5"
              :decimal-places="1"
              @change="onMarginMm"
            />
          </div>
        </div>

        <div class="field field-inline">
          <span>{{ t('convert.pdf.exportMode') }}</span>
          <t-radio-group v-model="pdf.exportMode" variant="primary-filled" class="seg">
            <t-radio-button value="merge">{{ t('convert.pdf.export.merge') }}</t-radio-button>
            <t-radio-button value="perPage">{{ t('convert.pdf.export.perPage') }}</t-radio-button>
          </t-radio-group>
        </div>

        <div class="field field-inline">
          <span>{{ t('convert.pdf.exportKind') }}</span>
          <t-radio-group v-model="pdf.exportKind" variant="primary-filled" class="seg seg-kinds">
            <t-radio-button value="image">
              <t-tooltip :content="t('convert.pdf.export.image.hint')">
                <span>{{ t('convert.pdf.export.image') }}</span>
              </t-tooltip>
            </t-radio-button>
            <t-radio-button value="mixed">
              <t-tooltip :content="t('convert.pdf.export.mixed.hint')">
                <span>{{ t('convert.pdf.export.mixed') }}</span>
              </t-tooltip>
            </t-radio-button>
            <t-radio-button value="text">
              <t-tooltip :content="t('convert.pdf.export.text.hint')">
                <span>{{ t('convert.pdf.export.text') }}</span>
              </t-tooltip>
            </t-radio-button>
          </t-radio-group>
        </div>

        <div v-if="pdf.exportKind === 'mixed'" class="field field-inline">
          <t-tooltip :content="t('convert.pdf.keepOriginalText.hint')">
            <span>{{ t('convert.pdf.keepOriginalText') }}</span>
          </t-tooltip>
          <t-switch v-model="pdf.keepOriginalText" size="small" />
        </div>

        <div v-if="pdf.exportKind !== 'text'" class="field field-inline">
          <span>
            <TtTooltip :content="t('convert.pdf.keepOriginalImage.hint')">
              <span>{{ t('convert.pdf.keepOriginalImage') }}</span>
            </TtTooltip>
          </span>
          <t-switch v-model="pdf.keepOriginalImage" size="small" />
        </div>

        <div
          v-if="workspace.mode === 'pdf' && pdf.exportKind !== 'image'"
          class="field field-inline font-field"
        >
          <TtTooltip :content="t('convert.pdf.exportFont.hint')">
            <span>{{ t('convert.pdf.exportFont') }}</span>
          </TtTooltip>
          <t-select
            v-model="pdf.exportFontFamily"
            size="small"
            :options="exportFontOptions"
            @focus="refreshLocalFontFamilies"
            @change="clearPickedFontFile"
          />
          <TtTooltip :content="fontFileName || t('convert.pdf.exportFont.file')">
            <t-button
              size="small"
              variant="outline"
              shape="square"
              :aria-label="t('convert.pdf.exportFont.file')"
              @click="fontFileInput?.click()"
            >
              <template #icon><FolderOpenIcon /></template>
            </t-button>
          </TtTooltip>
          <input
            ref="fontFileInput"
            class="font-file-input"
            type="file"
            accept=".ttf,.otf,.ttc,font/ttf,font/otf"
            @change="onPickFontFile"
          />
        </div>
      </div>

      <div class="pdf-group">
        <div class="pdf-group-label">{{ t('convert.pdf.watermark') }}</div>

        <div class="wm-styles">
          <div v-for="style in PDF_WATERMARK_STYLES" :key="style" class="layout-cell">
            <t-tooltip placement="top">
              <template #content>
                <div class="tt-hint" :class="{ 'tt-hint--wm': style !== 'none' }">
                  <div v-if="style !== 'none'" class="tt-hint-art">
                    <PdfWatermarkStyleIcon :style-id="style" large />
                  </div>
                  <p>{{ t(styleTitleKey[style]) }}</p>
                </div>
              </template>
              <button
                type="button"
                class="layout-btn"
                :class="{ active: pdf.watermarkStyle === style }"
                :aria-label="t(styleTitleKey[style])"
                @click="pickWatermarkStyle(style)"
              >
                <PdfWatermarkStyleIcon :style-id="style" :active="pdf.watermarkStyle === style" />
              </button>
            </t-tooltip>
          </div>
        </div>

        <template v-if="watermarkEnabled">
          <label class="wm-row wm-row-text">
            <span class="wm-text-side">
              <span class="wm-text-title">{{ t('convert.pdf.watermark.text') }}</span>
              <span class="wm-text-count">{{ watermarkTextCount }}/{{ WATERMARK_TEXT_MAX }}</span>
            </span>
            <t-textarea
              v-model="pdf.watermarkText"
              class="wm-textarea"
              :autosize="{ minRows: 2, maxRows: 5 }"
              :maxlength="WATERMARK_TEXT_MAX"
            />
          </label>

          <div class="prop-list">
            <div class="prop-row">
              <span class="prop-label with-icon">
                <SvgIcon name="color" :size="15" />
                {{ t('convert.pdf.watermark.color') }}
              </span>
              <div class="prop-controls">
                <ColorField
                  v-model="watermarkColorAlpha"
                  :tooltip="t('convert.pdf.watermark.color')"
                />
              </div>
            </div>

            <MarkRailSlider
              v-model="pdf.watermarkAngle"
              :min="-90"
              :max="90"
              :mark-step="15"
              :snap-threshold="2"
              :aria-label="t('convert.pdf.watermark.angle')"
              :input-title="t('filter.resetSlider')"
            >
              <template #label>
                <SvgIcon name="rotate" :size="15" />
                {{ t('convert.pdf.watermark.angle') }}
              </template>
            </MarkRailSlider>

            <MarkRailSlider
              v-model="pdf.watermarkSize"
              :min="1"
              :max="100"
              :mark-step="10"
              :snap-threshold="2"
              :aria-label="t('convert.pdf.watermark.size')"
              :input-title="t('filter.resetSlider')"
            >
              <template #label>
                <SvgIcon name="resize" :size="15" />
                {{ t('convert.pdf.watermark.size') }}
              </template>
            </MarkRailSlider>

            <div class="prop-row">
              <t-tooltip :content="t('convert.pdf.watermark.pattern.hint')">
                <span class="prop-label with-icon">
                  <SvgIcon name="pdfLayout" :size="15" />
                  {{ t('convert.pdf.watermark.pattern') }}
                </span>
              </t-tooltip>
              <div class="prop-controls">
                <t-radio-group
                  v-model="pdf.watermarkPattern"
                  variant="primary-filled"
                  class="wm-seg"
                >
                  <t-radio-button value="tile">
                    <t-tooltip :content="t('convert.pdf.watermark.pattern.tile.hint')">
                      <span>{{ t('convert.pdf.watermark.pattern.tile') }}</span>
                    </t-tooltip>
                  </t-radio-button>
                  <t-radio-button value="single">
                    <t-tooltip :content="t('convert.pdf.watermark.pattern.single.hint')">
                      <span>{{ t('convert.pdf.watermark.pattern.single') }}</span>
                    </t-tooltip>
                  </t-radio-button>
                </t-radio-group>
              </div>
            </div>

            <MarkRailSlider
              v-if="pdf.watermarkPattern === 'tile'"
              v-model="pdf.watermarkSpacing"
              :min="0"
              :max="100"
              :mark-step="10"
              :snap-threshold="2"
              :aria-label="t('convert.pdf.watermark.spacing')"
              :input-title="t('filter.resetSlider')"
            >
              <template #label>
                <SvgIcon name="lineHeight" :size="15" />
                {{ t('convert.pdf.watermark.spacing') }}
              </template>
            </MarkRailSlider>

            <div class="prop-row">
              <t-tooltip :content="t('convert.pdf.watermarkMode.hint')">
                <span class="prop-label with-icon">
                  <SvgIcon name="mattingWatermark" :size="15" />
                  {{ t('convert.pdf.watermarkMode') }}
                </span>
              </t-tooltip>
              <div class="prop-controls">
                <t-radio-group v-model="pdf.watermarkMode" variant="primary-filled" class="wm-seg">
                  <t-radio-button value="baked">
                    <t-tooltip :content="t('convert.pdf.watermarkMode.baked.hint')">
                      <span>{{ t('convert.pdf.watermarkMode.baked') }}</span>
                    </t-tooltip>
                  </t-radio-button>
                  <t-radio-button value="object">
                    <t-tooltip :content="t('convert.pdf.watermarkMode.object.hint')">
                      <span>{{ t('convert.pdf.watermarkMode.object') }}</span>
                    </t-tooltip>
                  </t-radio-button>
                </t-radio-group>
              </div>
            </div>

            <div class="prop-row">
              <t-tooltip :content="t('convert.pdf.watermarkScope.hint')">
                <span class="prop-label with-icon">
                  <SvgIcon name="pdfLayout" :size="15" />
                  {{ t('convert.pdf.watermarkScope') }}
                </span>
              </t-tooltip>
              <div class="prop-controls">
                <t-radio-group v-model="pdf.watermarkScope" variant="primary-filled" class="wm-seg">
                  <t-radio-button value="image">
                    <t-tooltip :content="t('convert.pdf.watermarkScope.image.hint')">
                      <span>{{ t('convert.pdf.watermarkScope.image') }}</span>
                    </t-tooltip>
                  </t-radio-button>
                  <t-radio-button value="page">
                    <t-tooltip :content="t('convert.pdf.watermarkScope.page.hint')">
                      <span>{{ t('convert.pdf.watermarkScope.page') }}</span>
                    </t-tooltip>
                  </t-radio-button>
                </t-radio-group>
              </div>
            </div>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pdf-layout.tt-submenu {
  gap: 0;
}
.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
}
.section-title-main {
  display: inline-flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  min-width: 0;
}
.pdf-section {
  gap: var(--td-comp-margin-l);
}
.pdf-group {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  padding: 10px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.pdf-group-label {
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.mode-tabs,
.seg,
.wm-seg {
  width: 100%;
}
.mode-tabs :deep(.t-radio-button),
.seg :deep(.t-radio-button),
.wm-seg :deep(.t-radio-button) {
  flex: 1;
  justify-content: center;
}
.layouts,
.wm-styles {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--td-comp-margin-s);
}
.layouts {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.layout-cell {
  min-width: 0;
}
.layout-cell :deep(.t-popup__reference) {
  width: 100%;
  display: block;
}
.layout-btn {
  width: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.free-stitch {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-s);
}
.free-page-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s);
}
.free-page-actions > :deep(.t-button) {
  flex: 1 1 auto;
}
.field {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-xs);
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.font-field > :deep(.t-select__wrap),
.font-field > :deep(.t-select) {
  flex: 1 1 auto;
  min-width: 0;
}
.font-file-input {
  display: none;
}
.field-inline {
  flex-direction: row;
  align-items: center;
  gap: var(--td-comp-margin-s);
}
.field-inline > span {
  flex: 0 0 4.5em;
  white-space: nowrap;
}
.field-inline > .seg,
.field-inline > :deep(.t-select__wrap),
.field-inline > :deep(.t-select) {
  flex: 1 1 auto;
  min-width: 0;
  width: auto;
}
.margin-controls {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-xs);
  flex: 1 1 auto;
  min-width: 0;
}
.margin-controls > :deep(.t-select__wrap),
.margin-controls > .margin-preset {
  flex: 1 1 0;
  min-width: 0;
  width: auto;
  max-width: 100%;
}
.margin-input {
  flex: 0 0 96px;
  width: 96px;
  max-width: 96px;
}
.margin-input :deep(.t-input-number),
.margin-input :deep(.t-input__wrap),
.margin-input :deep(.t-input) {
  width: 100%;
  max-width: 100%;
}
.wm-row {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  align-items: center;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.wm-row-text {
  align-items: start;
}
.wm-text-side {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 8px;
  min-width: 0;
}
.wm-text-title {
  line-height: 1.2;
}
.wm-text-count {
  font: var(--td-font-body-small);
  color: var(--td-text-color-placeholder);
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.wm-textarea :deep(.t-textarea__info_wrapper) {
  display: none;
}
.prop-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.prop-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 32px;
}
.prop-label {
  flex: 0 0 4.5em;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.prop-label.with-icon {
  flex-basis: 7.5em;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.prop-controls {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1;
}
.prop-controls .wm-seg {
  width: 100%;
}
</style>
