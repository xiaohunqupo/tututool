<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { LinkIcon, LinkUnlinkIcon, StarIcon, StarFilledIcon } from 'tdesign-icons-vue-next'
import { fabricApiKey } from '@/composables/canvasContext'
import type { CropShape } from '@/composables/useFabricCanvas'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import type { MessageKey } from '@/i18n/messages'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import SvgIcon from '@/components/editor/SvgIcon.vue'

type CropTab = 'size' | 'ratio' | 'shape'
type SizeUnit = 'px' | 'cm' | 'in'

type SizePreset = {
  id: string
  labelKey: MessageKey
  width: number
  height: number
}

type FavoriteSize = {
  id: string
  width: number
  height: number
}

const FAVORITE_KEY = 'tututool.cropSizeFavorites'
/** Physical units use print DPI so cm/in match photo-size presets. */
const PRINT_DPI = 300

const api = inject(fabricApiKey)
const workspace = useWorkspaceStore()
const { t } = useI18n()

const cropTab = ref<CropTab>('size')
const selectedSizeId = ref('free')
const cropShape = ref<CropShape>('rect')
const cornerRadius = ref(32)
const angle = ref(0)
const width = ref(workspace.meta?.width || 0)
const height = ref(workspace.meta?.height || 0)
const lock = ref(true)
const ratio = ref((workspace.meta?.width || 1) / (workspace.meta?.height || 1))
const sizeUnit = ref<SizeUnit>('px')
const favorites = ref<FavoriteSize[]>(loadFavorites())
const sourceSize = ref({
  w: workspace.meta?.width || workspace.canvasWidth || 0,
  h: workspace.meta?.height || workspace.canvasHeight || 0,
})

function loadFavorites(): FavoriteSize[] {
  try {
    const raw = localStorage.getItem(FAVORITE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as FavoriteSize[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item) =>
        item &&
        typeof item.width === 'number' &&
        typeof item.height === 'number' &&
        item.width > 0 &&
        item.height > 0,
    )
  } catch {
    return []
  }
}

function saveFavorites() {
  localStorage.setItem(FAVORITE_KEY, JSON.stringify(favorites.value))
}

function pxToUnit(px: number, unit: SizeUnit) {
  if (unit === 'px') return Math.round(px)
  if (unit === 'in') return Math.round((px / PRINT_DPI) * 100) / 100
  return Math.round((px / PRINT_DPI) * 2.54 * 100) / 100
}

function unitToPx(value: number, unit: SizeUnit) {
  if (unit === 'px') return Math.max(1, Math.round(value))
  if (unit === 'in') return Math.max(1, Math.round(value * PRINT_DPI))
  return Math.max(1, Math.round((value / 2.54) * PRINT_DPI))
}

const unitOptions = computed(() => [
  { label: t('adjust.unit.px'), value: 'px' },
  { label: t('adjust.unit.cm'), value: 'cm' },
  { label: t('adjust.unit.in'), value: 'in' },
])

const displayWidth = computed(() => pxToUnit(width.value, sizeUnit.value))
const displayHeight = computed(() => pxToUnit(height.value, sizeUnit.value))
const sizeDecimals = computed(() => (sizeUnit.value === 'px' ? 0 : 2))

const isFavorite = computed(() =>
  favorites.value.some((item) => item.width === width.value && item.height === height.value),
)

const shapeOptions: { id: CropShape; icon: ToolSvgName; labelKey: MessageKey }[] = [
  { id: 'rect', icon: 'rect', labelKey: 'adjust.shapeRect' },
  { id: 'roundRect', icon: 'roundRect', labelKey: 'adjust.shapeRoundRect' },
  { id: 'ellipse', icon: 'ellipse', labelKey: 'adjust.shapeEllipse' },
]

