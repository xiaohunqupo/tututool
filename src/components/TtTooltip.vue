<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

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

/**
 * Host-driven visibility: leave the button → close immediately.
 * Do not rely on TDesign popup hover (it keeps the tip open while the
 * cursor overlaps / enters the overlay, so users can still select tip text).
 */
const visible = ref(false)
let showTimer: ReturnType<typeof setTimeout> | null = null
const SHOW_DELAY_MS = 80

function clearShowTimer() {
  if (showTimer == null) return
  clearTimeout(showTimer)
  showTimer = null
}

function onHostEnter() {
  clearShowTimer()
  showTimer = setTimeout(() => {
    visible.value = true
    showTimer = null
  }, SHOW_DELAY_MS)
}

function onHostLeave() {
  clearShowTimer()
  visible.value = false
}

onBeforeUnmount(() => {
  clearShowTimer()
  visible.value = false
})
</script>

<template>
  <t-tooltip
    v-if="content"
    v-model:visible="visible"
    :placement="placement"
    :delay="[0, 0]"
    destroy-on-close
    overlay-class-name="tt-tooltip-overlay"
  >
    <template #content>
      <div class="tt-hint">{{ content }}</div>
    </template>
    <div
      class="tt-tooltip-host"
      :class="{ stretch }"
      @mouseenter="onHostEnter"
      @mouseleave="onHostLeave"
    >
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

<!-- Teleported overlay — must not be scoped. -->
<style>
.tt-tooltip-overlay {
  pointer-events: none !important;
  user-select: none;
}
</style>
