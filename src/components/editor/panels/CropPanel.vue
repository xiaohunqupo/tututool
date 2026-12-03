<script setup lang="ts">
import { inject, onMounted, onBeforeUnmount } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const api = inject(fabricApiKey)

onMounted(() => api?.startCrop())
onBeforeUnmount(() => api?.cancelCrop())
</script>

<template>
  <div class="tt-submenu">
    <p class="hint">拖动蓝色选区，确认后裁剪图片（对齐 tui Crop）。</p>
    <div class="tt-submenu-row">
      <SubmenuButton icon="apply" label="应用" @click="api?.applyCrop()" />
      <SubmenuButton icon="crop" label="重置选区" @click="api?.startCrop()" />
      <SubmenuButton icon="cancel" label="取消" @click="api?.cancelCrop()" />
    </div>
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
