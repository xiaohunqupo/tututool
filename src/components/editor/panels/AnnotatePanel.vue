<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import { useEditorStore } from '@/stores/editor'
import { useI18n } from '@/composables/useI18n'
import { fabricApiKey } from '@/composables/canvasContext'
import { decodeToDisplayBlob, OPEN_ACCEPT } from '@/composables/useImageIO'
import type { AnnotateLayout, StickerShape } from '@/types'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import type { MessageKey } from '@/i18n/messages'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import MarkRailSlider from '@/components/editor/MarkRailSlider.vue'
import { normalizeColor } from '@/utils/colorFormat'
import { brushDetailControls } from '@/utils/brushLayouts'

const STICKER_OPACITY_MIN = 0
const STICKER_OPACITY_MAX = 100
const STICKER_RADIUS_MIN = 0
const STICKER_RADIUS_MAX = 80

/** Shared width rail: marks every 5; snap ±1 (tone/filter use ±2 on step 10). */
const WIDTH_MARK_STEP = 5
const WIDTH_SNAP = 1
const STROKE_WIDTH_MIN = 0
const STROKE_WIDTH_MAX = 40
/** Free brush width — never 0 (would paint nothing). */
const BRUSH_WIDTH_MIN = 1
const BRUSH_WIDTH_MAX = STROKE_WIDTH_MAX
/**
 * Annotate corner-radius UI ceiling (Fabric rx/ry). Not geometric —
 * crop round-rect uses half the short edge; here shapes vary, so a fixed cap.
 */
const CORNER_RADIUS_MIN = 0
const CORNER_RADIUS_MAX = 80
const CORNER_RADIUS_MARK_STEP = WIDTH_MARK_STEP
const CORNER_RADIUS_SNAP = WIDTH_SNAP

const editor = useEditorStore()
const api = inject(fabricApiKey)
const { t } = useI18n()

type LayoutItem = {
  key: AnnotateLayout
  icon: ToolSvgName
  labelKey: MessageKey
}

const selectLayouts: LayoutItem[] = [
  { key: 'select', icon: 'select', labelKey: 'annotate.layout.select' },
]

const cutLayouts: LayoutItem[] = [
  { key: 'selectRect', icon: 'selectRect', labelKey: 'annotate.layout.selectRect' },
  { key: 'selectFree', icon: 'selectFree', labelKey: 'annotate.layout.selectFree' },
  { key: 'selectWand', icon: 'selectWand', labelKey: 'annotate.layout.selectWand' },
]

const brushLayouts: LayoutItem[] = [
  { key: 'free', icon: 'freeDraw', labelKey: 'annotate.layout.free' },
  { key: 'brushPen', icon: 'brushPen', labelKey: 'annotate.layout.brushPen' },
  { key: 'brushInk', icon: 'brushInk', labelKey: 'annotate.layout.brushInk' },
  { key: 'brushPencil', icon: 'brushPencil', labelKey: 'annotate.layout.brushPencil' },
  { key: 'brushMarker', icon: 'brushMarker', labelKey: 'annotate.layout.brushMarker' },
  { key: 'brushOil', icon: 'brushOil', labelKey: 'annotate.layout.brushOil' },
  { key: 'brushWater', icon: 'brushWater', labelKey: 'annotate.layout.brushWater' },
  { key: 'brushAir', icon: 'brushAir', labelKey: 'annotate.layout.brushAir' },
  { key: 'fill', icon: 'fillBucket', labelKey: 'annotate.layout.fill' },
]

const shapeLayouts: LayoutItem[] = [
  { key: 'text', icon: 'text', labelKey: 'annotate.layout.text' },
  { key: 'rect', icon: 'rect', labelKey: 'annotate.layout.rect' },
  { key: 'circle', icon: 'circle', labelKey: 'annotate.layout.circle' },
  { key: 'triangle', icon: 'triangle', labelKey: 'annotate.layout.triangle' },
  { key: 'line', icon: 'line', labelKey: 'annotate.layout.line' },
  { key: 'arrow', icon: 'arrow', labelKey: 'annotate.layout.arrow' },
  { key: 'star', icon: 'star', labelKey: 'annotate.layout.star' },
  { key: 'heart', icon: 'heart', labelKey: 'annotate.layout.heart' },
  { key: 'location', icon: 'location', labelKey: 'annotate.layout.location' },
  { key: 'polygon', icon: 'icon', labelKey: 'annotate.layout.polygon' },
]

const stickerInput = ref<HTMLInputElement | null>(null)

const stickerShapeOptions: {
  value: StickerShape
  icon: ToolSvgName
  labelKey: MessageKey
}[] = [
  { value: 'rect', icon: 'rect', labelKey: 'annotate.stickerShape.rect' },
  { value: 'roundRect', icon: 'roundRect', labelKey: 'annotate.stickerShape.roundRect' },
  { value: 'circle', icon: 'circle', labelKey: 'annotate.stickerShape.circle' },
]

const fontOptions = [
  { label: '微软雅黑', value: 'Microsoft YaHei' },
  { label: '黑体', value: 'SimHei' },
  { label: '宋体', value: 'SimSun' },
  { label: '楷体', value: 'KaiTi' },
  { label: 'Arial', value: 'Arial' },
  { label: 'sans-serif', value: 'sans-serif' },
]

const sizeOptions = [12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, 96, 128].map((n) => ({
  label: `${n}px`,
  value: n,
}))

const lineHeightOptions = [
  { label: '1.0', value: 1 },
  { label: '1.2', value: 1.2 },
  { label: '1.5', value: 1.5 },
  { label: '1.8', value: 1.8 },
  { label: '2.0', value: 2 },
  { label: '2.5', value: 2.5 },
]

const alignOptions = [
  { value: 'left' as const, icon: 'alignLeft' as const, labelKey: 'annotate.alignLeft' as MessageKey },
  { value: 'center' as const, icon: 'alignCenter' as const, labelKey: 'annotate.alignCenter' as MessageKey },
  { value: 'right' as const, icon: 'alignRight' as const, labelKey: 'annotate.alignRight' as MessageKey },
]

const strokeStyleOptions = [
  { value: 'solid' as const, labelKey: 'annotate.strokeSolid' as MessageKey },
  { value: 'dashed' as const, labelKey: 'annotate.strokeDashed' as MessageKey },
  { value: 'dotted' as const, labelKey: 'annotate.strokeDotted' as MessageKey },
]

