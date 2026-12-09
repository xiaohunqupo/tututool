<script setup lang="ts">
import { computed } from 'vue'
import { toolIcons, type ToolSvgName } from '@/components/editor/icons/ToolIcons'

const props = withDefaults(
  defineProps<{
    name: ToolSvgName
    size?: number
  }>(),
  { size: 22 },
)

const def = computed(() => toolIcons[props.name])
const component = computed(() => def.value?.component)
const isLucide = computed(() => def.value?.source === 'lucide')
</script>

<template>
  <span
    class="svg-icon"
    :style="{ width: `${size}px`, height: `${size}px` }"
    aria-hidden="true"
  >
    <component
      v-if="component"
      :is="component"
      :size="isLucide ? size : `${size}px`"
      :stroke-width="isLucide ? 1.75 : undefined"
    />
  </span>
</template>

<style scoped>
.svg-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: inherit;
  flex-shrink: 0;
  line-height: 0;
}
.svg-icon :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
