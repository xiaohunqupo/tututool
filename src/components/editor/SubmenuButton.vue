<script setup lang="ts">
import SvgIcon from '@/components/editor/SvgIcon.vue'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'

withDefaults(
  defineProps<{
    label: string
    icon?: ToolSvgName
    active?: boolean
    disabled?: boolean
  }>(),
  { icon: undefined, active: false, disabled: false },
)

defineEmits<{ click: [] }>()
</script>

<template>
  <button
    type="button"
    class="sub-btn"
    :class="{ active, disabled }"
    :disabled="disabled"
    @click="$emit('click')"
  >
    <SvgIcon v-if="icon" :name="icon" :size="30" />
    <span class="label">{{ label }}</span>
  </button>
</template>

<style scoped>
.sub-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 72px;
  min-height: 72px;
  padding: 10px 8px;
  border: 1px solid transparent;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
  color: var(--tt-text-secondary);
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease,
    transform 0.15s ease;
}
.sub-btn:hover:not(.disabled) {
  color: var(--tt-text);
  background: var(--td-bg-color-container-hover);
}
.sub-btn.active {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 45%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 12%, var(--tt-panel-bg));
}
.sub-btn.disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.label {
  font: var(--td-font-body-medium);
  line-height: 1.2;
}
</style>
