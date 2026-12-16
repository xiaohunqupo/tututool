<script setup lang="ts">
defineProps<{
  mode: 'match' | 'free' | 'internal' | 'size'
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
    <!-- Crop frame -->
    <rect
      x="34"
      y="14"
      width="52"
      height="44"
      rx="2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      opacity="0.9"
    />
    <!-- Image (tilted) — geometry differs by mode -->
    <g v-if="mode === 'match'">
      <!-- Cover: image larger, clipped look -->
      <rect
        x="28"
        y="10"
        width="64"
        height="52"
        rx="2"
        transform="rotate(18 60 36)"
        fill="currentColor"
        opacity="0.18"
        stroke="currentColor"
        stroke-width="1.25"
      />
    </g>
    <g v-else-if="mode === 'free'">
      <!-- Free: same size, just rotated, may overhang -->
      <rect
        x="38"
        y="18"
        width="44"
        height="36"
        rx="2"
        transform="rotate(22 60 36)"
        fill="currentColor"
        opacity="0.18"
        stroke="currentColor"
        stroke-width="1.25"
      />
    </g>
    <g v-else-if="mode === 'internal'">
      <!-- Internal: image shrunk to fit inside -->
      <rect
        x="44"
        y="22"
        width="32"
        height="28"
        rx="2"
        transform="rotate(20 60 36)"
        fill="currentColor"
        opacity="0.18"
        stroke="currentColor"
        stroke-width="1.25"
      />
    </g>
    <g v-else>
      <!-- Size: frame expands (dashed outer) to contain image -->
      <rect
        x="22"
        y="8"
        width="76"
        height="56"
        rx="2"
        fill="none"
        stroke="currentColor"
        stroke-width="1.25"
        stroke-dasharray="3 2"
        opacity="0.55"
      />
      <rect
        x="38"
        y="18"
        width="44"
        height="36"
        rx="2"
        transform="rotate(20 60 36)"
        fill="currentColor"
        opacity="0.18"
        stroke="currentColor"
        stroke-width="1.25"
      />
    </g>
  </svg>
</template>

<style scoped>
.hint-art {
  display: block;
  color: var(--td-text-color-primary, #fff);
}
</style>
