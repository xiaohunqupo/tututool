<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CompressMethodPanel from '@/components/convert/CompressMethodPanel.vue'
import IcoOptionsPanel from '@/components/convert/IcoOptionsPanel.vue'
import { useConvertStore } from '@/stores/convert'
import { useWorkspaceStore } from '@/stores/workspace'
import { useI18n } from '@/composables/useI18n'
import {
  convertImageBlob,
  downloadBlob,
  EXPORT_FORMAT_OPTIONS,
  formatBytes,
  renameWithExt,
} from '@/composables/useImageIO'
import {
  compressImage,
  formatSupportsCompress,
  isCompressUnsupportedSource,
  targetBytesFromValue,
} from '@/utils/imageCompress'
import { MessagePlugin } from 'tdesign-vue-next'

const convert = useConvertStore()
const workspace = useWorkspaceStore()
const { t } = useI18n()
const busy = ref(false)
const previewSize = ref<number | null>(null)
const sourceBlob = ref<Blob | null>(null)

const title = computed(() => (convert.intent === 'compress' ? '压缩图片' : '格式转换'))

const formatOptions = EXPORT_FORMAT_OPTIONS.map((opt) => ({
  label: opt.label,
  value: opt.mime,
}))

const showIcoOptions = computed(() => convert.format === 'image/x-icon')
const showCompressMethods = computed(() => convert.intent === 'compress' || formatSupportsCompress(convert.format))

const compressEnabled = computed(() => {
  if (!formatSupportsCompress(convert.format)) return false
  if (sourceBlob.value && isCompressUnsupportedSource(sourceBlob.value)) return false
  // Workspace objectUrl is usually a decoded raster; also check original mime.
  const srcType = (workspace.meta?.type || '').toLowerCase()
  if (srcType === 'image/gif' || srcType === 'image/apng' || srcType === 'image/svg+xml') return false
  return true
})

const encodeOpts = computed(() =>
  showIcoOptions.value ? { ico: convert.icoOptions() } : undefined,
)

async function loadSource(): Promise<Blob | null> {
  if (!workspace.objectUrl) return null
  const res = await fetch(workspace.objectUrl)
  return res.blob()
}

async function runEncode(input: Blob): Promise<Blob> {
  if (showIcoOptions.value) {
    return convertImageBlob(input, convert.format, convert.quality, encodeOpts.value)
  }
  if (compressEnabled.value && showCompressMethods.value) {
    const result = await compressImage({
      input,
      mime: convert.format,
      method: convert.compressMethod,
      quality: convert.quality,
      targetBytes: targetBytesFromValue(convert.targetValue, convert.targetUnit),
      maxWidth:
        convert.compressMethod === 'targetSize' ? convert.outWidth || undefined : undefined,
      maxHeight:
        convert.compressMethod === 'targetSize' ? convert.outHeight || undefined : undefined,
    })
    return result.blob
  }
  return convertImageBlob(input, convert.format, convert.quality, encodeOpts.value)
}

let estimateSeq = 0
let estimateTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () =>
    [
      convert.visible,
      convert.format,
      convert.quality,
      convert.compressMethod,
      convert.targetValue,
      convert.targetUnit,
      convert.outWidth,
      convert.outHeight,
      convert.icoColorDepth,
      convert.icoSizes,
      workspace.objectUrl,
    ] as const,
  () => {
    if (estimateTimer) clearTimeout(estimateTimer)
    estimateTimer = setTimeout(async () => {
      estimateTimer = null
      if (!convert.visible || !workspace.objectUrl) {
        previewSize.value = null
        sourceBlob.value = null
        return
      }
      if (showIcoOptions.value && !convert.icoSizes.length) {
        previewSize.value = null
        return
      }
      const seq = ++estimateSeq
      try {
        const blob = await loadSource()
        if (seq !== estimateSeq) return
        sourceBlob.value = blob
        if (!blob) {
          previewSize.value = null
          return
        }
        if (workspace.meta && (!convert.outWidth || !convert.outHeight)) {
          convert.resetOutputSize(workspace.meta.width, workspace.meta.height)
        }
        const out = await runEncode(blob)
        if (seq !== estimateSeq) return
        previewSize.value = out.size
      } catch {
        if (seq !== estimateSeq) return
        previewSize.value = null
      }
    }, 180)
  },
  { deep: true },
)

async function confirm() {
  if (!workspace.objectUrl || !workspace.meta) return
  if (showIcoOptions.value && !convert.icoSizes.length) {
    MessagePlugin.warning(t('convert.ico.sizeRequired'))
    return
  }
  busy.value = true
  try {
    const blob = sourceBlob.value ?? (await loadSource())
    if (!blob) throw new Error('无法读取图片')
    const out = await runEncode(blob)
    downloadBlob(out, renameWithExt(workspace.meta.name, convert.format))
    MessagePlugin.success('已开始下载')
    convert.close()
  } catch (e) {
    MessagePlugin.error(e instanceof Error ? e.message : '处理失败')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <t-dialog
    v-if="convert.visible"
    :visible="convert.visible"
    :header="title"
    width="480px"
    destroy-on-close
    :confirm-btn="{ content: '下载', loading: busy }"
    @confirm="confirm"
    @close="convert.close()"
    @update:visible="(v: boolean) => (!v ? convert.close() : null)"
  >
    <t-space direction="vertical" style="width: 100%" :size="16">
      <t-radio-group v-model="convert.format" class="format-group" variant="default-filled">
        <t-radio-button v-for="opt in formatOptions" :key="opt.value" :value="opt.value">
          {{ opt.label }}
        </t-radio-button>
      </t-radio-group>

      <CompressMethodPanel
        v-if="showCompressMethods && !showIcoOptions"
        v-model:method="convert.compressMethod"
        v-model:quality="convert.quality"
        v-model:target-value="convert.targetValue"
        v-model:target-unit="convert.targetUnit"
        v-model:out-width="convert.outWidth"
        v-model:out-height="convert.outHeight"
        v-model:lock-ratio="convert.lockRatio"
        :enabled="compressEnabled"
        :source-width="workspace.meta?.width ?? 0"
        :source-height="workspace.meta?.height ?? 0"
      />

      <IcoOptionsPanel
        v-if="showIcoOptions"
        v-model:color-depth="convert.icoColorDepth"
        v-model:sizes="convert.icoSizes"
      />

      <div class="meta">
        预估体积：{{ previewSize == null ? '计算中…' : formatBytes(previewSize) }}
      </div>
    </t-space>
  </t-dialog>
</template>

<style scoped>
.format-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.meta {
  font-size: 13px;
  color: var(--tt-text-secondary);
}
</style>