function strokeStyleLabelKey(style: 'solid' | 'dashed' | 'dotted'): MessageKey {
  return (
    strokeStyleOptions.find((item) => item.value === style)?.labelKey ?? 'annotate.strokeSolid'
  )
}

const layout = computed(() => editor.annotateLayout)
/** Detail toolbar: selected annotation wins; select+empty → none; else armed tool. */
const detailLayout = computed<AnnotateLayout | null>(() => {
  if (editor.selectedDetailLayout) return editor.selectedDetailLayout
  // Pointer / drag-cut tools: no “next stroke” defaults until something is selected.
  // Magic-wand cut keeps tolerance as its own next-action detail when idle.
  if (
    layout.value === 'select' ||
    layout.value === 'selectRect' ||
    layout.value === 'selectFree'
  ) {
    return null
  }
  return layout.value
})
const isWandDetail = computed(() => detailLayout.value === 'selectWand')
const isText = computed(() => detailLayout.value === 'text')
const isRect = computed(() => detailLayout.value === 'rect')
const isShapeToolbar = computed(
  () =>
    detailLayout.value === 'rect' ||
    detailLayout.value === 'circle' ||
    detailLayout.value === 'triangle' ||
    detailLayout.value === 'star' ||
    detailLayout.value === 'heart' ||
    detailLayout.value === 'location' ||
    detailLayout.value === 'polygon',
)
const isLine = computed(() => detailLayout.value === 'line')
const isArrow = computed(() => detailLayout.value === 'arrow')
const isStrokeToolbar = computed(() => isLine.value || isArrow.value)
const brushDetails = computed(() => brushDetailControls(detailLayout.value))
const isBrushDetail = computed(
  () => brushDetails.value.showDetail && brushDetails.value.width,
)
const isFillDetail = computed(
  () => brushDetails.value.showDetail && brushDetails.value.tolerance,
)
const showBrushWidth = computed(() => brushDetails.value.width)
const showBrushHardness = computed(() => brushDetails.value.hardness)
const showBrushOpacity = computed(() => brushDetails.value.opacity)
const showBrushDensity = computed(() => brushDetails.value.density)
const isSticker = computed(() => detailLayout.value === 'sticker')
const stickerEditing = computed(() => editor.stickerEditing)
const detailTitle = computed(() => t('annotate.props.detail'))

function shapeDashArray(style: 'solid' | 'dashed' | 'dotted', width: number) {
  if (style === 'dashed') return [Math.max(8, width * 3), Math.max(4, width * 2)]
  if (style === 'dotted') return [Math.max(1, width), Math.max(4, width * 2)]
  return null
}

function pickLayout(next: AnnotateLayout) {
  api?.clearAnnotateSelection()
  editor.setAnnotateLayout(next)
}

function pickStickerFile() {
  stickerInput.value?.click()
}

function pickSticker(id: string) {
  api?.clearAnnotateSelection()
  editor.setActiveSticker(id)
}

function clearStickerPalette() {
  if (editor.stickerPalette.length === 0) return
  editor.clearStickerPalette()
}

