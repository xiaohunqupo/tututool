<script setup lang="ts">
import type { PdfLayoutId } from '@/utils/pdfLayouts'
import { PDF_LAYOUTS } from '@/utils/pdfLayouts'

const props = defineProps<{
  layout: PdfLayoutId
  active?: boolean
}>()

const def = PDF_LAYOUTS.find((item) => item.id === props.layout) ?? PDF_LAYOUTS[0]
const cells = Array.from({ length: def.cols * def.rows }, (_, i) => i)
</script>

<template>
  <span
    class="icon"
    :class="{ active }"
    :style="{
      gridTemplateColumns: `repeat(${def.cols}, 1fr)`,
      gridTemplateRows: `repeat(${def.rows}, 1fr)`,
    }"
  >
    <span v-for="cell in cells" :key="cell" class="cell" />
  </span>
</template>

<style scoped>
.icon {
  width: 36px;
  height: 36px;
  display: grid;
  gap: 2px;
  padding: 4px;
  border-radius: 6px;
  border: 1px solid var(--tt-border);
  background: var(--tt-workspace-bg);
  box-sizing: border-box;
}
.icon.active {
  border-color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 12%, var(--tt-workspace-bg));
}
.cell {
  border-radius: 2px;
  background: color-mix(in srgb, var(--tt-text) 55%, transparent);
}
.icon.active .cell {
  background: var(--tt-brand);
}
</style>
