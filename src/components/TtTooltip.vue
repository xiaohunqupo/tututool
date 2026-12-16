<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useSlots } from 'vue'

const props = withDefaults(
  defineProps<{
    /** Tooltip body; empty/undefined disables the tooltip unless #content is used. */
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

const slots = useSlots()
const hasTip = computed(() => Boolean(props.content) || Boolean(slots.content))

/**
 * Host-driven visibility: leave the button → close immediately.
 * Do not rely on TDesign popup hover (it keeps the tip open while the
 * cursor overlaps / enters the overlay, so users can still select tip text).
 *
 * Wheel/scroll: hide immediately and block re-open until the pointer leaves
 * and enters again — avoids tips dragging off-screen and growing page scrollbars.
 */
const visible = ref(false)
let showTimer: ReturnType<typeof setTimeout> | null = null
let scrollSuppressed = false
const SHOW_DELAY_MS = 80

function clearShowTimer() {
  if (showTimer == null) return
  clearTimeout(showTimer)
  showTimer = null
}

function hideNow() {
  clearShowTimer()
  visible.value = false
}

function hideForScroll() {
  if (!visible.value && showTimer == null && !scrollSuppressed) return
  scrollSuppressed = true
  hideNow()
}

function onHostEnter() {
  if (scrollSuppressed) return
  clearShowTimer()
  showTimer = setTimeout(() => {
    if (scrollSuppressed) {
      showTimer = null
      return
    }
    visible.value = true
    showTimer = null
  }, SHOW_DELAY_MS)
}

function onHostLeave() {
  scrollSuppressed = false
  hideNow()
}

onMounted(() => {
  window.addEventListener('wheel', hideForScroll, { capture: true, passive: true })
  window.addEventListener('scroll', hideForScroll, { capture: true, passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('wheel', hideForScroll, true)
  window.removeEventListener('scroll', hideForScroll, true)
  hideNow()
  scrollSuppressed = false
})
</script>

<template>
  <t-tooltip
    v-if="hasTip"
    v-model:visible="visible"
    :placement="placement"
    :delay="0"
    destroy-on-close
    overlay-class-name="tt-tooltip-overlay"
  >
    <template #content>
      <slot name="content">
        <div class="tt-hint">{{ content }}</div>
      </slot>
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
.tt-tooltip-overlay .t-popup__content {
  max-width: none;
}
</style>
