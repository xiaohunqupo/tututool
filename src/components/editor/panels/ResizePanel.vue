<script setup lang="ts">
import { inject, ref, watch } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import { useWorkspaceStore } from '@/stores/workspace'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const api = inject(fabricApiKey)
const workspace = useWorkspaceStore()
const width = ref(workspace.meta?.width || 0)
const height = ref(workspace.meta?.height || 0)
const lock = ref(true)
const ratio = ref((workspace.meta?.width || 1) / (workspace.meta?.height || 1))

watch(
  () => workspace.meta,
  (meta) => {
    if (!meta) return
    width.value = meta.width
    height.value = meta.height
    ratio.value = meta.width / meta.height
  },
)

function onWidth(val: unknown) {
  const n = Number(val)
  width.value = n
  if (lock.value) height.value = Math.round(n / ratio.value)
}

function onHeight(val: unknown) {
  const n = Number(val)
  height.value = n
  if (lock.value) width.value = Math.round(n * ratio.value)
}

function apply() {
  api?.resizeImage(width.value, height.value)
}
</script>

<template>
  <div class="tt-submenu">
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">宽度 / 高度</div>
      <t-input-number v-model="width" theme="column" label="W" :min="1" @change="onWidth" />
      <t-input-number v-model="height" theme="column" label="H" :min="1" @change="onHeight" />
      <t-checkbox v-model="lock">锁定宽高比</t-checkbox>
    </div>
    <div class="tt-submenu-row">
      <SubmenuButton icon="apply" label="应用" @click="apply" />
      <SubmenuButton icon="resize" label="适应画布" @click="api?.fitToView()" />
    </div>
  </div>
</template>
