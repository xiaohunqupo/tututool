<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CompressMethodPanel from '@/components/convert/CompressMethodPanel.vue'
import IcoOptionsPanel from '@/components/convert/IcoOptionsPanel.vue'
import { useI18n } from '@/composables/useI18n'
import {
  convertImageBlob,
  decodeToDisplayBlob,
  downloadBlob,
  EXPORT_FORMAT_OPTIONS,
  formatBytes,
  OPEN_ACCEPT,
  renameWithExt,
} from '@/composables/useImageIO'
import { isOpenableImageFile, resolveInputMime } from '@/utils/imageFormats'
import {
  compressImage,
  formatSupportsCompress,
  isCompressUnsupportedSource,
  targetBytesFromValue,
  type CompressMethod,
  type TargetSizeUnit,
} from '@/utils/imageCompress'
import { defaultIcoEncodeOptions, type IcoColorDepth, type IcoSize } from '@/utils/icoOptions'
import type { ExportFormat, ThemePreference } from '@/types'
import { useThemeStore } from '@/stores/theme'
import { setPublicAssetBase } from '@/utils/publicAssetBase'
import { MessagePlugin } from 'tdesign-vue-next'

const props = withDefaults(
  defineProps<{
    theme?: ThemePreference
    initialFile?: File | string | null
    embedded?: boolean
    intent?: 'convert' | 'compress'
    /** Directory that holds `fonts/`, `tessdata/`, and `tesseract/`. Default relative `./`. */
    assetBase?: string | null
  }>(),
  {
    theme: undefined,
    initialFile: null,
    embedded: false,
    intent: 'convert',
    assetBase: null,
  },
)

const emit = defineEmits<{
  ready: []
  saved: [payload: { blob: Blob; name: string; mime: ExportFormat }]
  close: []
  error: [message: string]
}>()

const themeStore = useThemeStore()
const { t } = useI18n()
const rootRef = ref<HTMLElement | null>(null)
const file = ref<File | null>(null)
const previewUrl = ref<string | null>(null)
const sourceWidth = ref(0)
const sourceHeight = ref(0)
const format = ref<ExportFormat>('image/jpeg')
const quality = ref(props.intent === 'compress' ? 0.7 : 0.85)
const compressMethod = ref<CompressMethod>('standard')
const targetValue = ref(200)
const targetUnit = ref<TargetSizeUnit>('KB')
const outWidth = ref(0)
const outHeight = ref(0)
const lockRatio = ref(true)
const icoColorDepth = ref<IcoColorDepth>(32)
const icoSizes = ref<IcoSize[]>(defaultIcoEncodeOptions().sizes)
const outSize = ref<number | null>(null)
const busy = ref(false)

watch(
  () => props.theme,
  (t) => {
    if (t) themeStore.setPreference(t)
  },
  { immediate: true },
)

watch(
  () => props.assetBase,
  (base) => {
    if (base != null && base !== '') setPublicAssetBase(base)
  },
  { immediate: true },
)

function syncThemeScope() {
  themeStore.setDomScope(props.embedded ? rootRef.value : null)
}

watch(
  () => props.embedded,
  () => {
    syncThemeScope()
  },
)

onMounted(() => {
  syncThemeScope()
})

onBeforeUnmount(() => {
  if (props.embedded) themeStore.setDomScope(null)
})

const title = computed(() => (props.intent === 'compress' ? '压缩' : '格式转换'))
const showIcoOptions = computed(() => format.value === 'image/x-icon')
const icoEncodeOpts = computed(() => ({
  ico: { colorDepth: icoColorDepth.value, sizes: icoSizes.value },
}))

const compressEnabled = computed(() => {
  if (!file.value) return formatSupportsCompress(format.value)
  return formatSupportsCompress(format.value) && !isCompressUnsupportedSource(file.value)
})

const unsupportedSourceLabel = computed(() => {
  if (!file.value) return ''
  return resolveInputMime(file.value) === 'image/svg+xml' ? 'SVG' : 'GIF'
})

async function runCompress(): Promise<Blob> {
  if (!file.value) throw new Error('请先选择图片')
  if (showIcoOptions.value) {
    if (!icoSizes.value.length) throw new Error(t('convert.ico.sizeRequired'))
    return convertImageBlob(file.value, format.value, quality.value, icoEncodeOpts.value)
  }
  if (!compressEnabled.value) {
    return convertImageBlob(file.value, format.value, quality.value)
  }
  const result = await compressImage({
    input: file.value,
    mime: format.value,
    method: compressMethod.value,
    quality: quality.value,
    targetBytes: targetBytesFromValue(targetValue.value, targetUnit.value),
    maxWidth: compressMethod.value === 'targetSize' ? outWidth.value || undefined : undefined,
    maxHeight: compressMethod.value === 'targetSize' ? outHeight.value || undefined : undefined,
  })
  return result.blob
}

async function setFile(next: File) {
  if (!isOpenableImageFile(next)) throw new Error('不支持的图片格式')
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  file.value = next
  const decoded = await decodeToDisplayBlob(next)
  previewUrl.value = URL.createObjectURL(decoded.blob)
  sourceWidth.value = decoded.width
  sourceHeight.value = decoded.height
  outWidth.value = decoded.width
  outHeight.value = decoded.height
  scheduleEstimate()
}

