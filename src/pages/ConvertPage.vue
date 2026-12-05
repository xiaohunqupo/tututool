<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  convertImageBlob,
  downloadBlob,
  formatBytes,
  renameWithExt,
} from '@/composables/useImageIO'
import type { ExportFormat, ThemePreference } from '@/types'
import { useThemeStore } from '@/stores/theme'
import { MessagePlugin } from 'tdesign-vue-next'

const props = withDefaults(
  defineProps<{
    theme?: ThemePreference
    initialFile?: File | string | null
    embedded?: boolean
    intent?: 'convert' | 'compress'
  }>(),
  {
    theme: undefined,
    initialFile: null,
    embedded: false,
    intent: 'convert',
  },
)

const emit = defineEmits<{
  ready: []
  saved: [payload: { blob: Blob; name: string; mime: ExportFormat }]
  close: []
  error: [message: string]
}>()

const themeStore = useThemeStore()
const file = ref<File | null>(null)
const previewUrl = ref<string | null>(null)
const format = ref<ExportFormat>('image/jpeg')
const quality = ref(props.intent === 'compress' ? 0.7 : 0.85)
const outSize = ref<number | null>(null)
const busy = ref(false)

watch(
  () => props.theme,
  (t) => {
    if (t) themeStore.setPreference(t)
  },
  { immediate: true },
)

const title = computed(() => (props.intent === 'compress' ? '压缩' : '格式转换'))

async function setFile(next: File) {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  file.value = next
  previewUrl.value = URL.createObjectURL(next)
  await refreshEstimate()
}

async function refreshEstimate() {
  if (!file.value) {
    outSize.value = null
    return
  }
  try {
    const blob = await convertImageBlob(file.value, format.value, quality.value)
    outSize.value = blob.size
  } catch {
    outSize.value = null
  }
}

watch([format, quality], () => refreshEstimate())

async function onPick(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) await setFile(f)
}

async function download() {
  if (!file.value) return
  busy.value = true
  try {
    const blob = await convertImageBlob(file.value, format.value, quality.value)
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
    if (v instanceof File) await setFile(v)
  },
  { immediate: true },
)

emit('ready')
</script>

<template>
  <div class="tt-page convert-page">
    <header class="head">
      <strong>{{ title }}</strong>
      <t-button v-if="embedded" size="small" variant="text" @click="emit('close')">关闭</t-button>
    </header>
    <div class="content">
      <t-upload theme="custom" accept="image/*" :auto-upload="false" @change="() => undefined">
        <template #default>
          <label class="upload">
            <input type="file" accept="image/*" hidden @change="onPick" />
            <div v-if="!previewUrl" class="placeholder">点击选择图片</div>
            <img v-else :src="previewUrl" alt="preview" />
          </label>
        </template>
      </t-upload>

      <t-space direction="vertical" style="width: 100%; max-width: 420px">
        <t-radio-group v-model="format" variant="default-filled">
          <t-radio-button value="image/jpeg">JPG</t-radio-button>
          <t-radio-button value="image/png">PNG</t-radio-button>
          <t-radio-button value="image/webp">WebP</t-radio-button>
        </t-radio-group>
        <div v-if="format !== 'image/png'">
          <div class="label">质量 {{ Math.round(quality * 100) }}%</div>
          <t-slider v-model="quality" :min="0.1" :max="1" :step="0.01" />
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
.label {
  margin-bottom: 8px;
  color: var(--tt-text-secondary);
  font-size: 13px;
}
.meta {
  color: var(--tt-text-secondary);
  font-size: 13px;
}
@media (max-width: 860px) {
  .content {
    grid-template-columns: 1fr;
  }
}
</style>
