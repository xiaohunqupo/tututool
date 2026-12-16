<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { LinkIcon, LinkUnlinkIcon, StarIcon, StarFilledIcon } from 'tdesign-icons-vue-next'
import { fabricApiKey } from '@/composables/canvasContext'
import type { CropShape } from '@/composables/useFabricCanvas'
import type { CropScaleMode } from '@/types'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import type { MessageKey } from '@/i18n/messages'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import RotateModeHint from '@/components/editor/icons/RotateModeHint.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import { buildMarks, snapEnabled, snapToMarks, watchSnapModifier } from '@/utils/snapModifier'

type CropTab = 'size' | 'ratio'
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

type FavoriteRatio = {
  id: string
  /** width / height */
  value: number
  /** Reduced label like "16:9". */
  label: string
}

const FAVORITE_KEY = 'tututool.cropSizeFavorites'
const FAVORITE_RATIO_KEY = 'tututool.cropRatioFavorites'
/** CSS / screen DPI — 96px = 1in = 2.54cm (matches common web/image tools). */
const CSS_DPI = 96
const RATIO_EPS = 1e-3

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
const ratioFavorites = ref<FavoriteRatio[]>(loadRatioFavorites())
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

function loadRatioFavorites(): FavoriteRatio[] {
  try {
    const raw = localStorage.getItem(FAVORITE_RATIO_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as FavoriteRatio[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item) =>
        item &&
        typeof item.value === 'number' &&
        item.value > 0 &&
        typeof item.label === 'string' &&
        item.label.length > 0,
    )
  } catch {
    return []
  }
}

function saveRatioFavorites() {
  localStorage.setItem(FAVORITE_RATIO_KEY, JSON.stringify(ratioFavorites.value))
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a))
  let y = Math.abs(Math.round(b))
  while (y) {
    const t = y
    y = x % y
    x = t
  }
  return x || 1
}

function formatRatioLabel(w: number, h: number) {
  const rw = Math.max(1, Math.round(w))
  const rh = Math.max(1, Math.round(h))
  const g = gcd(rw, rh)
  return `${rw / g}:${rh / g}`
}

function currentAspect() {
  return width.value / Math.max(height.value, 1)
}

function ratiosEqual(a: number, b: number) {
  return Math.abs(a - b) <= RATIO_EPS
}

function pxToUnit(px: number, unit: SizeUnit) {
  if (unit === 'px') return Math.round(px)
  if (unit === 'in') return Math.round((px / CSS_DPI) * 100) / 100
  return Math.round(((px / CSS_DPI) * 2.54) * 100) / 100
}

function unitToPx(value: number, unit: SizeUnit) {
  if (unit === 'px') return Math.max(1, Math.round(value))
  if (unit === 'in') return Math.max(1, Math.round(value * CSS_DPI))
  return Math.max(1, Math.round((value / 2.54) * CSS_DPI))
}

const unitOptions = computed(() => [
  { label: t('adjust.unit.px'), value: 'px' },
  { label: t('adjust.unit.cm'), value: 'cm' },
  { label: t('adjust.unit.in'), value: 'in' },
])

/** Static angle ticks for marks + magnetic snap. */
const angleSliderMarks = buildMarks(-180, 180, 45)
/** Snap when within this many degrees of a tick. */
const ANGLE_SNAP_DEG = 4
const angleRailRef = ref<HTMLElement | null>(null)

function angleToPercent(deg: number) {
  return ((Math.min(180, Math.max(-180, deg)) + 180) / 360) * 100
}

const angleThumbPercent = computed(() => `${angleToPercent(angle.value)}%`)

function angleFromClientX(clientX: number) {
  const el = angleRailRef.value
  if (!el) return angle.value
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return angle.value
  const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  return -180 + pct * 360
}

const displayWidth = computed(() => pxToUnit(width.value, sizeUnit.value))
const displayHeight = computed(() => pxToUnit(height.value, sizeUnit.value))
const sizeDecimals = computed(() => (sizeUnit.value === 'px' ? 0 : 2))