let estimateSeq = 0
let estimateTimer: ReturnType<typeof setTimeout> | null = null

async function refreshEstimate() {
  if (!file.value) {
    outSize.value = null
    return
  }
  const seq = ++estimateSeq
  try {
    const blob = await runCompress()
    if (seq !== estimateSeq) return
    outSize.value = blob.size
  } catch {
    if (seq !== estimateSeq) return
    outSize.value = null
  }
}

function scheduleEstimate() {
  if (estimateTimer) clearTimeout(estimateTimer)
  estimateTimer = setTimeout(() => {
    estimateTimer = null
    void refreshEstimate()
  }, 180)
}

watch(
  [
    format,
    quality,
    compressMethod,
    targetValue,
    targetUnit,
    outWidth,
    outHeight,
    icoColorDepth,
    icoSizes,
  ],
  () => scheduleEstimate(),
  { deep: true },
)

async function onPick(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  try {
    await setFile(f)
  } catch (err) {
    MessagePlugin.error(err instanceof Error ? err.message : '打开失败')
  }
}

async function download() {
  if (!file.value) return
  if (showIcoOptions.value && !icoSizes.value.length) {
    MessagePlugin.warning(t('convert.ico.sizeRequired'))
    return
  }
  busy.value = true
  try {
    const blob = await runCompress()
    const name = renameWithExt(file.value.name, format.value)
    downloadBlob(blob, name)
    emit('saved', { blob, name, mime: format.value })
    MessagePlugin.success('已开始下载')
  } catch (e) {
    const msg = e instanceof Error ? e.message : '转换失败'
    MessagePlugin.error(msg)
    emit('error', msg)
  } finally {
    busy.value = false
  }
}

watch(
  () => props.initialFile,
  async (v) => {
    if (!(v instanceof File)) return
    try {
      await setFile(v)
    } catch (err) {
      const msg = err instanceof Error ? err.message : '打开失败'
      MessagePlugin.error(msg)
      emit('error', msg)
    }
  },
  { immediate: true },
)

emit('ready')
</script>

<template>
  <div ref="rootRef" class="tt-page convert-page">
    <header class="head">
      <strong>{{ title }}</strong>
      <t-button v-if="embedded" size="small" variant="text" @click="emit('close')">关闭</t-button>
    </header>
    <div class="content">
      <t-upload theme="custom" :accept="OPEN_ACCEPT" :auto-upload="false" @change="() => undefined">
        <template #default>
          <label class="upload">
            <input type="file" :accept="OPEN_ACCEPT" hidden @change="onPick" />
            <div v-if="!previewUrl" class="placeholder">点击选择图片</div>
            <img v-else :src="previewUrl" alt="preview" />
          </label>
        </template>
      </t-upload>

      <t-space direction="vertical" style="width: 100%; max-width: 420px" :size="16">
        <t-radio-group v-model="format" class="format-group" variant="default-filled">
          <t-radio-button v-for="opt in EXPORT_FORMAT_OPTIONS" :key="opt.mime" :value="opt.mime">
            {{ opt.label }}
          </t-radio-button>
        </t-radio-group>

        <IcoOptionsPanel
          v-if="showIcoOptions"
          v-model:color-depth="icoColorDepth"
          v-model:sizes="icoSizes"
        />

        <CompressMethodPanel
          v-else
          v-model:method="compressMethod"
          v-model:quality="quality"
          v-model:target-value="targetValue"
          v-model:target-unit="targetUnit"
          v-model:out-width="outWidth"
          v-model:out-height="outHeight"
          v-model:lock-ratio="lockRatio"
          :enabled="compressEnabled"
          :source-width="sourceWidth"
          :source-height="sourceHeight"
        />

        <div v-if="!showIcoOptions && file && isCompressUnsupportedSource(file)" class="warn">
          当前源图为 {{ unsupportedSourceLabel }}，不支持压缩方式
        </div>

        <div class="meta">
          原始：{{ file ? formatBytes(file.size) : '—' }} · 预估：
          {{ outSize == null ? '—' : formatBytes(outSize) }}
        </div>
        <t-button theme="primary" block :loading="busy" :disabled="!file" @click="download">
          下载结果
        </t-button>
      </t-space>
    </div>
  </div>
</template>

<style scoped>
.head {
  height: var(--tt-chrome-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  border-bottom: 1px solid var(--tt-border);
  background: var(--tt-chrome-bg);
}
.content {
  flex: 1;
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 24px;
  padding: 24px;
  overflow: auto;
}
.upload {
  display: block;
  min-height: 280px;
  border: 1px dashed var(--tt-border);
  border-radius: var(--td-radius-extraLarge);
  background: var(--tt-chrome-bg);
  cursor: pointer;
  overflow: hidden;
}
.placeholder {
  height: 280px;
  display: grid;
  place-items: center;
  color: var(--tt-text-secondary);
}
img {
  width: 100%;
  height: 280px;
  object-fit: contain;
  display: block;
}
.format-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.meta,
.warn {
  color: var(--tt-text-secondary);
  font-size: 13px;
}
.warn {
  color: var(--td-warning-color-text, #e37318);
}
@media (max-width: 860px) {
  .content {
    grid-template-columns: 1fr;
  }
}
</style>
