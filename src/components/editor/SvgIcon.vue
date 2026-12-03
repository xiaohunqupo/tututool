<script setup lang="ts">
import { computed } from 'vue'
import { toolSvgs, type ToolSvgName } from '@/components/editor/icons/ToolIcons'

const props = withDefaults(
  defineProps<{
    name: ToolSvgName
    size?: number
  }>(),
  { size: 22 },
)

const html = computed(() => toolSvgs[props.name])
</script>

<template>
  <span
    class="svg-icon"
    :style="{ width: `${size}px`, height: `${size}px` }"
    v-html="html"
    aria-hidden="true"
  />
</template>

<style scoped>
.svg-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: inherit;
  flex-shrink: 0;
}
.svg-icon :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