/** Geometric max for round-rect corners: half the shorter crop edge. */
const maxCornerRadius = computed(() => {
  const frame = workspace.cropFrame
  const w = Math.max(1, frame?.width || width.value || 1)
  const h = Math.max(1, frame?.height || height.value || 1)
  return Math.max(0, Math.floor(Math.min(w, h) / 2))
})

const isFavorite = computed(() => {
  if (cropTab.value === 'ratio') {
    const aspect = currentAspect()
    return ratioFavorites.value.some((item) => ratiosEqual(item.value, aspect))
  }
  return favorites.value.some((item) => item.width === width.value && item.height === height.value)
})

const favoriteTooltip = computed(() => {
  if (cropTab.value === 'ratio') {
    return isFavorite.value ? t('adjust.unfavoriteRatio') : t('adjust.favoriteRatio')
  }
  return isFavorite.value ? t('adjust.unfavorite') : t('adjust.favorite')
})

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

// Commit on leave is owned by useFabricCanvas.applyToolEffects (§0); no panel Apply button.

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

function pickShape(shape: CropShape) {
  if (shape !== 'rect' && shape !== 'roundRect' && shape !== 'ellipse') return
  cropShape.value = shape
  // Shape-only: do NOT pass width/height/ratio — those defeat preserveImage in
  // startCrop and would relock the frame as a size preset (A.5).
  startCropMode({ preserveImage: true })
}

function onCornerRadius(val: unknown) {
  const n = Number(val)
  if (!Number.isFinite(n) || n < 0) return
  cornerRadius.value = Math.min(maxCornerRadius.value, Math.round(n))
  api?.setCropCornerRadius(cornerRadius.value)
}

function pickScaleMode(mode: string | number | boolean | CropScaleMode) {
  const next = (typeof mode === 'string' ? mode : workspace.cropScaleMode) as CropScaleMode
  if (next !== 'smooth' && next !== 'nearest') return
  workspace.setCropScaleMode(next)
}

watch(maxCornerRadius, (max) => {
  if (cornerRadius.value <= max) return
  cornerRadius.value = max
  api?.setCropCornerRadius(max)
})