const sizePresets: SizePreset[] = [
  { id: 'mp-cover', labelKey: 'adjust.preset.mpCover', width: 900, height: 383 },
  { id: 'mp-thumb', labelKey: 'adjust.preset.mpThumb', width: 200, height: 200 },
  { id: 'moments', labelKey: 'adjust.preset.moments', width: 1080, height: 1080 },
  { id: 'wallpaper', labelKey: 'adjust.preset.wallpaper', width: 1920, height: 1080 },
  { id: 'a4', labelKey: 'adjust.preset.a4', width: 2480, height: 3508 },
  { id: 'a5', labelKey: 'adjust.preset.a5', width: 1748, height: 2480 },
  { id: 'logo', labelKey: 'adjust.preset.logo', width: 500, height: 500 },
  { id: 'square', labelKey: 'adjust.preset.square', width: 800, height: 800 },
  { id: 'portrait', labelKey: 'adjust.preset.portrait', width: 800, height: 1200 },
  { id: 'pdd', labelKey: 'adjust.preset.pdd', width: 750, height: 1000 },
  { id: 'inch1', labelKey: 'adjust.preset.inch1', width: 295, height: 413 },
  { id: 'inch2', labelKey: 'adjust.preset.inch2', width: 413, height: 626 },
  { id: 'idcard', labelKey: 'adjust.preset.idcard', width: 358, height: 441 },
]

type RatioPreset = {
  id: string
  labelKey: MessageKey
  value: number
}

const ratioPresets: RatioPreset[] = [
  { id: '1-1', labelKey: 'adjust.ratio.square', value: 1 },
  { id: '4-3', labelKey: 'adjust.ratio.screenLand', value: 4 / 3 },
  { id: '3-4', labelKey: 'adjust.ratio.screenPort', value: 3 / 4 },
  { id: '3-2', labelKey: 'adjust.ratio.dslrLand', value: 3 / 2 },
  { id: '2-3', labelKey: 'adjust.ratio.dslrPort', value: 2 / 3 },
  { id: '16-9', labelKey: 'adjust.ratio.videoLand', value: 16 / 9 },
  { id: '9-16', labelKey: 'adjust.ratio.videoPort', value: 9 / 16 },
  { id: '5-3', labelKey: 'adjust.ratio.albumWide', value: 5 / 3 },
  { id: '18-9', labelKey: 'adjust.ratio.fullLand', value: 18 / 9 },
  { id: '9-18', labelKey: 'adjust.ratio.fullPort', value: 9 / 18 },
]

const originSizeText = computed(() => `${sourceSize.value.w}×${sourceSize.value.h}px`)

watch(
  () => workspace.meta,
  (meta) => {
    if (!meta) return
    width.value = meta.width
    height.value = meta.height
    ratio.value = meta.width / Math.max(meta.height, 1)
  },
)

watch(
  () => workspace.cropIsFree,
  (isFree) => {
    if (isFree && selectedSizeId.value !== 'free' && !selectedSizeId.value.startsWith('shape:')) {
      selectedSizeId.value = 'free'
    }
  },
)

onMounted(() => {
  sourceSize.value = {
    w: workspace.meta?.width || workspace.canvasWidth || 0,
    h: workspace.meta?.height || workspace.canvasHeight || 0,
  }
  api?.startCrop({
    shape: cropShape.value,
    cornerRadius: cornerRadius.value,
  })
})

onBeforeUnmount(() => {
  // Commit crop when leaving the tool; undo/redo covers reverts.
  void api?.applyCrop()
})

function onCropTabChange(tab: string | number | boolean) {
  if (tab === 'shape') {
    pickShape(cropShape.value || 'rect')
    return
  }
  cropShape.value = 'rect'
  pickFree()
}