async function onStickerFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const decoded = await decodeToDisplayBlob(file)
    const url = URL.createObjectURL(decoded.blob)
    const id = `sticker-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    // Enter follow-mouse stamp mode; click places, Esc/right-click cancels.
    api?.clearAnnotateSelection()
    editor.addStickerToPalette({ id, name: file.name || id, url })
  } catch {
    MessagePlugin.error(t('annotate.stickerLoadFailed'))
  } finally {
    input.value = ''
  }
}

function applyStickerDetail() {
  api?.styleActiveSticker()
}

function setStickerOpacity(value: number) {
  editor.stickerOpacity = Math.max(
    STICKER_OPACITY_MIN,
    Math.min(STICKER_OPACITY_MAX, Math.round(value)),
  )
  applyStickerDetail()
}

function setStickerFill(value: string) {
  editor.stickerFill = value ? normalizeColor(value) : ''
  applyStickerDetail()
}

function setStickerShape(value: StickerShape) {
  editor.stickerShape = value
  applyStickerDetail()
}

function setStickerCornerRadius(value: number) {
  editor.stickerCornerRadius = Math.max(
    STICKER_RADIUS_MIN,
    Math.min(STICKER_RADIUS_MAX, Math.round(value)),
  )
  applyStickerDetail()
}

function removeStickerBackground() {
  if (!api?.removeActiveStickerBackground()) {
    MessagePlugin.info(t('annotate.stickerNeedSelect'))
  }
}

function openStickerEdit() {
  editor.beginStickerEdit()
}

function closeStickerEdit() {
  editor.endStickerEdit()
}

function applyText(patch: Record<string, unknown>) {
  api?.styleActiveText(patch)
}

function applyShape(patch: Record<string, unknown>) {
  api?.styleActiveShape(patch)
}

function setShapeStrokeStyle(value: 'solid' | 'dashed' | 'dotted') {
  editor.shapeStrokeStyle = value
  applyShape({
    strokeDashArray: shapeDashArray(value, editor.shapeStrokeWidth),
  })
}

function setShapeStrokeWidth(value: number) {
  const next = Math.max(STROKE_WIDTH_MIN, Math.min(STROKE_WIDTH_MAX, Math.round(value)))
  editor.shapeStrokeWidth = next
  applyShape({
    strokeWidth: next,
    strokeDashArray: shapeDashArray(editor.shapeStrokeStyle, next),
  })
}

function setShapeFill(value: string) {
  const next = value ? normalizeColor(value) : ''
  editor.shapeFill = next
  applyShape({ fill: next })
}

function setShapeStroke(value: string) {
  const next = value ? normalizeColor(value) : ''
  editor.shapeStroke = next
  applyShape({ stroke: next })
}

function setShapeCornerRadius(value: number) {
  const next = Math.max(
    CORNER_RADIUS_MIN,
    Math.min(CORNER_RADIUS_MAX, Math.round(Number(value) || 0)),
  )
  editor.shapeCornerRadius = next
  applyShape({ rx: next, ry: next })
}

function setBrushStrokeStyle(value: 'solid' | 'dashed' | 'dotted') {
  editor.brushStrokeStyle = value
  applyShape({
    strokeDashArray: shapeDashArray(value, editor.brushWidth),
  })
}

function setBrushWidth(value: number) {
  const min = isBrushDetail.value ? BRUSH_WIDTH_MIN : STROKE_WIDTH_MIN
  const next = Math.max(min, Math.min(BRUSH_WIDTH_MAX, Math.round(value)))
  editor.brushWidth = next
  applyShape({
    strokeWidth: next,
    strokeDashArray: shapeDashArray(editor.brushStrokeStyle, next),
  })
}

function setBrushParam(
  key: 'brushOpacity' | 'brushHardness' | 'brushDensity' | 'fillTolerance',
  value: number,
) {
  editor[key] = Math.max(0, Math.min(100, Math.round(value)))
}

function setBrushColor(value: string) {
  // Brush / fill always need a paint color; line/arrow may clear stroke.
  const next =
    isBrushDetail.value || isFillDetail.value
      ? normalizeColor(value || editor.brushColor || '#e34d59')
      : value
        ? normalizeColor(value)
        : ''
  editor.brushColor = next
  if (!isFillDetail.value) applyShape({ stroke: next })
}

function setFontFamily(value: string) {
  editor.textFontFamily = value
  applyText({ fontFamily: value })
}

function setFontSize(value: number) {
  editor.textSize = value
  applyText({ fontSize: value })
}

function toggleBold() {
  editor.textBold = !editor.textBold
  applyText({ fontWeight: editor.textBold ? 'bold' : 'normal' })
}

function toggleItalic() {
  editor.textItalic = !editor.textItalic
  applyText({ fontStyle: editor.textItalic ? 'italic' : 'normal' })
}

function toggleUnderline() {
  editor.textUnderline = !editor.textUnderline
  applyText({ underline: editor.textUnderline })
}

function setAlign(value: 'left' | 'center' | 'right') {
  editor.textAlign = value
  applyText({ textAlign: value })
}

function setLineHeight(value: number) {
  editor.textLineHeight = value
  applyText({ lineHeight: value })
}

function setTextColor(value: string) {
  const next = normalizeColor(value)
  editor.textColor = next
  applyText({ fill: next })
}

function setTextBackground(value: string) {
  const next = value ? normalizeColor(value) : ''
  editor.textBackground = next
  applyText({ textBackgroundColor: next || undefined })
}

function setTextStroke(value: string) {
  const next = normalizeColor(value)
  editor.textStroke = next
  if (editor.textStrokeWidth <= 0) editor.textStrokeWidth = 1
  applyText({ stroke: next, strokeWidth: editor.textStrokeWidth })
}

function setTextStrokeWidth(value: number) {
  const next = Math.max(STROKE_WIDTH_MIN, Math.min(STROKE_WIDTH_MAX, Math.round(value)))
  editor.textStrokeWidth = next
  if (next <= 0) {
    applyText({ strokeWidth: 0, stroke: undefined })
    return
  }
  applyText({ stroke: editor.textStroke, strokeWidth: next })
}
</script>

<template>
  <div class="tt-submenu annotate">
    <!-- Nested sticker edit layer -->
    <section v-if="stickerEditing" class="tt-submenu-section annotate-section">
      <div class="section-title sticker-edit-title">
        <SvgIcon name="sticker" :size="18" />
        {{ t('annotate.stickerEditTitle') }}
        <t-button size="small" variant="outline" class="sticker-edit-done" @click="closeStickerEdit">
          {{ t('annotate.stickerEditDone') }}
        </t-button>
      </div>
      <p class="sticker-edit-hint">{{ t('annotate.stickerEditHint') }}</p>
      <div class="annotate-detail annotate-detail--fill">
      <div class="annotate-group">
        <div class="annotate-group-label">{{ detailTitle }}</div>
        <div class="prop-list" role="group" :aria-label="detailTitle">
          <MarkRailSlider
            :model-value="editor.stickerOpacity"
            :min="STICKER_OPACITY_MIN"
            :max="STICKER_OPACITY_MAX"
            :mark-step="WIDTH_MARK_STEP"
            :snap-threshold="WIDTH_SNAP"
            :aria-label="t('annotate.stickerOpacity')"
            @change="setStickerOpacity"
          >
            <template #label>
              <SvgIcon name="opacity" :size="15" />
              {{ t('annotate.stickerOpacity') }}
            </template>
          </MarkRailSlider>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="fill" :size="15" />
              {{ t('annotate.stickerFill') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.stickerFill')">
                  <button type="button" class="color-trigger">
                    <i
                      class="color-swatch"
                      :class="{ 'is-empty': !editor.stickerFill }"
                      :style="{ '--swatch-color': editor.stickerFill || 'transparent' }"
                    />
                    <span class="color-value">{{ editor.stickerFill }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.stickerFill || '#e34d59'"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setStickerFill(v)"
                  />
                </template>
              </t-popup>
              <TtTooltip :content="t('annotate.clearStickerFill')">
                <button
                  type="button"
                  class="tool-btn color-clear"
                  :disabled="!editor.stickerFill"
                  @click="setStickerFill('')"
                >
                  <SvgIcon name="cancel" :size="16" />
                </button>
              </TtTooltip>
            </div>
          </div>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="shape" :size="15" />
              {{ t('annotate.stickerShape') }}
            </span>
            <div class="prop-controls sticker-shape-group" role="group">
              <TtTooltip
                v-for="item in stickerShapeOptions"
                :key="item.value"
                :content="t(item.labelKey)"
              >
                <button
                  type="button"
                  class="tool-btn"
                  :class="{ active: editor.stickerShape === item.value }"
                  @click="setStickerShape(item.value)"
                >
                  <SvgIcon :name="item.icon" :size="18" />
                </button>
              </TtTooltip>
            </div>
          </div>

          <MarkRailSlider
            v-if="editor.stickerShape === 'roundRect'"
            :model-value="editor.stickerCornerRadius"
            :min="STICKER_RADIUS_MIN"
            :max="STICKER_RADIUS_MAX"
            :mark-step="WIDTH_MARK_STEP"
            :snap-threshold="WIDTH_SNAP"
            :aria-label="t('annotate.cornerRadius')"
            @change="setStickerCornerRadius"
          >
            <template #label>
              <SvgIcon name="cornerRadius" :size="15" />
              {{ t('annotate.cornerRadius') }}
            </template>
          </MarkRailSlider>

          <div class="sticker-actions">
            <t-button size="small" variant="outline" @click="removeStickerBackground">
              <template #icon><SvgIcon name="removeBg" :size="16" /></template>
              {{ t('annotate.stickerRemoveBg') }}
            </t-button>
          </div>
        </div>
      </div>
      </div>
    </section>

    <section v-else class="tt-submenu-section annotate-section">
      <div class="section-title">
        <SvgIcon name="annotate" :size="18" />
        {{ t('tool.annotate') }}
      </div>

      <!-- Tool rail: one scroll region so a long sticker strip never pushes 细节 away. -->
      <div class="annotate-tools">
        <div class="annotate-group-row">
          <div class="annotate-group annotate-group--compact">
            <div class="annotate-group-label">{{ t('annotate.group.select') }}</div>
            <div class="layout-grid layout-grid--select">
              <div v-for="item in selectLayouts" :key="item.key" class="layout-cell">
                <TtTooltip stretch :content="t(item.labelKey)">
                  <button
                    type="button"
                    class="layout-btn layout-btn--compact"
                    :class="{ active: layout === item.key }"
                    @click="pickLayout(item.key)"
                  >
                    <SvgIcon :name="item.icon" :size="22" />
                    <span>{{ t(item.labelKey) }}</span>
                  </button>
                </TtTooltip>
              </div>
            </div>
          </div>

          <div class="annotate-group annotate-group--compact">
            <div class="annotate-group-label">{{ t('annotate.group.cut') }}</div>
            <div class="layout-grid layout-grid--cut">
              <div v-for="item in cutLayouts" :key="item.key" class="layout-cell">
                <TtTooltip stretch :content="t(item.labelKey)">
                  <button
                    type="button"
                    class="layout-btn layout-btn--compact"
                    :class="{ active: layout === item.key }"
                    @click="pickLayout(item.key)"
                  >
                    <SvgIcon :name="item.icon" :size="22" />
                    <span>{{ t(item.labelKey) }}</span>
                  </button>
                </TtTooltip>
              </div>
            </div>
          </div>
        </div>

        <div class="annotate-group">
          <div class="annotate-group-label">{{ t('annotate.group.brush') }}</div>
          <div class="layout-grid">
            <div v-for="item in brushLayouts" :key="item.key" class="layout-cell">
              <TtTooltip stretch :content="t(item.labelKey)">
                <button
                  type="button"
                  class="layout-btn"
                  :class="{ active: layout === item.key }"
                  @click="pickLayout(item.key)"
                >
                  <SvgIcon :name="item.icon" :size="22" />
                  <span>{{ t(item.labelKey) }}</span>
                </button>
              </TtTooltip>
            </div>
          </div>
        </div>

        <div class="annotate-group">
          <div class="annotate-group-label">{{ t('annotate.group.shape') }}</div>
          <div class="layout-grid">
            <div v-for="item in shapeLayouts" :key="item.key" class="layout-cell">
              <TtTooltip stretch :content="t(item.labelKey)">
                <button
                  type="button"
                  class="layout-btn"
                  :class="{ active: layout === item.key }"
                  @click="pickLayout(item.key)"
                >
                  <SvgIcon :name="item.icon" :size="22" />
                  <span>{{ t(item.labelKey) }}</span>
                </button>
              </TtTooltip>
            </div>
          </div>
        </div>

        <div class="annotate-group">
          <div class="annotate-group-label sticker-group-label">
            <span>{{ t('annotate.group.sticker') }}</span>
            <TtTooltip :content="t('annotate.clearStickersHint')">
              <t-button
                size="small"
                variant="text"
                class="sticker-clear-btn"
                :disabled="editor.stickerPalette.length === 0"
                @click="clearStickerPalette"
              >
                {{ t('annotate.clearStickers') }}
              </t-button>
            </TtTooltip>
          </div>
          <div class="layout-grid sticker-grid">
            <div class="layout-cell">
              <TtTooltip stretch :content="t('annotate.addSticker')">
                <button type="button" class="layout-btn" @click="pickStickerFile">
                  <SvgIcon name="sticker" :size="22" />
                  <span>{{ t('annotate.addSticker') }}</span>
                </button>
              </TtTooltip>
            </div>
            <div v-for="item in editor.stickerPalette" :key="item.id" class="layout-cell">
              <TtTooltip stretch :content="item.name">
                <button
                  type="button"
                  class="layout-btn sticker-thumb"
                  :class="{ active: editor.activeStickerId === item.id }"
                  :aria-label="item.name"
                  @click="pickSticker(item.id)"
                >
                  <img :src="item.url" alt="" />
                </button>
              </TtTooltip>
            </div>
          </div>
          <input
            ref="stickerInput"
            type="file"
            :accept="OPEN_ACCEPT"
            hidden
            @change="onStickerFile"
          />
        </div>
      </div>

      <!-- Detail stays pinned under the tool rail (own scroll if tall). -->
      <div
        v-if="isText || isShapeToolbar || isStrokeToolbar || brushDetails.showDetail || isSticker || isWandDetail"
        class="annotate-detail"
      >
      <div v-if="isText" class="annotate-group">
        <div class="annotate-group-label">{{ detailTitle }}</div>

        <div class="text-toolbar" role="toolbar" :aria-label="detailTitle">
          <div class="text-toolbar-row font-row">
            <t-select
              :model-value="editor.textFontFamily"
              class="font-select"
              size="small"
              :options="fontOptions"
              :popup-props="{ overlayClassName: 'annotate-text-select-popup' }"
              @change="(v: string) => setFontFamily(v)"
            />
            <t-select
              :model-value="editor.textSize"
              class="size-select"
              size="small"
              :options="sizeOptions"
              :popup-props="{ overlayClassName: 'annotate-text-select-popup' }"
              @change="(v: number) => setFontSize(v)"
            />
          </div>

          <div class="text-toolbar-row style-row">
            <div class="tool-group" role="group" :aria-label="t('annotate.style')">
              <TtTooltip :content="t('annotate.bold')">
                <button
                  type="button"
                  class="tool-btn"
                  :class="{ active: editor.textBold }"
                  @click="toggleBold"
                >
                  <SvgIcon name="bold" :size="18" />
                </button>
              </TtTooltip>
              <TtTooltip :content="t('annotate.italic')">
                <button
                  type="button"
                  class="tool-btn"
                  :class="{ active: editor.textItalic }"
                  @click="toggleItalic"
                >
                  <SvgIcon name="italic" :size="18" />
                </button>
              </TtTooltip>
              <TtTooltip :content="t('annotate.underline')">
                <button
                  type="button"
                  class="tool-btn"
                  :class="{ active: editor.textUnderline }"
                  @click="toggleUnderline"
                >
                  <SvgIcon name="underline" :size="18" />
                </button>
              </TtTooltip>
            </div>

            <div class="tool-group" role="group" :aria-label="t('annotate.align')">
              <TtTooltip
                v-for="item in alignOptions"
                :key="item.value"
                :content="t(item.labelKey)"
              >
                <button
                  type="button"
                  class="tool-btn"
                  :class="{ active: editor.textAlign === item.value }"
                  @click="setAlign(item.value)"
                >
                  <SvgIcon :name="item.icon" :size="18" />
                </button>
              </TtTooltip>
            </div>

            <t-popup trigger="click" placement="bottom" :overlay-inner-style="{ padding: '8px 10px' }">
              <TtTooltip :content="t('annotate.lineHeight')">
                <button type="button" class="tool-btn">
                  <SvgIcon name="lineHeight" :size="18" />
                </button>
              </TtTooltip>
              <template #content>
                <div class="popup-col">
                  <button
                    v-for="item in lineHeightOptions"
                    :key="item.value"
                    type="button"
                    class="popup-item"
                    :class="{ active: editor.textLineHeight === item.value }"
                    @click="setLineHeight(item.value)"
                  >
                    {{ item.label }}
                  </button>
                </div>
              </template>
            </t-popup>
          </div>
        </div>

        <div class="prop-list">
          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="textColor" :size="15" />
              {{ t('annotate.textColor') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.textColor')">
                  <button type="button" class="color-trigger">
                    <i class="color-swatch" :style="{ '--swatch-color': editor.textColor }" />
                    <span class="color-value">{{ editor.textColor }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.textColor"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setTextColor(v)"
                  />
                </template>
              </t-popup>
            </div>
          </div>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="textFill" :size="15" />
              {{ t('annotate.textFill') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.textFill')">
                  <button type="button" class="color-trigger">
                    <i
                      class="color-swatch"
                      :class="{ 'is-empty': !editor.textBackground }"
                      :style="{ '--swatch-color': editor.textBackground || 'transparent' }"
                    />
                    <span class="color-value">{{ editor.textBackground }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.textBackground || '#000000'"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setTextBackground(v)"
                  />
                </template>
              </t-popup>
              <TtTooltip :content="t('annotate.clearFill')">
                <button
                  type="button"
                  class="tool-btn color-clear"
                  :disabled="!editor.textBackground"
                  @click="setTextBackground('')"
                >
                  <SvgIcon name="cancel" :size="16" />
                </button>
              </TtTooltip>
            </div>
          </div>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="textStroke" :size="15" />
              {{ t('annotate.textStroke') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.textStroke')">
                  <button type="button" class="color-trigger">
                    <i
                      class="color-swatch"
                      :class="{ 'is-empty': editor.textStrokeWidth <= 0 }"
                      :style="{
                        '--swatch-color':
                          editor.textStrokeWidth > 0 ? editor.textStroke : 'transparent',
                      }"
                    />
                    <span class="color-value">
                      {{ editor.textStrokeWidth > 0 ? editor.textStroke : '' }}
                    </span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.textStroke"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setTextStroke(v)"
                  />
                </template>
              </t-popup>
              <TtTooltip :content="t('annotate.clearStroke')">
                <button
                  type="button"
                  class="tool-btn color-clear"
                  :disabled="editor.textStrokeWidth <= 0"
                  @click="setTextStrokeWidth(0)"
                >
                  <SvgIcon name="cancel" :size="16" />
                </button>
              </TtTooltip>
            </div>
          </div>

          <MarkRailSlider
            :model-value="editor.textStrokeWidth"
            :min="STROKE_WIDTH_MIN"
            :max="STROKE_WIDTH_MAX"
            :mark-step="WIDTH_MARK_STEP"
            :snap-threshold="WIDTH_SNAP"
            :aria-label="t('annotate.strokeWidth')"
            @change="setTextStrokeWidth"
          >
            <template #label>
              <SvgIcon name="strokeWidth" :size="15" />
              {{ t('annotate.strokeWidth') }}
            </template>
          </MarkRailSlider>
        </div>
      </div>

      <div v-else-if="isShapeToolbar" class="annotate-group">
        <div class="annotate-group-label">{{ detailTitle }}</div>

        <div class="prop-list" role="group" :aria-label="detailTitle">
          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="strokeStyle" :size="15" />
              {{ t('annotate.strokeStyle') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom" :overlay-inner-style="{ padding: '6px' }">
                <TtTooltip :content="t('annotate.strokeStyle')">
                  <button type="button" class="color-trigger stroke-trigger">
                    <span
                      class="stroke-preview"
                      :class="`is-${editor.shapeStrokeStyle}`"
                      :style="{ borderColor: editor.shapeStroke || 'currentColor' }"
                    />
                    <span class="color-value">{{ t(strokeStyleLabelKey(editor.shapeStrokeStyle)) }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <div class="popup-col">
                    <button
                      v-for="item in strokeStyleOptions"
                      :key="item.value"
                      type="button"
                      class="popup-item stroke-item"
                      :class="{ active: editor.shapeStrokeStyle === item.value }"
                      @click="setShapeStrokeStyle(item.value)"
                    >
                      <span class="stroke-preview" :class="`is-${item.value}`" />
                      {{ t(item.labelKey) }}
                    </button>
                  </div>
                </template>
              </t-popup>
            </div>
          </div>

          <MarkRailSlider
            :model-value="editor.shapeStrokeWidth"
            :min="STROKE_WIDTH_MIN"
            :max="STROKE_WIDTH_MAX"
            :mark-step="WIDTH_MARK_STEP"
            :snap-threshold="WIDTH_SNAP"
            :aria-label="t('annotate.strokeWidth')"
            @change="setShapeStrokeWidth"
          >
            <template #label>
              <SvgIcon name="strokeWidth" :size="15" />
              {{ t('annotate.strokeWidth') }}
            </template>
          </MarkRailSlider>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="fill" :size="15" />
              {{ t('annotate.fill') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.fill')">
                  <button type="button" class="color-trigger">
                    <i
                      class="color-swatch"
                      :class="{ 'is-empty': !editor.shapeFill }"
                      :style="{ '--swatch-color': editor.shapeFill || 'transparent' }"
                    />
                    <span class="color-value">{{ editor.shapeFill }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.shapeFill || '#000000'"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setShapeFill(v)"
                  />
                </template>
              </t-popup>
              <TtTooltip :content="t('annotate.clearShapeFill')">
                <button
                  type="button"
                  class="tool-btn color-clear"
                  :disabled="!editor.shapeFill"
                  @click="setShapeFill('')"
                >
                  <SvgIcon name="cancel" :size="16" />
                </button>
              </TtTooltip>
            </div>
          </div>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="stroke" :size="15" />
              {{ t('annotate.stroke') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.stroke')">
                  <button type="button" class="color-trigger">
                    <i
                      class="color-swatch"
                      :class="{ 'is-empty': !editor.shapeStroke }"
                      :style="{ '--swatch-color': editor.shapeStroke || 'transparent' }"
                    />
                    <span class="color-value">{{ editor.shapeStroke }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.shapeStroke || '#000000'"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setShapeStroke(v)"
                  />
                </template>
              </t-popup>
              <TtTooltip :content="t('annotate.clearStroke')">
                <button
                  type="button"
                  class="tool-btn color-clear"
                  :disabled="!editor.shapeStroke"
                  @click="setShapeStroke('')"
                >
                  <SvgIcon name="cancel" :size="16" />
                </button>
              </TtTooltip>
            </div>
          </div>

          <MarkRailSlider
            v-if="isRect"
            :model-value="editor.shapeCornerRadius"
            :min="CORNER_RADIUS_MIN"
            :max="CORNER_RADIUS_MAX"
            :mark-step="CORNER_RADIUS_MARK_STEP"
            :snap-threshold="CORNER_RADIUS_SNAP"
            :aria-label="t('annotate.cornerRadius')"
            @change="setShapeCornerRadius"
          >
            <template #label>
              <SvgIcon name="cornerRadius" :size="15" />
              {{ t('annotate.cornerRadius') }}
            </template>
          </MarkRailSlider>
        </div>
      </div>

      <div v-else-if="isStrokeToolbar" class="annotate-group">
        <div class="annotate-group-label">{{ detailTitle }}</div>

        <div class="prop-list" role="group" :aria-label="detailTitle">
          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="strokeStyle" :size="15" />
              {{ t('annotate.strokeStyle') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom" :overlay-inner-style="{ padding: '6px' }">
                <TtTooltip :content="t('annotate.strokeStyle')">
                  <button type="button" class="color-trigger stroke-trigger">
                    <span
                      class="stroke-preview"
                      :class="`is-${editor.brushStrokeStyle}`"
                      :style="{ borderColor: editor.brushColor || 'currentColor' }"
                    />
                    <span class="color-value">{{ t(strokeStyleLabelKey(editor.brushStrokeStyle)) }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <div class="popup-col">
                    <button
                      v-for="item in strokeStyleOptions"
                      :key="item.value"
                      type="button"
                      class="popup-item stroke-item"
                      :class="{ active: editor.brushStrokeStyle === item.value }"
                      @click="setBrushStrokeStyle(item.value)"
                    >
                      <span class="stroke-preview" :class="`is-${item.value}`" />
                      {{ t(item.labelKey) }}
                    </button>
                  </div>
                </template>
              </t-popup>
            </div>
          </div>

          <MarkRailSlider
            :model-value="editor.brushWidth"
            :min="STROKE_WIDTH_MIN"
            :max="STROKE_WIDTH_MAX"
            :mark-step="WIDTH_MARK_STEP"
            :snap-threshold="WIDTH_SNAP"
            :aria-label="t('annotate.brushWidth')"
            @change="setBrushWidth"
          >
            <template #label>
              <SvgIcon name="strokeWidth" :size="15" />
              {{ t('annotate.brushWidth') }}
            </template>
          </MarkRailSlider>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="color" :size="15" />
              {{ t('annotate.color') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.color')">
                  <button type="button" class="color-trigger">
                    <i
                      class="color-swatch"
                      :class="{ 'is-empty': !editor.brushColor }"
                      :style="{ '--swatch-color': editor.brushColor || 'transparent' }"
                    />
                    <span class="color-value">{{ editor.brushColor }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.brushColor || '#000000'"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setBrushColor(v)"
                  />
                </template>
              </t-popup>
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="isWandDetail" class="annotate-group">
        <div class="annotate-group-label">{{ detailTitle }}</div>
        <div class="prop-list" role="group" :aria-label="detailTitle">
          <MarkRailSlider
            :model-value="editor.fillTolerance"
            :min="0"
            :max="100"
            :mark-step="10"
            :snap-threshold="2"
            :aria-label="t('annotate.fillTolerance')"
            @change="(v: number) => setBrushParam('fillTolerance', v)"
          >
            <template #label>
              <SvgIcon name="fillTolerance" :size="15" />
              {{ t('annotate.fillTolerance') }}
            </template>
          </MarkRailSlider>
        </div>
      </div>

      <div v-else-if="brushDetails.showDetail" class="annotate-group">
        <div class="annotate-group-label">{{ detailTitle }}</div>
        <div class="prop-list" role="group" :aria-label="detailTitle">
          <MarkRailSlider
            v-if="showBrushWidth"
            :model-value="editor.brushWidth"
            :min="BRUSH_WIDTH_MIN"
            :max="BRUSH_WIDTH_MAX"
            :mark-step="WIDTH_MARK_STEP"
            :snap-threshold="WIDTH_SNAP"
            :aria-label="t('annotate.brushWidth')"
            @change="setBrushWidth"
          >
            <template #label>
              <SvgIcon name="strokeWidth" :size="15" />
              {{ t('annotate.brushWidth') }}
            </template>
          </MarkRailSlider>

          <MarkRailSlider
            v-if="showBrushHardness"
            :model-value="editor.brushHardness"
            :min="0"
            :max="100"
            :mark-step="10"
            :snap-threshold="2"
            :aria-label="t('annotate.brushHardness')"
            @change="(v: number) => setBrushParam('brushHardness', v)"
          >
            <template #label>
              <SvgIcon name="brushHardness" :size="15" />
              {{ t('annotate.brushHardness') }}
            </template>
          </MarkRailSlider>

          <MarkRailSlider
            v-if="showBrushOpacity"
            :model-value="editor.brushOpacity"
            :min="0"
            :max="100"
            :mark-step="10"
            :snap-threshold="2"
            :aria-label="t('annotate.brushOpacity')"
            @change="(v: number) => setBrushParam('brushOpacity', v)"
          >
            <template #label>
              <SvgIcon name="brushOpacity" :size="15" />
              {{ t('annotate.brushOpacity') }}
            </template>
          </MarkRailSlider>

          <MarkRailSlider
            v-if="showBrushDensity"
            :model-value="editor.brushDensity"
            :min="0"
            :max="100"
            :mark-step="10"
            :snap-threshold="2"
            :aria-label="t('annotate.brushDensity')"
            @change="(v: number) => setBrushParam('brushDensity', v)"
          >
            <template #label>
              <SvgIcon name="brushDensity" :size="15" />
              {{ t('annotate.brushDensity') }}
            </template>
          </MarkRailSlider>

          <MarkRailSlider
            v-if="isFillDetail"
            :model-value="editor.fillTolerance"
            :min="0"
            :max="100"
            :mark-step="10"
            :snap-threshold="2"
            :aria-label="t('annotate.fillTolerance')"
            @change="(v: number) => setBrushParam('fillTolerance', v)"
          >
            <template #label>
              <SvgIcon name="fillTolerance" :size="15" />
              {{ t('annotate.fillTolerance') }}
            </template>
          </MarkRailSlider>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="color" :size="15" />
              {{ t('annotate.color') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.color')">
                  <button type="button" class="color-trigger">
                    <i class="color-swatch" :style="{ '--swatch-color': editor.brushColor }" />
                    <span class="color-value">{{ editor.brushColor }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.brushColor"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setBrushColor(v)"
                  />
                </template>
              </t-popup>
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="isSticker" class="annotate-group">
        <div class="annotate-group-label">{{ detailTitle }}</div>
        <div class="prop-list" role="group" :aria-label="detailTitle">
          <MarkRailSlider
            :model-value="editor.stickerOpacity"
            :min="STICKER_OPACITY_MIN"
            :max="STICKER_OPACITY_MAX"
            :mark-step="WIDTH_MARK_STEP"
            :snap-threshold="WIDTH_SNAP"
            :aria-label="t('annotate.stickerOpacity')"
            @change="setStickerOpacity"
          >
            <template #label>
              <SvgIcon name="opacity" :size="15" />
              {{ t('annotate.stickerOpacity') }}
            </template>
          </MarkRailSlider>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="fill" :size="15" />
              {{ t('annotate.stickerFill') }}
            </span>
            <div class="prop-controls">
              <t-popup trigger="click" placement="bottom">
                <TtTooltip :content="t('annotate.stickerFill')">
                  <button type="button" class="color-trigger">
                    <i
                      class="color-swatch"
                      :class="{ 'is-empty': !editor.stickerFill }"
                      :style="{ '--swatch-color': editor.stickerFill || 'transparent' }"
                    />
                    <span class="color-value">{{ editor.stickerFill }}</span>
                  </button>
                </TtTooltip>
                <template #content>
                  <t-color-picker-panel
                    :model-value="editor.stickerFill || '#e34d59'"
                    format="HEX"
                    enable-alpha
                    :color-modes="['monochrome']"
                    :recent-colors="null"
                    @change="(v: string) => setStickerFill(v)"
                  />
                </template>
              </t-popup>
              <TtTooltip :content="t('annotate.clearStickerFill')">
                <button
                  type="button"
                  class="tool-btn color-clear"
                  :disabled="!editor.stickerFill"
                  @click="setStickerFill('')"
                >
                  <SvgIcon name="cancel" :size="16" />
                </button>
              </TtTooltip>
            </div>
          </div>

          <div class="prop-row">
            <span class="prop-label with-icon">
              <SvgIcon name="shape" :size="15" />
              {{ t('annotate.stickerShape') }}
            </span>
            <div class="prop-controls sticker-shape-group" role="group">
              <TtTooltip
                v-for="item in stickerShapeOptions"
                :key="item.value"
                :content="t(item.labelKey)"
              >
                <button
                  type="button"
                  class="tool-btn"
                  :class="{ active: editor.stickerShape === item.value }"
                  @click="setStickerShape(item.value)"
                >
                  <SvgIcon :name="item.icon" :size="18" />
                </button>
              </TtTooltip>
            </div>
          </div>

          <MarkRailSlider
            v-if="editor.stickerShape === 'roundRect'"
            :model-value="editor.stickerCornerRadius"
            :min="STICKER_RADIUS_MIN"
            :max="STICKER_RADIUS_MAX"
            :mark-step="WIDTH_MARK_STEP"
            :snap-threshold="WIDTH_SNAP"
            :aria-label="t('annotate.cornerRadius')"
            @change="setStickerCornerRadius"
          >
            <template #label>
              <SvgIcon name="cornerRadius" :size="15" />
              {{ t('annotate.cornerRadius') }}
            </template>
          </MarkRailSlider>

          <div class="sticker-actions">
            <t-button size="small" variant="outline" @click="removeStickerBackground">
              <template #icon><SvgIcon name="removeBg" :size="16" /></template>
              {{ t('annotate.stickerRemoveBg') }}
            </t-button>
            <t-button size="small" variant="outline" @click="openStickerEdit">
              <template #icon><SvgIcon name="stickerEdit" :size="16" /></template>
              {{ t('annotate.stickerEdit') }}
            </t-button>
          </div>
        </div>
      </div>
      </div>

    </section>
  </div>
</template>

<style scoped>
.annotate.tt-submenu {
  flex: 1 1 auto;
  min-height: 0;
  max-height: 100%;
  gap: 0;
  overflow: hidden;
}
.annotate-section {
  flex: 1 1 auto;
  min-height: 0;
  gap: var(--td-comp-margin-m);
  overflow: hidden;
}
.section-title {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
}
.annotate-tools {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--td-scrollbar-color) transparent;
}
.annotate-detail {
  flex: 0 0 auto;
  max-height: min(46vh, 420px);
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--td-scrollbar-color) transparent;
}
.annotate-detail--fill {
  flex: 1 1 auto;
  min-height: 0;
  max-height: none;
}
.sticker-edit-title {
  width: 100%;
}
.sticker-edit-done {
  margin-left: auto;
}
.sticker-edit-hint {
  flex: 0 0 auto;
  margin: 0;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.sticker-shape-group {
  display: inline-flex;
  gap: 4px;
}
.sticker-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}
.annotate-group-row {
  display: grid;
  /* One select cell + three cut cells share one visual row. */
  grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
  gap: 6px;
}
.annotate-group {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  padding: 10px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.annotate-group--compact {
  min-width: 0;
  gap: 6px;
  padding: 8px 6px;
}
.annotate-group-label {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.sticker-group-label {
  width: 100%;
  justify-content: space-between;
}
.sticker-clear-btn {
  flex: 0 0 auto;
  margin-left: auto;
  color: var(--td-text-color-secondary) !important;
}
.sticker-clear-btn:hover:not(:disabled) {
  color: var(--td-error-color) !important;
}
.layout-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--td-comp-margin-s);
}
.layout-grid--select {
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
}
.layout-grid--cut {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}
.layout-cell {
  min-width: 0;
}
.sticker-grid {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  /* Grow with palette; scroll only via .annotate-tools (no nested scrollbar). */
  align-content: start;
}
.layout-btn {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  min-height: var(--td-comp-size-xxl);
  padding: 8px 4px;
  border: 1px solid transparent;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-container);
  color: var(--tt-text-secondary);
  font: var(--td-font-body-small);
  line-height: 1.2;
  cursor: pointer;
  overflow: hidden;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;
}
.layout-btn:hover {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 40%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 10%, var(--tt-panel-bg));
}
.layout-btn.active {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 45%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 12%, var(--tt-panel-bg));
}
.layout-btn--compact {
  padding-left: 2px;
  padding-right: 2px;
}
.layout-btn--compact span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: clip;
  white-space: nowrap;
}
.sticker-thumb {
  aspect-ratio: 1;
  padding: 4px;
}
.sticker-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}
.text-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.text-toolbar-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.text-toolbar-row.font-row {
  gap: 6px;
}
.text-toolbar-row.style-row {
  justify-content: space-between;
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
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.prop-controls > :deep(.t-popup) {
  flex: 0 0 auto;
}
.color-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  width: 132px;
  flex: 0 0 132px;
  height: 32px;
  padding: 0 10px 0 6px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-default);
  background: var(--td-bg-color-container);
  color: var(--tt-text-secondary);
  cursor: pointer;
}
.color-clear {
  flex: 0 0 auto;
}
.color-trigger:hover {
  color: var(--tt-text);
  background: var(--td-bg-color-container-hover);
}
.color-swatch {
  --swatch-color: transparent;
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: 1px solid color-mix(in srgb, var(--td-component-border) 80%, transparent);
  flex: 0 0 auto;
  background-color: transparent;
  background-image:
    linear-gradient(var(--swatch-color), var(--swatch-color)),
    linear-gradient(45deg, #bbb 25%, transparent 25%),
    linear-gradient(-45deg, #bbb 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #bbb 75%),
    linear-gradient(-45deg, transparent 75%, #bbb 75%);
  background-size:
    auto,
    8px 8px,
    8px 8px,
    8px 8px,
    8px 8px;
  background-position:
    0 0,
    0 0,
    0 4px,
    4px -4px,
    -4px 0;
}
.color-swatch.is-empty {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--td-error-color) 55%, transparent);
}
.color-value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--td-font-body-small);
}
.tool-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 0 0 auto;
}
.font-select {
  flex: 1 1 auto;
  min-width: 0;
}
.size-select {
  flex: 0 0 84px;
  width: 84px;
}
.tool-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--td-radius-default);
  background: transparent;
  color: var(--tt-text-secondary);
  cursor: pointer;
}
.tool-btn:hover {
  color: var(--tt-text);
  background: var(--td-bg-color-container-hover);
}
.tool-btn:disabled {
  color: var(--td-text-color-disabled);
  background: transparent;
  cursor: not-allowed;
}
.tool-btn.active {
  color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 12%, transparent);
  border-color: color-mix(in srgb, var(--tt-brand) 35%, transparent);
}
.tool-btn.swatch {
  flex-direction: column;
  gap: 2px;
  height: 34px;
}
.swatch-bar {
  display: block;
  width: 14px;
  height: 3px;
  border-radius: 1px;
  border: 1px solid color-mix(in srgb, var(--td-component-border) 80%, transparent);
}
.popup-row {
  display: flex;
  gap: 4px;
}
.popup-col {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 72px;
}
.popup-item {
  border: 0;
  border-radius: var(--td-radius-default);
  padding: 6px 10px;
  background: transparent;
  color: var(--tt-text-secondary);
  text-align: left;
  cursor: pointer;
}
.popup-item:hover,
.popup-item.active {
  color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 12%, transparent);
}
.stroke-preview {
  display: block;
  width: 36px;
  height: 0;
  flex: 0 0 auto;
  /* currentColor: popup may teleport outside .tt-page where --tt-text is unset;
     an invalid var() drops the whole border-top, so solid vanished while
     dashed/dotted still painted via border-top-style + initial currentColor. */
  border-top: 2px solid currentColor;
}
/* Trigger: longer sample than dropdown (36px) so line vs name balance in 132px. */
.stroke-trigger {
  padding-left: 12px;
  gap: 10px;
}
.stroke-trigger > .stroke-preview {
  width: 56px;
}
.stroke-trigger > .color-value {
  flex: 1;
  min-width: 0;
  text-align: center;
}
.stroke-preview.is-dashed {
  border-top-style: dashed;
}
.stroke-preview.is-dotted {
  border-top-style: dotted;
}
.stroke-item {
  display: flex;
  align-items: center;
  gap: 10px;
}
</style>
