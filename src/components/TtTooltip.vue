<script setup lang="ts">
withDefaults(
  defineProps<{
    /** Tooltip body; empty/undefined disables the tooltip. */
    content?: string
    placement?: 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right'
    /** Fill parent width (grid cells, full-row buttons). */
    stretch?: boolean
  }>(),
  {
    placement: 'top',
    stretch: false,
  },
)
</script>

<template>
  <t-tooltip v-if="content" :placement="placement">
    <template #content>
      <div class="tt-hint">{{ content }}</div>
    </template>
    <div class="tt-tooltip-host" :class="{ stretch }">
      <slot />
    </div>
  </t-tooltip>
  <slot v-else />
</template>

<style scoped>
.tt-hint {
  max-width: 240px;
  white-space: pre-line;
  line-height: 1.45;
  text-align: left;
}
.tt-tooltip-host.stretch {
  width: 100%;
}
.tt-tooltip-host.stretch :deep(button),
.tt-tooltip-host.stretch :deep(.t-button) {
  width: 100%;
}
</style>