function startCropMode(opts: {
  width?: number
  height?: number
  ratio?: number | null
  free?: boolean
  preserveImage?: boolean
}) {
  api?.startCrop({
    width: opts.width,
    height: opts.height,
    ratio: opts.ratio,
    free: opts.free,
    shape: cropShape.value,
    cornerRadius: cornerRadius.value,
    preserveImage: opts.preserveImage,
  })
  // Prefer explicit size (list preset / manual edit); otherwise follow crop meta.
  const w = opts.width ?? workspace.meta?.width
  const h = opts.height ?? workspace.meta?.height
  if (w && h) {
    width.value = w
    height.value = h
    ratio.value = w / Math.max(h, 1)
  }
}

function pickShape(shape: string | number | boolean | CropShape) {
  const next = (typeof shape === 'string' ? shape : cropShape.value) as CropShape
  cropShape.value = next
  selectedSizeId.value = `shape:${next}`
  startCropMode({
    width: width.value || undefined,
    height: height.value || undefined,
    preserveImage: true,
  })
}

function onCornerRadius(val: unknown) {
  const n = Number(val)
  if (!Number.isFinite(n) || n < 0) return
  cornerRadius.value = Math.round(n)
  api?.setCropCornerRadius(cornerRadius.value)
}

function pickFree() {
  selectedSizeId.value = 'free'
  startCropMode({
    width: sourceSize.value.w || undefined,
    height: sourceSize.value.h || undefined,
  })
}

function pickOriginal() {
  selectedSizeId.value = 'original'
  startCropMode({
    width: sourceSize.value.w || undefined,
    height: sourceSize.value.h || undefined,
  })
}

function pickSizePreset(preset: SizePreset) {
  selectedSizeId.value = preset.id
  width.value = preset.width
  height.value = preset.height
  ratio.value = preset.width / preset.height
  startCropMode({ width: preset.width, height: preset.height })
}

function pickOriginalRatio() {
  selectedSizeId.value = 'original-ratio'
  const w = sourceSize.value.w || workspace.canvasWidth
  const h = sourceSize.value.h || workspace.canvasHeight
  ratio.value = w / Math.max(h, 1)
  startCropMode({ ratio: ratio.value })
}

function pickRatio(preset: RatioPreset) {
  selectedSizeId.value = `ratio:${preset.id}`
  ratio.value = preset.value
  startCropMode({ ratio: preset.value })
}

function updateSize(axis: 'w' | 'h', val: unknown) {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) return
  if (axis === 'w') {
    width.value = Math.round(n)
    if (lock.value) height.value = Math.max(1, Math.round(n / ratio.value))
    else ratio.value = n / Math.max(height.value, 1)
  } else {
    height.value = Math.round(n)
    if (lock.value) width.value = Math.max(1, Math.round(n * ratio.value))
    else ratio.value = width.value / Math.max(n, 1)
  }
  // Manual size edit = free crop; highlight 自由裁剪 in the list.
  selectedSizeId.value = 'free'
  startCropMode({
    width: width.value,
    height: height.value,
    free: true,
    preserveImage: true,
  })
}

function onCropDisplayWidth(val: unknown) {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) return
  updateSize('w', unitToPx(n, sizeUnit.value))
}

function onCropDisplayHeight(val: unknown) {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) return
  updateSize('h', unitToPx(n, sizeUnit.value))
}

function toggleLock() {
  lock.value = !lock.value
  if (lock.value) ratio.value = width.value / Math.max(height.value, 1)
}

function toggleFavorite() {
  const idx = favorites.value.findIndex(
    (item) => item.width === width.value && item.height === height.value,
  )
  if (idx >= 0) {
    favorites.value.splice(idx, 1)
  } else if (width.value > 0 && height.value > 0) {
    favorites.value.unshift({
      id: `fav-${width.value}x${height.value}-${Date.now()}`,
      width: width.value,
      height: height.value,
    })
  }
  saveFavorites()
}

function pickFavorite(item: FavoriteSize) {
  selectedSizeId.value = item.id
  width.value = item.width
  height.value = item.height
  ratio.value = item.width / Math.max(item.height, 1)
  lock.value = true
  startCropMode({ width: item.width, height: item.height })
}

