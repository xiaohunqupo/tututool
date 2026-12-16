<script setup lang="ts">
import { computed, watch } from 'vue'
import { LinkIcon, LinkUnlinkIcon } from 'tdesign-icons-vue-next'
import TtTooltip from '@/components/TtTooltip.vue'
import { useI18n } from '@/composables/useI18n'
import type { CompressMethod, TargetSizeUnit } from '@/utils/imageCompress'

const { t } = useI18n()

const method = defineModel<CompressMethod>('method', { default: 'standard' })
const quality = defineModel<number>('quality', { default: 0.85 })
const targetValue = defineModel<number>('targetValue', { default: 200 })
const targetUnit = defineModel<TargetSizeUnit>('targetUnit', { default: 'KB' })
const outWidth = defineModel<number>('outWidth', { default: 0 })
const outHeight = defineModel<number>('outHeight', { default: 0 })
const lockRatio = defineModel<boolean>('lockRatio', { default: true })

const props = withDefaults(
  defineProps<{
    /** When false, radios stay visible but controls are muted. */
    enabled?: boolean
    sourceWidth?: number
    sourceHeight?: number
  }>(),
  {
    enabled: true,
    sourceWidth: 0,
    sourceHeight: 0,
  },
)

const ratio = computed(() => {
  const w = props.sourceWidth || outWidth.value
  const h = props.sourceHeight || outHeight.value
  if (!w || !h) return 1
  return w / h
})

watch(
  () => [props.sourceWidth, props.sourceHeight] as const,
  ([w, h]) => {
    if (w > 0 && h > 0 && (!outWidth.value || !outHeight.value)) {
      outWidth.value = w
      outHeight.value = h
    }
  },
  { immediate: true },
)

function onWidthChange(v: number | string | undefined) {
  const next = Math.max(1, Math.round(Number(v) || 1))
  outWidth.value = next
  if (lockRatio.value) {
    outHeight.value = Math.max(1, Math.round(next / ratio.value))
  }
}

function onHeightChange(v: number | string | undefined) {
  const next = Math.max(1, Math.round(Number(v) || 1))
  outHeight.value = next
  if (lockRatio.value) {
    outWidth.value = Math.max(1, Math.round(next * ratio.value))
  }
}

const methods: Array<{
  value: CompressMethod
  label: string
  desc: string
}> = [
  { value: 'standard', label: '普通压缩', desc: '压缩比例小，体积大' },
  { value: 'highQuality', label: '高质量压缩', desc: '在保证清晰度的前提下，压缩到最小' },
  { value: 'targetSize', label: '每张图片体积小于', desc: '' },
]
</script>

<template>
  <div class="compress-method" :class="{ disabled: !enabled }">
    <div class="head">
      <span class="title">压缩方式</span>
      <span class="hint">不支持 gif、apng、svg 格式</span>
    </div>

    <div class="options">
      <label
        v-for="item in methods"
        :key="item.value"
        class="option"
        :class="{ active: method === item.value }"
      >
        <input
          v-model="method"
          type="radio"
          class="radio"
          :value="item.value"
          :disabled="!enabled"
        />
        <div class="body">
          <div class="row">
            <span class="label">{{ item.label }}</span>
            <template v-if="item.value === 'targetSize'">
              <t-input-number
                v-model="targetValue"
                class="target-input"
                size="small"
                theme="column"
                :min="0.01"
                :max="targetUnit === 'MB' ? 50 : 50_000"
                :step="targetUnit === 'MB' ? 0.1 : 1"
                :decimal-places="2"
                :disabled="!enabled || method !== 'targetSize'"
                @click.stop
              />
              <t-select
                v-model="targetUnit"
                class="unit-select"
                size="small"
                :disabled="!enabled || method !== 'targetSize'"
                :options="[
                  { label: 'KB', value: 'KB' },
                  { label: 'MB', value: 'MB' },
                ]"
                @click.stop
              />
            </template>
          </div>
          <div v-if="item.desc" class="desc">{{ item.desc }}</div>
        </div>
      </label>
    </div>

    <div v-if="method === 'standard' && enabled" class="quality">
      <div class="quality-label">质量 {{ Math.round(quality * 100) }}%</div>
      <t-slider v-model="quality" :min="0.1" :max="1" :step="0.01" />
    </div>

    <div v-if="method === 'targetSize' && enabled" class="resolution">
      <div class="res-label">当前图片压缩后分辨率（单位: 像素）</div>
      <div class="res-row">
        <t-input-number
          :model-value="outWidth"
          class="size-field"
          size="small"
          theme="normal"
          :min="1"
          :max="16384"
          :disabled="!enabled"
          label="宽"
          @change="onWidthChange"
        />
        <TtTooltip :content="t(lockRatio ? 'adjust.lockRatio.on' : 'adjust.lockRatio.off')">
          <t-button
            size="small"
            variant="text"
            shape="square"
            :theme="lockRatio ? 'primary' : 'default'"
            :disabled="!enabled"
            @click="lockRatio = !lockRatio"
          >
            <template #icon>
              <link-icon v-if="lockRatio" />
              <link-unlink-icon v-else />
            </template>
          </t-button>
        </TtTooltip>
        <t-input-number
          :model-value="outHeight"
          class="size-field"
          size="small"
          theme="normal"
          :min="1"
          :max="16384"
          :disabled="!enabled"
          label="高"
          @change="onHeightChange"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.compress-method {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.compress-method.disabled {
  opacity: 0.55;
  pointer-events: none;
}
.head {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.title {
  font-size: 14px;
  font-weight: 600;
  color: var(--tt-text);
}
.hint {
  font-size: 12px;
  color: var(--tt-text-secondary);
}
.options {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.option {
  display: grid;
  grid-template-columns: 18px 1fr;
  gap: 10px;
  align-items: start;
  cursor: pointer;
}
.radio {
  margin-top: 3px;
  accent-color: var(--td-brand-color, #0052d9);
}
.body {
  min-width: 0;
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.label {
  font-size: 14px;
  color: var(--tt-text);
}
.desc {
  margin-top: 2px;
  font-size: 12px;
  color: var(--tt-text-secondary);
}
.target-input {
  width: 108px;
}
.unit-select {
  width: 76px;
}
.quality-label,
.res-label {
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--tt-text-secondary);
}
.res-row {
  display: flex;
  align-items: center;
  gap: 4px;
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
</style>
