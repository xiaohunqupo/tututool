<script setup lang="ts">
import { inject, ref } from 'vue'
import { FabricImage } from 'fabric'
import { fabricApiKey } from '@/composables/canvasContext'
import { useWorkspaceStore } from '@/stores/workspace'
import { decodeToDisplayBlob, OPEN_ACCEPT } from '@/composables/useImageIO'
import { MessagePlugin } from 'tdesign-vue-next'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const api = inject(fabricApiKey)
const workspace = useWorkspaceStore()
const input = ref<HTMLInputElement | null>(null)

function pick() {
  input.value?.click()
}

async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file || !api?.canvas.value) return
  try {
    const decoded = await decodeToDisplayBlob(file)
    const url = URL.createObjectURL(decoded.blob)
    const img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' })
    img.set({
      left: api.canvas.value.getWidth() / 2,
      top: api.canvas.value.getHeight() / 2,
      originX: 'center',
      originY: 'center',
      opacity: 0.7,
    })
    img.scaleToWidth(Math.min(240, api.canvas.value.getWidth() * 0.4))
    api.canvas.value.add(img)
    api.canvas.value.setActiveObject(img)
    api.canvas.value.requestRenderAll()
    api.history.push()
    workspace.markDirty()
    URL.revokeObjectURL(url)
  } catch {
    MessagePlugin.error('遮罩图片加载失败')
  } finally {
    ;(e.target as HTMLInputElement).value = ''
  }
}
</script>

<template>
  <div class="tt-submenu">
    <p class="hint">加载遮罩/叠加图，可在画布上拖动、缩放与旋转。</p>
    <div class="tt-submenu-row">
      <SubmenuButton icon="mask" label="加载遮罩" @click="pick" />
    </div>
    <input ref="input" type="file" :accept="OPEN_ACCEPT" hidden @change="onFile" />
  </div>
</template>

<style scoped>
.hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--tt-text-secondary);
}
</style>
