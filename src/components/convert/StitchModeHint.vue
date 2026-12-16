<script setup lang="ts">
defineProps<{
  mode: 'template' | 'free'
}>()
</script>

<template>
  <svg
    class="hint-art"
    viewBox="0 0 120 72"
    width="120"
    height="72"
    aria-hidden="true"
  >
    <rect
      x="10"
      y="8"
      width="100"
      height="56"
      rx="4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      opacity="0.85"
    />
    <template v-if="mode === 'template'">
      <rect x="18" y="16" width="38" height="40" rx="2" fill="currentColor" opacity="0.2" />
      <rect x="64" y="16" width="38" height="40" rx="2" fill="currentColor" opacity="0.2" />
      <line
        x1="60"
        y1="14"
        x2="60"
        y2="58"
        stroke="currentColor"
        stroke-width="1"
        stroke-dasharray="2 2"
        opacity="0.55"
      />
    </template>
    <template v-else>
      <rect
        x="22"
        y="18"
        width="36"
        height="28"
        rx="2"
        transform="rotate(-8 40 32)"
        fill="currentColor"
        opacity="0.22"
        stroke="currentColor"
        stroke-width="1"
      />
      <rect
        x="58"
        y="26"
        width="40"
        height="30"
        rx="2"
        transform="rotate(12 78 41)"
        fill="currentColor"
        opacity="0.18"
        stroke="currentColor"
        stroke-width="1"
      />
      <circle cx="96" cy="20" r="3" fill="currentColor" opacity="0.45" />
    </template>
  </svg>
</template>

<style scoped>
.hint-art {
  display: block;
  color: var(--td-text-color-primary, #fff);
}
</style>