function pickFree() {
  selectedSizeId.value = 'free'
  startCropMode({
    width: sourceSize.value.w || undefined,
    height: sourceSize.value.h || undefined,
    free: true,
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
  if (cropTab.value === 'ratio') {
    const aspect = currentAspect()
    if (!(aspect > 0) || !(width.value > 0 && height.value > 0)) return
    const idx = ratioFavorites.value.findIndex((item) => ratiosEqual(item.value, aspect))
    if (idx >= 0) {
      ratioFavorites.value.splice(idx, 1)
      selectedSizeId.value = 'free'
    } else {
      const id = `fav-ratio-${Date.now()}`
      ratioFavorites.value.unshift({
        id,
        value: aspect,
        label: formatRatioLabel(width.value, height.value),
      })
      selectedSizeId.value = `rfav:${id}`
    }
    saveRatioFavorites()
    return
  }

  const idx = favorites.value.findIndex(
    (item) => item.width === width.value && item.height === height.value,
  )
  if (idx >= 0) {
    favorites.value.splice(idx, 1)
    // Removed list row — fall back to free crop selection (crop box unchanged).
    selectedSizeId.value = 'free'
  } else if (width.value > 0 && height.value > 0) {
    const id = `fav-${width.value}x${height.value}-${Date.now()}`
    favorites.value.unshift({
      id,
      width: width.value,
      height: height.value,
    })
    selectedSizeId.value = id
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

function pickRatioFavorite(item: FavoriteRatio) {
  selectedSizeId.value = `rfav:${item.id}`
  ratio.value = item.value
  startCropMode({ ratio: item.value })
}

function setCropRotateMode(mode: string | number | boolean) {
  if (mode === 'match' || mode === 'free' || mode === 'internal' || mode === 'size') {
    workspace.setCropRotateMode(mode)
  }
}

/** Angle slider gesture — match/free straighten; never used by crop pan/handles. */
let angleSliding = false

function applyLiveAngle(raw: number, enableSnap = true) {
  const snapped = enableSnap ? snapToMarks(raw, angleSliderMarks, ANGLE_SNAP_DEG) : raw
  const next = Math.max(-180, Math.min(180, Math.round(snapped)))
  // Skip duplicate degrees while sliding — each setAngle forces a Fabric paint.
  if (angleSliding && angle.value === next) return
  angle.value = next
  if (!api?.isCropping()) return
  if (!angleSliding) {
    angleSliding = true
    api.beginCropStraighten()
  }
  api.setAngle(next, { history: false, straighten: true })
}

function commitAngleGesture() {
  if (!api?.isCropping()) {
    angleSliding = false
    return
  }
  if (!angleSliding) api.beginCropStraighten()
  api.setAngle(angle.value, { history: false, straighten: true })
  api.endCropStraighten({ history: true })
  angleSliding = false
}

/** Number input / blur — snap then commit. */
function onAngleChange(val: unknown) {
  const n = Number(val)
  if (!Number.isFinite(n)) return
  applyLiveAngle(n)
  commitAngleGesture()
}

function onAngleRailPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  const el = angleRailRef.value
  if (!el) return
  e.preventDefault()
  el.setPointerCapture(e.pointerId)

  let lastX = e.clientX
  let pendingSnap = snapEnabled(e)
  applyLiveAngle(angleFromClientX(lastX), pendingSnap)

  let moveRaf = 0
  let pendingX: number | null = null

  const applyAt = (x: number, enableSnap: boolean) => {
    applyLiveAngle(angleFromClientX(x), enableSnap)
  }

  const flushMove = () => {
    moveRaf = 0
    if (pendingX == null) return
    lastX = pendingX
    pendingX = null
    applyAt(lastX, pendingSnap)
  }

  const stopWatch = watchSnapModifier((enableSnap) => {
    pendingSnap = enableSnap
    if (moveRaf) {
      cancelAnimationFrame(moveRaf)
      moveRaf = 0
    }
    pendingX = null
    applyAt(lastX, enableSnap)
  }, pendingSnap)

  const onMove = (ev: PointerEvent) => {
    pendingX = ev.clientX
    lastX = ev.clientX
    pendingSnap = snapEnabled(ev)
    if (moveRaf) return
    moveRaf = requestAnimationFrame(flushMove)
  }
  const onUp = (ev: PointerEvent) => {
    stopWatch()
    if (moveRaf) {
      cancelAnimationFrame(moveRaf)
      moveRaf = 0
    }
    if (pendingX != null) {
      applyAt(pendingX, snapEnabled(ev))
      pendingX = null
    }
    el.releasePointerCapture(e.pointerId)
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('pointercancel', onUp)
    commitAngleGesture()
  }
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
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
    <section class="tt-submenu-section adjust-section">
      <div class="section-title">
        <SvgIcon name="adjust" :size="18" />
        {{ t('tool.adjust') }}
      </div>

      <div class="adjust-group">
        <div class="adjust-group-label">{{ t('adjust.crop') }}</div>

        <t-radio-group v-model="cropTab" class="seg" variant="primary-filled">
          <t-radio-button value="size">{{ t('adjust.tabSize') }}</t-radio-button>
          <t-radio-button value="ratio">{{ t('adjust.tabRatio') }}</t-radio-button>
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

        <t-list v-else size="small" class="preset-list">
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
            v-for="item in ratioFavorites"
            :key="item.id"
            :class="{ 'is-active': selectedSizeId === `rfav:${item.id}` }"
            @click="pickRatioFavorite(item)"
          >
            {{ item.label }}
            <template #action>{{ t('adjust.favorites') }}</template>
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
          <TtTooltip :content="t(lock ? 'adjust.lockRatio.on' : 'adjust.lockRatio.off')">
            <t-button
              size="small"
              variant="text"
              shape="square"
              :theme="lock ? 'primary' : 'default'"
              @click="toggleLock"
            >
              <template #icon>
                <link-icon v-if="lock" />
                <link-unlink-icon v-else />
              </template>
            </t-button>
          </TtTooltip>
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
          <t-tooltip :content="favoriteTooltip">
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

        <div class="shape-row">
          <t-tooltip :content="t('adjust.cropShape.hint')">
            <span class="shape-label with-icon">
              <SvgIcon name="shape" :size="15" />
              {{ t('adjust.cropShape') }}
            </span>
          </t-tooltip>
          <div class="shape-tools" role="group" :aria-label="t('adjust.cropShape')">
            <TtTooltip v-for="item in shapeOptions" :key="item.id" :content="t(item.labelKey)">
              <button
                type="button"
                class="shape-tool-btn"
                :class="{ active: cropShape === item.id }"
                :aria-pressed="cropShape === item.id"
                @click="pickShape(item.id)"
              >
                <SvgIcon :name="item.icon" :size="18" />
              </button>
            </TtTooltip>
          </div>
        </div>

        <div v-if="cropShape === 'roundRect'" class="tt-range-block radius-block">
          <div class="radius-head">
            <span class="radius-label">{{ t('adjust.cornerRadius') }}</span>
            <t-input-number
              class="radius-input"
              size="small"
              theme="normal"
              align="center"
              :model-value="cornerRadius"
              :min="0"
              :max="maxCornerRadius"
              :step="1"
              :decimal-places="0"
              @change="onCornerRadius"
            />
          </div>
          <t-slider
            :model-value="cornerRadius"
            :min="0"
            :max="maxCornerRadius"
            @update:model-value="onCornerRadius"
            @change="onCornerRadius"
          />
        </div>

        <div class="shape-row scale-mode-row">
          <t-tooltip :content="t('adjust.scaleMode.hint')">
            <span class="shape-label">{{ t('adjust.scaleMode') }}</span>
          </t-tooltip>
          <t-radio-group
            :model-value="workspace.cropScaleMode"
            class="scale-mode-seg"
            size="medium"
            variant="primary-filled"
            @change="pickScaleMode"
          >
            <t-radio-button value="smooth">
              <TtTooltip :content="t('adjust.scaleSmoothHint')">
                <span>{{ t('adjust.scaleSmooth') }}</span>
              </TtTooltip>
            </t-radio-button>
            <t-radio-button value="nearest">
              <TtTooltip :content="t('adjust.scaleNearestHint')">
                <span>{{ t('adjust.scaleNearest') }}</span>
              </TtTooltip>
            </t-radio-button>
          </t-radio-group>
        </div>
      </div>

      <div class="adjust-group">
        <div class="adjust-group-label">{{ t('adjust.rotate') }}</div>

        <t-radio-group
          :model-value="workspace.cropRotateMode"
          class="seg"
          variant="primary-filled"
          @change="setCropRotateMode"
        >
          <t-radio-button value="match">
            <t-tooltip>
              <template #content>
                <div class="tt-hint">
                  <div class="tt-hint-art"><RotateModeHint mode="match" /></div>
                  <p>{{ t('adjust.matchRotateHint') }}</p>
                </div>
              </template>
              <span>{{ t('adjust.matchRotate') }}</span>
            </t-tooltip>
          </t-radio-button>
          <t-radio-button value="free">
            <t-tooltip>
              <template #content>
                <div class="tt-hint">
                  <div class="tt-hint-art"><RotateModeHint mode="free" /></div>
                  <p>{{ t('adjust.freeRotateHint') }}</p>
                </div>
              </template>
              <span>{{ t('adjust.freeRotate') }}</span>
            </t-tooltip>
          </t-radio-button>
          <t-radio-button value="internal">
            <t-tooltip>
              <template #content>
                <div class="tt-hint">
                  <div class="tt-hint-art"><RotateModeHint mode="internal" /></div>
                  <p>{{ t('adjust.internalRotateHint') }}</p>
                </div>
              </template>
              <span>{{ t('adjust.internalRotate') }}</span>
            </t-tooltip>
          </t-radio-button>
          <t-radio-button value="size">
            <t-tooltip>
              <template #content>
                <div class="tt-hint">
                  <div class="tt-hint-art"><RotateModeHint mode="size" /></div>
                  <p>{{ t('adjust.sizeRotateHint') }}</p>
                </div>
              </template>
              <span>{{ t('adjust.sizeRotate') }}</span>
            </t-tooltip>
          </t-radio-button>
        </t-radio-group>

        <div class="tt-range-block angle-block">
          <div class="angle-head">
            <t-tooltip :content="t('adjust.angle.hint')">
              <span class="angle-label">{{ t('adjust.angle') }}</span>
            </t-tooltip>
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
          <div
            ref="angleRailRef"
            class="angle-rail"
            role="slider"
            tabindex="0"
            :aria-valuemin="-180"
            :aria-valuemax="180"
            :aria-valuenow="angle"
            @pointerdown="onAngleRailPointerDown"
          >
            <div class="angle-rail-track" />
            <div class="angle-rail-fill" :style="{ width: angleThumbPercent }" />
            <span
              v-for="mark in angleSliderMarks"
              :key="mark"
              class="angle-rail-mark"
              :style="{ left: `${angleToPercent(mark)}%` }"
            />
            <span class="angle-rail-thumb" :style="{ left: angleThumbPercent }" />
          </div>
        </div>

        <div class="nudge-row">
          <t-tooltip :content="t('adjust.rotateLeft90.hint')">
            <t-button size="small" variant="outline" @click="api?.rotateBy(-90)">
              <template #icon><SvgIcon name="rotateLeft" :size="16" /></template>
              {{ t('adjust.rotateLeft90') }}
            </t-button>
          </t-tooltip>
          <t-tooltip :content="t('adjust.rotateLeft30.hint')">
            <t-button size="small" variant="outline" @click="api?.rotateBy(-30)">
              {{ t('adjust.rotateLeft30') }}
            </t-button>
          </t-tooltip>
          <t-tooltip :content="t('adjust.rotateRight30.hint')">
            <t-button size="small" variant="outline" @click="api?.rotateBy(30)">
              {{ t('adjust.rotateRight30') }}
            </t-button>
          </t-tooltip>
          <t-tooltip :content="t('adjust.rotateRight90.hint')">
            <t-button size="small" variant="outline" @click="api?.rotateBy(90)">
              <template #icon><SvgIcon name="rotateRight" :size="16" /></template>
              {{ t('adjust.rotateRight90') }}
            </t-button>
          </t-tooltip>
        </div>
      </div>

      <div class="adjust-group">
        <div class="adjust-group-label">{{ t('adjust.flip') }}</div>

        <div class="flip-grid">
          <TtTooltip stretch :content="t('adjust.flipX.hint')">
            <button type="button" class="layout-btn" @click="api?.flip('x')">
              <SvgIcon name="flipX" :size="22" />
              <span>{{ t('adjust.flipX') }}</span>
            </button>
          </TtTooltip>
          <TtTooltip stretch :content="t('adjust.flipY.hint')">
            <button type="button" class="layout-btn" @click="api?.flip('y')">
              <SvgIcon name="flipY" :size="22" />
              <span>{{ t('adjust.flipY') }}</span>
            </button>
          </TtTooltip>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.adjust.tt-submenu {
  gap: 0;
}
.section-title {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
}
.adjust-section {
  gap: var(--td-comp-margin-l);
}
.adjust-group {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  padding: 10px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.adjust-group-label {
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.angle-head {
  position: relative;
  display: flex;
  align-items: center;
  min-height: var(--td-comp-size-m);
}
.angle-label {
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.angle-input {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: calc(var(--td-comp-size-xxxl) + var(--td-comp-size-xxs));
}
.angle-input :deep(.t-input-number),
.angle-input :deep(.t-input__wrap),
.angle-input :deep(.t-input) {
  width: 100%;
}
.angle-input :deep(.t-input__inner) {
  text-align: center;
}
.shape-row {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  width: 100%;
  min-width: 0;
}
.shape-label {
  flex: 0 0 auto;
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
  white-space: nowrap;
}
.shape-label.with-icon {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.shape-tools {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}
.shape-tool-btn {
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
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;
}
.shape-tool-btn:hover {
  color: var(--tt-text);
  background: var(--td-bg-color-container-hover);
}
.shape-tool-btn.active {
  color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 12%, transparent);
  border-color: color-mix(in srgb, var(--tt-brand) 35%, transparent);
}
.scale-mode-row {
  margin-top: var(--td-comp-margin-xs);
}
.scale-mode-seg {
  flex: 1 1 auto;
  min-width: 0;
  display: inline-flex !important;
}
.scale-mode-seg :deep(.t-radio-button) {
  flex: 1 1 0;
  min-width: 0;
  justify-content: center;
}
.scale-mode-seg :deep(.t-radio-button__label) {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 100%;
}
.radius-head {
  position: relative;
  display: flex;
  align-items: center;
  min-height: var(--td-comp-size-m);
}
.radius-label {
  font: var(--td-font-body-medium);
  color: var(--td-text-color-secondary);
}
.radius-input {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: var(--td-comp-size-xxl);
}
.radius-input :deep(.t-input-number),
.radius-input :deep(.t-input__wrap),
.radius-input :deep(.t-input) {
  width: 100%;
}
.radius-input :deep(.t-input__inner) {
  text-align: center;
}
/* TDesign sets `.t-slider { padding: TB 0 }`, which clears inline padding — pad the container instead. */
.radius-block :deep(.t-slider__container) {
  padding-inline: var(--td-comp-paddingLR-l);
  box-sizing: border-box;
}
.angle-rail {
  position: relative;
  height: calc(var(--td-comp-paddingTB-xs) * 2 + var(--td-size-2));
  margin-inline: var(--td-comp-paddingLR-l);
  touch-action: none;
  cursor: pointer;
  user-select: none;
}
.angle-rail-track,
.angle-rail-fill {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: var(--td-size-2);
  border-radius: var(--td-radius-round);
  transform: translateY(-50%);
  background: var(--td-bg-color-component);
}
.angle-rail-fill {
  right: auto;
  background: var(--td-brand-color);
  pointer-events: none;
}
.angle-rail-mark {
  position: absolute;
  top: 50%;
  width: 1px;
  height: var(--td-size-3);
  background: var(--td-bg-color-secondarycomponent);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.angle-rail-thumb {
  position: absolute;
  top: 50%;
  width: var(--td-comp-size-xxs);
  height: var(--td-comp-size-xxs);
  border-radius: var(--td-radius-circle);
  border: 2px solid var(--td-brand-color);
  background: var(--td-bg-color-container);
  box-sizing: border-box;
  transform: translate(-50%, -50%);
  pointer-events: none;
  box-shadow: var(--td-shadow-1);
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
  scrollbar-width: thin;
  scrollbar-color: var(--td-scrollbar-color) transparent;
}
.preset-list::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.preset-list::-webkit-scrollbar-thumb {
  background: var(--td-scrollbar-color);
  border-radius: 3px;
}
.preset-list::-webkit-scrollbar-thumb:hover {
  background: var(--td-scrollbar-hover-color);
}
.preset-list::-webkit-scrollbar-track {
  background: transparent;
}
.preset-list :deep(.t-list-item) {
  cursor: pointer;
}
.preset-list :deep(.t-list-item-main) {
  min-width: 0;
}
.preset-list :deep(.t-list-item__action) {
  flex-shrink: 0;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.preset-list :deep(.t-list-item.is-active) {
  color: var(--td-brand-color);
  background: var(--td-brand-color-light);
}
.size-row,
.nudge-row {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  width: 100%;
  min-width: 0;
  flex-wrap: wrap;
}
.flip-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--td-comp-margin-s);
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
  width: 100%;
}
.unit-select :deep(.t-input.t-input--suffix) {
  padding-right: var(--td-comp-paddingLR-xxs);
}
/* Match t-input-number.t-size-s line-height so unit text aligns with W/H fields. */
.unit-select :deep(.t-input.t-size-s) {
  line-height: var(--td-comp-size-xs);
}
.unit-select :deep(.t-input__inner) {
  padding-right: 0;
}
.unit-select :deep(.t-input .t-input__suffix:not(:empty)) {
  margin-left: 0;
}
.unit-select :deep(.t-select__right-icon) {
  margin-left: 0;
}
</style>