function setCropRotateMode(mode: string | number | boolean) {
  if (mode === 'match' || mode === 'free' || mode === 'internal' || mode === 'size') {
    workspace.setCropRotateMode(mode)
  }
}

/** Angle slider gesture — match/free straighten; never used by crop pan/handles. */
let angleSliding = false

function onAngleInput(val: unknown) {
  const n = Number(val)
  if (!Number.isFinite(n)) return
  angle.value = n
  if (!api?.isCropping()) return
  if (!angleSliding) {
    angleSliding = true
    api.beginCropStraighten()
  }
  api.setAngle(n, { history: false, straighten: true })
}

function onAngleChange(val: unknown) {
  const n = Number(val)
  if (!Number.isFinite(n)) return
  const clamped = Math.max(-180, Math.min(180, Math.round(n)))
  angle.value = clamped
  if (!api?.isCropping()) {
    angleSliding = false
    return
  }
  if (!angleSliding) api.beginCropStraighten()
  api.setAngle(clamped, { history: false, straighten: true })
  api.endCropStraighten({ history: true })
  angleSliding = false
}

watch(
  () => workspace.cropAngle,
  (deg) => {
    if (angleSliding) return
    const n = Number(deg)
    if (!Number.isFinite(n) || angle.value === n) return
    angle.value = n
  },
)

</script>

