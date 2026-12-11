<script setup lang="ts">
import type { PdfWatermarkStyle } from '@/utils/pdfLayouts'

defineProps<{
  styleId: PdfWatermarkStyle
  active?: boolean
}>()
</script>

<template>
  <span class="icon" :class="{ active }">
    <!-- none -->
    <svg v-if="styleId === 'none'" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="4" y="4" width="24" height="24" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" />
      <path d="M8 24 L24 8" stroke="currentColor" stroke-width="1.5" />
    </svg>

    <!-- diagonal text -->
    <svg v-else-if="styleId === 'text'" viewBox="0 0 32 32" aria-hidden="true">
      <text
        x="16"
        y="18"
        text-anchor="middle"
        font-size="7"
        fill="currentColor"
        transform="rotate(-28 16 16)"
        opacity="0.9"
      >
        水印
      </text>
      <text
        x="10"
        y="26"
        text-anchor="middle"
        font-size="5"
        fill="currentColor"
        transform="rotate(-28 10 24)"
        opacity="0.45"
      >
        水印
      </text>
      <text
        x="24"
        y="10"
        text-anchor="middle"
        font-size="5"
        fill="currentColor"
        transform="rotate(-28 24 8)"
        opacity="0.45"
      >
        水印
      </text>
    </svg>

    <!-- serrated seal -->
    <svg v-else-if="styleId === 'seal'" viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M16 3.2 L17.1 5.2 L19.3 4.5 L19.5 6.8 L21.8 6.8 L21.2 9 L23.3 9.8 L22 11.7 L23.8 13.1 L21.9 14.3 L23.1 16.3 L20.9 16.7 L21.5 18.9 L19.2 18.6 L19.1 20.9 L16.9 19.9 L16 22 L15.1 19.9 L12.9 20.9 L12.8 18.6 L10.5 18.9 L11.1 16.7 L8.9 16.3 L10.1 14.3 L8.2 13.1 L10 11.7 L8.7 9.8 L10.8 9 L10.2 6.8 L12.5 6.8 L12.7 4.5 L14.9 5.2 Z"
        fill="none"
        stroke="currentColor"
        stroke-width="1.1"
        stroke-linejoin="round"
      />
      <circle cx="16" cy="16" r="7.2" fill="none" stroke="currentColor" stroke-width="1" />
      <circle cx="16" cy="16" r="5.6" fill="none" stroke="currentColor" stroke-width="0.9" />
      <path d="M10.4 13.2 H21.6 M10.4 18.8 H21.6" fill="none" stroke="currentColor" stroke-width="0.9" />
      <text x="16" y="17.2" text-anchor="middle" font-size="5.5" fill="currentColor">资料</text>
    </svg>

    <!-- arc + banner -->
    <svg v-else-if="styleId === 'badge'" viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M7.2 12.2 A9.2 9.2 0 0 1 24.8 12.2"
        fill="none"
        stroke="currentColor"
        stroke-width="1.2"
      />
      <path
        d="M8.6 12.2 A7.6 7.6 0 0 1 23.4 12.2"
        fill="none"
        stroke="currentColor"
        stroke-width="1"
      />
      <path
        d="M7.2 19.8 A9.2 9.2 0 0 0 24.8 19.8"
        fill="none"
        stroke="currentColor"
        stroke-width="1.2"
      />
      <path
        d="M8.6 19.8 A7.6 7.6 0 0 0 23.4 19.8"
        fill="none"
        stroke="currentColor"
        stroke-width="1"
      />
      <path
        d="M5.5 12.4 L26.5 12.4 L25.7 14.2 L26.6 16 L25.7 17.8 L26.5 19.6 L5.5 19.6 L6.3 17.8 L5.4 16 L6.3 14.2 Z"
        fill="none"
        stroke="currentColor"
        stroke-width="1.1"
        stroke-linejoin="round"
      />
      <text x="16" y="17.1" text-anchor="middle" font-size="5" fill="currentColor">复制</text>
    </svg>

    <!-- bracket + dashed box -->
    <svg v-else viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M6 24 V9 H26 V24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="square"
      />
      <rect
        x="8.5"
        y="11.5"
        width="15"
        height="11"
        fill="none"
        stroke="currentColor"
        stroke-width="1.1"
        stroke-dasharray="1.6 1.4"
      />
      <text x="16" y="19.2" text-anchor="middle" font-size="5.5" fill="currentColor">复制</text>
    </svg>
  </span>
</template>

<style scoped>
.icon {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  border: 1px solid var(--tt-border);
  background: var(--tt-workspace-bg);
  color: color-mix(in srgb, var(--tt-text) 70%, transparent);
  box-sizing: border-box;
}
.icon.active {
  border-color: var(--tt-brand);
  color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 12%, var(--tt-workspace-bg));
}
.icon svg {
  width: 28px;
  height: 28px;
  display: block;
}
</style>
