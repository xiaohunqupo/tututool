<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useConvertStore } from '@/stores/convert'
import { useWorkspaceStore } from '@/stores/workspace'
import {
  convertImageBlob,
  downloadBlob,
  EXPORT_FORMAT_OPTIONS,
  formatBytes,
  formatSupportsQuality,
  renameWithExt,
} from '@/composables/useImageIO'
import { MessagePlugin } from 'tdesign-vue-next'

const convert = useConvertStore()
const workspace = useWorkspaceStore()
const busy = ref(false)
const previewSize = ref<number | null>(null)

const title = computed(() => (convert.intent === 'compress' ? '压缩图片' : '格式转换'))

const formatOptions = EXPORT_FORMAT_OPTIONS.map((opt) => ({
  label: opt.label,
  value: opt.mime,
}))

const showQuality = computed(() => formatSupportsQuality(convert.format))

watch(
  () => [convert.visible, convert.format, convert.quality, workspace.objectUrl],
  async () => {
    if (!convert.visible || !workspace.objectUrl) {
      previewSize.value = null
      return
    }
    try {
      const res = await fetch(workspace.objectUrl)
      const blob = await res.blob()
      const out = await convertImageBlob(blob, convert.format, convert.quality)
      previewSize.value = out.size
    } catch {
      previewSize.value = null
    }
  },
)

async function confirm() {
  if (!workspace.objectUrl || !workspace.meta) return
  busy.value = true
  try {
    const res = await fetch(workspace.objectUrl)
    const blob = await res.blob()
    const out = await convertImageBlob(blob, convert.format, convert.quality)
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
    destroy-on-close
    :confirm-btn="{ content: '下载', loading: busy }"
    @confirm="confirm"
    @close="convert.close()"
    @update:visible="(v: boolean) => (!v ? convert.close() : null)"
  >
    <t-space direction="vertical" style="width: 100%">
      <t-radio-group class="format-group" v-model="convert.format" variant="default-filled">
        <t-radio-button v-for="opt in formatOptions" :key="opt.value" :value="opt.value">
          {{ opt.label }}
        </t-radio-button>
      </t-radio-group>
      <div v-if="showQuality">
        <div class="label">质量 {{ Math.round(convert.quality * 100) }}%</div>
        <t-slider v-model="convert.quality" :min="0.1" :max="1" :step="0.01" />
      </div>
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
.label {
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--tt-text-secondary);
}
.meta {
  font-size: 13px;
  color: var(--tt-text-secondary);
}
</style>