<template>
  <div class="tt-submenu adjust">
    <section class="tt-submenu-section">
      <div class="section-title">
        <SvgIcon name="crop" :size="16" />
        {{ t('adjust.crop') }}
      </div>

      <t-radio-group
        v-model="cropTab"
        class="seg"
        variant="primary-filled"
        @change="onCropTabChange"
      >
        <t-radio-button value="size">{{ t('adjust.tabSize') }}</t-radio-button>
        <t-radio-button value="ratio">{{ t('adjust.tabRatio') }}</t-radio-button>
        <t-radio-button value="shape">{{ t('adjust.tabShape') }}</t-radio-button>
      </t-radio-group>

      <t-list v-if="cropTab === 'size'" size="small" class="preset-list">
        <t-list-item :class="{ 'is-active': selectedSizeId === 'free' }" @click="pickFree">
          {{ t('adjust.freeCrop') }}
        </t-list-item>
        <t-list-item
          :class="{ 'is-active': selectedSizeId === 'original' }"
          @click="pickOriginal"
        >
          {{ t('adjust.originalSize') }}
          <template #action>{{ originSizeText }}</template>
        </t-list-item>
        <t-list-item
          v-for="item in favorites"
          :key="item.id"
          :class="{ 'is-active': selectedSizeId === item.id }"
          @click="pickFavorite(item)"
        >
          {{ item.width }}×{{ item.height }}px
          <template #action>{{ t('adjust.favorites') }}</template>
        </t-list-item>
        <t-list-item
          v-for="item in sizePresets"
          :key="item.id"
          :class="{ 'is-active': selectedSizeId === item.id }"
          @click="pickSizePreset(item)"
        >
          {{ t(item.labelKey) }}
          <template #action>{{ item.width }}×{{ item.height }}px</template>
        </t-list-item>
      </t-list>

      <t-list v-else-if="cropTab === 'ratio'" size="small" class="preset-list">
        <t-list-item :class="{ 'is-active': selectedSizeId === 'free' }" @click="pickFree">
          {{ t('adjust.freeCrop') }}
        </t-list-item>
        <t-list-item
          :class="{ 'is-active': selectedSizeId === 'original-ratio' }"
          @click="pickOriginalRatio"
        >
          {{ t('adjust.originalRatio') }}
        </t-list-item>
        <t-list-item
          v-for="item in ratioPresets"
          :key="item.id"
          :class="{ 'is-active': selectedSizeId === `ratio:${item.id}` }"
          @click="pickRatio(item)"
        >
          {{ t(item.labelKey) }}
        </t-list-item>
      </t-list>

      <template v-else>
        <t-radio-group
          v-model="cropShape"
          class="seg"
          variant="primary-filled"
          @change="pickShape"
        >
          <t-radio-button
            v-for="item in shapeOptions"
            :key="item.id"
            :value="item.id"
            :title="t(item.labelKey)"
          >
            <SvgIcon :name="item.icon" :size="16" />
          </t-radio-button>
        </t-radio-group>

        <div v-if="cropShape === 'roundRect'" class="tt-range-block">
          <div class="tt-range-head">
            <span>{{ t('adjust.cornerRadius') }}</span>
            <strong>{{ cornerRadius }}</strong>
          </div>
          <t-slider v-model="cornerRadius" :min="0" :max="200" @change="onCornerRadius" />
        </div>
      </template>

      <div class="size-row">
        <t-input-number
          :model-value="displayWidth"
          class="size-field"
          size="small"
          theme="normal"
          :min="sizeUnit === 'px' ? 1 : 0.01"
          :step="sizeUnit === 'px' ? 1 : 0.01"
          :decimal-places="sizeDecimals"
          :label="t('adjust.width')"
          @change="onCropDisplayWidth"
        />
        <t-button
          size="small"
          variant="text"
          shape="square"
          :theme="lock ? 'primary' : 'default'"
          :title="t('adjust.lockRatio')"
          @click="toggleLock"
        >
          <template #icon>
            <link-icon v-if="lock" />
            <link-unlink-icon v-else />
          </template>
        </t-button>
        <t-input-number
          :model-value="displayHeight"
          class="size-field"
          size="small"
          theme="normal"
          :min="sizeUnit === 'px' ? 1 : 0.01"
          :step="sizeUnit === 'px' ? 1 : 0.01"
          :decimal-places="sizeDecimals"
          :label="t('adjust.height')"
          @change="onCropDisplayHeight"
        />
        <t-select
          v-model="sizeUnit"
          class="unit-select"
          size="small"
          :options="unitOptions"
          :popup-props="{ overlayClassName: 'unit-select-popup' }"
        />
        <t-tooltip :content="isFavorite ? t('adjust.unfavorite') : t('adjust.favorite')">
          <t-button
            size="small"
            variant="outline"
            shape="square"
            :theme="isFavorite ? 'warning' : 'default'"
            @click="toggleFavorite"
          >
            <template #icon>
              <star-filled-icon v-if="isFavorite" />
              <star-icon v-else />
            </template>
          </t-button>
        </t-tooltip>
      </div>
    </section>

    <div class="section-divider" role="separator" />

    <section class="tt-submenu-section">
      <div class="section-title">
        <SvgIcon name="rotate" :size="16" />
        {{ t('adjust.rotate') }}
      </div>

      <t-radio-group
        :model-value="workspace.cropRotateMode"
        class="seg"
        variant="primary-filled"
        @change="setCropRotateMode"
      >
        <t-radio-button value="match">{{ t('adjust.matchRotate') }}</t-radio-button>
        <t-radio-button value="free">{{ t('adjust.freeRotate') }}</t-radio-button>
        <t-radio-button value="internal">{{ t('adjust.internalRotate') }}</t-radio-button>
        <t-radio-button value="size">{{ t('adjust.sizeRotate') }}</t-radio-button>
      </t-radio-group>

      <div class="tt-range-block angle-block">
        <div class="angle-head">
          <span class="angle-label">{{ t('adjust.angle') }}</span>
          <t-input-number
            class="angle-input"
            size="small"
            theme="normal"
            align="center"
            suffix="°"
            :model-value="angle"
            :min="-180"
            :max="180"
            :step="1"
            :decimal-places="0"
            @change="onAngleChange"
          />
        </div>
        <t-slider
          :model-value="angle"
          :min="-180"
          :max="180"
          @update:model-value="onAngleInput"
          @change="onAngleChange"
        />
      </div>

      <div class="nudge-row">
        <t-button size="small" variant="outline" @click="api?.rotateBy(-90)">
          <template #icon><SvgIcon name="rotateLeft" :size="16" /></template>
          {{ t('adjust.rotateLeft90') }}
        </t-button>
        <t-button size="small" variant="outline" @click="api?.rotateBy(90)">
          <template #icon><SvgIcon name="rotateRight" :size="16" /></template>
          {{ t('adjust.rotateRight90') }}
        </t-button>
      </div>
    </section>

    <div class="section-divider" role="separator" />

    <section class="tt-submenu-section">
      <div class="section-title">
        <SvgIcon name="flipX" :size="16" />
        {{ t('adjust.flip') }}
      </div>

      <div class="flip-row">
        <t-button size="small" variant="outline" @click="api?.flip('x')">
          <template #icon><SvgIcon name="flipX" :size="16" /></template>
          {{ t('adjust.flipX') }}
        </t-button>
        <t-button size="small" variant="outline" @click="api?.flip('y')">
          <template #icon><SvgIcon name="flipY" :size="16" /></template>
          {{ t('adjust.flipY') }}
        </t-button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.section-divider {
  height: 1px;
  width: 100%;
  background: var(--td-component-border);
  margin: var(--td-comp-margin-xs) 0;
}
.section-title {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-small);
  color: var(--td-text-color-primary);
}
.angle-head {
  position: relative;
  display: flex;
  align-items: center;
  min-height: var(--td-comp-size-m);
}
.angle-label {
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.angle-input {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: calc(var(--td-comp-size-xxxl) + var(--td-comp-size-xs));
}
.angle-input :deep(.t-input-number),
.angle-input :deep(.t-input__wrap),
.angle-input :deep(.t-input) {
  width: 100%;
}
.angle-input :deep(.t-input__inner) {
  text-align: center;
}
.seg {
  width: 100%;
  display: flex !important;
}
.seg :deep(.t-radio-button) {
  flex: 1 1 0 !important;
  width: 0;
  min-width: 0;
  justify-content: center;
  text-align: center;
}
.seg :deep(.t-radio-button__label) {
  width: 100%;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preset-list {
  /* ~7 small list rows; keep scrollable without inventing a custom type scale */
  max-height: calc(var(--td-comp-size-l) * 7);
  overflow: auto;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-default);
}
.preset-list :deep(.t-list-item) {
  cursor: pointer;
}
.preset-list :deep(.t-list-item-main) {
  min-width: 0;
}
.preset-list :deep(.t-list-item__action) {
  flex-shrink: 0;
  color: var(--td-text-color-secondary);
}
.preset-list :deep(.t-list-item.is-active) {
  color: var(--td-brand-color);
  background: var(--td-brand-color-light);
}
.size-row,
.nudge-row,
.flip-row {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  width: 100%;
  min-width: 0;
  flex-wrap: wrap;
}
.flip-row {
  justify-content: center;
  gap: var(--td-comp-margin-m);
}
.nudge-row {
  justify-content: space-between;
}
.size-row {
  flex-wrap: nowrap;
}
.size-field {
  flex: 1 1 0;
  width: 0;
  min-width: var(--td-comp-size-xxxl);
}
.size-field :deep(.t-input-number),
.size-field :deep(.t-input__wrap),
.size-field :deep(.t-input) {
  width: 100%;
}
.unit-select {
  flex: 0 0 auto;
  width: var(--td-comp-size-xxxl);
}
.unit-select :deep(.t-input),
.unit-select :deep(.t-select-input),
.unit-select :deep(.t-input__wrap) {
  width: var(--td-comp-size-xxxl);
}
.unit-select :deep(.t-input__inner) {
  padding-right: 0;
}
</style>
