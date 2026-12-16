<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDownIcon, LinkIcon, LinkUnlinkIcon } from 'tdesign-icons-vue-next'
import { useI18n } from '@/composables/useI18n'
import TtTooltip from '@/components/TtTooltip.vue'
import {
  ICO_COLOR_OPTIONS,
  ICO_DEFAULT_CUSTOM,
  ICO_DEFAULT_PRESET_SIZES,
  ICO_MAX_SIDE,
  ICO_MIN_SIDE,
  ICO_PRESET_SIZES,
  clampIcoSide,
  normalizeIcoSizes,
  summarizeIcoSizes,
  type IcoColorDepth,
  type IcoEncodeOptions,
  type IcoSize,
} from '@/utils/icoOptions'

const colorDepth = defineModel<IcoColorDepth>('colorDepth', { default: 32 })
const sizes = defineModel<IcoSize[]>('sizes', {
  default: () => ICO_DEFAULT_PRESET_SIZES.map((s) => ({ width: s, height: s })),
})

const { locale, t } = useI18n()
const sizeOpen = ref(false)
const customEnabled = ref(false)
const customWidth = ref(ICO_DEFAULT_CUSTOM.width)
const customHeight = ref(ICO_DEFAULT_CUSTOM.height)
const lockRatio = ref(true)

const selectedPresets = ref<number[]>([...ICO_DEFAULT_PRESET_SIZES])

const colorOptions = computed(() =>
  ICO_COLOR_OPTIONS.map((opt) => ({
    value: opt.value,
    label: locale.value === 'en' ? opt.labelEn : opt.label,
  })),
)

const allPresetsSelected = computed(
  () => selectedPresets.value.length === ICO_PRESET_SIZES.length,
)

const sizeSummary = computed(() => {
  const text = summarizeIcoSizes(sizes.value)
  return text || t('convert.ico.sizePlaceholder')
})

function syncSizesFromUi() {
  const next: IcoSize[] = selectedPresets.value.map((s) => ({ width: s, height: s }))
  if (customEnabled.value) {
    next.push({
      width: clampIcoSide(customWidth.value),
      height: clampIcoSide(customHeight.value),
    })
  }
  sizes.value = normalizeIcoSizes(next)
}

watch(
  sizes,
  (next) => {
    const presets: number[] = []
    let custom: IcoSize | null = null
    for (const size of next) {
      const isSquarePreset =
        size.width === size.height &&
        (ICO_PRESET_SIZES as readonly number[]).includes(size.width)
      if (isSquarePreset) {
        presets.push(size.width)
      } else {
        custom = size
      }
    }
    selectedPresets.value = [...new Set(presets)].sort((a, b) => b - a)
    if (custom) {
      customEnabled.value = true
      customWidth.value = custom.width
      customHeight.value = custom.height
    }
  },
  { immediate: true, deep: true },
)

function togglePreset(side: number, checked: boolean) {
  if (checked) {
    if (!selectedPresets.value.includes(side)) {
      selectedPresets.value = [...selectedPresets.value, side].sort((a, b) => b - a)
    }
  } else {
    selectedPresets.value = selectedPresets.value.filter((s) => s !== side)
  }
  syncSizesFromUi()
}

function toggleSelectAll(checked: boolean) {
  selectedPresets.value = checked ? [...ICO_PRESET_SIZES] : []
  syncSizesFromUi()
}

function onCustomToggle(checked: boolean) {
  customEnabled.value = checked
  syncSizesFromUi()
}

function onCustomWidth(v: number | string) {
  customWidth.value = clampIcoSide(Number(v))
  if (lockRatio.value) {
    customHeight.value = customWidth.value
  }
  if (customEnabled.value) syncSizesFromUi()
}

function onCustomHeight(v: number | string) {
  customHeight.value = clampIcoSide(Number(v))
  if (lockRatio.value) {
    customWidth.value = customHeight.value
  }
  if (customEnabled.value) syncSizesFromUi()
}

function toggleLock() {
  lockRatio.value = !lockRatio.value
  if (lockRatio.value) {
    customHeight.value = customWidth.value
    if (customEnabled.value) syncSizesFromUi()
  }
}

/** Resolved encode options for callers that prefer a single object. */
defineExpose({
  getOptions(): IcoEncodeOptions {
    return {
      colorDepth: colorDepth.value,
      sizes: normalizeIcoSizes(sizes.value),
    }
  },
})
</script>

<template>
  <div class="ico-options">
    <div class="row">
      <span class="field-label">{{ t('convert.ico.color') }}</span>
      <t-select
        v-model="colorDepth"
        class="field-control"
        :options="colorOptions"
        :placeholder="t('convert.ico.color')"
      />
    </div>

    <div class="row">
      <span class="field-label">{{ t('convert.ico.size') }}</span>
      <t-popup
        v-model="sizeOpen"
        trigger="click"
        placement="bottom-left"
        :overlay-inner-style="{ padding: '12px', width: '320px' }"
      >
        <div class="size-trigger" :class="{ open: sizeOpen }" role="button" tabindex="0">
          <span class="size-trigger-text" :class="{ placeholder: !sizes.length }">
            {{ sizeSummary }}
          </span>
          <chevron-down-icon size="16px" />
        </div>
        <template #content>
          <div class="size-panel" @click.stop>
            <div class="preset-grid">
              <label v-for="side in ICO_PRESET_SIZES" :key="side" class="check-item">
                <input
                  type="checkbox"
                  class="check"
                  :checked="selectedPresets.includes(side)"
                  @change="togglePreset(side, ($event.target as HTMLInputElement).checked)"
                />
                <span>{{ side }}*{{ side }}</span>
              </label>
              <label class="check-item">
                <input
                  type="checkbox"
                  class="check"
                  :checked="allPresetsSelected"
                  @change="toggleSelectAll(($event.target as HTMLInputElement).checked)"
                />
                <span>{{ t('convert.ico.selectAll') }}</span>
              </label>
            </div>

            <div class="custom-block">
              <label class="check-item">
                <input
                  type="checkbox"
                  class="check"
                  :checked="customEnabled"
                  @change="onCustomToggle(($event.target as HTMLInputElement).checked)"
                />
                <span>{{ t('convert.ico.custom') }}</span>
              </label>
              <div class="custom-row" :class="{ muted: !customEnabled }">
                <t-input-number
                  :model-value="customWidth"
                  class="size-field"
                  size="small"
                  theme="normal"
                  :min="ICO_MIN_SIDE"
                  :max="ICO_MAX_SIDE"
                  :label="t('convert.ico.width')"
                  :disabled="!customEnabled"
                  @change="onCustomWidth"
                />
                <span class="unit">px</span>
                <TtTooltip :content="t(lockRatio ? 'adjust.lockRatio.on' : 'adjust.lockRatio.off')">
                  <t-button
                    size="small"
                    variant="text"
                    shape="square"
                    :theme="lockRatio ? 'primary' : 'default'"
                    :disabled="!customEnabled"
                    @click="toggleLock"
                  >
                    <template #icon>
                      <link-icon v-if="lockRatio" />
                      <link-unlink-icon v-else />
                    </template>
                  </t-button>
                </TtTooltip>
                <t-input-number
                  :model-value="customHeight"
                  class="size-field"
                  size="small"
                  theme="normal"
                  :min="ICO_MIN_SIDE"
                  :max="ICO_MAX_SIDE"
                  :label="t('convert.ico.height')"
                  :disabled="!customEnabled"
                  @change="onCustomHeight"
                />
                <span class="unit">px</span>
              </div>
            </div>
          </div>
        </template>
      </t-popup>
    </div>
  </div>
</template>

<style scoped>
.ico-options {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.row {
  display: grid;
  grid-template-columns: 72px 1fr;
  gap: 12px;
  align-items: center;
}
.field-label {
  font-size: 13px;
  color: var(--tt-text-secondary);
}
.field-control {
  width: 100%;
}
.size-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid var(--td-component-border, var(--tt-border));
  border-radius: var(--td-radius-default, 6px);
  background: var(--td-bg-color-specialcomponent, var(--tt-chrome-bg));
  cursor: pointer;
  color: var(--tt-text);
}
.size-trigger.open {
  border-color: var(--td-brand-color, #0052d9);
}
.size-trigger-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}
.size-trigger-text.placeholder {
  color: var(--tt-text-secondary);
}
.size-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.preset-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px 12px;
}
.check-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--tt-text);
  cursor: pointer;
  user-select: none;
}
.check {
  accent-color: var(--td-brand-color, #0052d9);
}
.custom-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 4px;
  border-top: 1px solid var(--tt-border);
}
.custom-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.custom-row.muted {
  opacity: 0.55;
}
.size-field {
  flex: 1;
  min-width: 0;
}
.size-field :deep(.t-input-number),
.size-field :deep(.t-input__wrap),
.size-field :deep(.t-input) {
  width: 100%;
}
.unit {
  font-size: 12px;
  color: var(--tt-text-secondary);
  flex-shrink: 0;
}
</style>
