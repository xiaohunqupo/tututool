<script setup lang="ts">
import type { PdfWatermarkStyle } from '@/utils/pdfLayouts'

withDefaults(
  defineProps<{
    styleId: PdfWatermarkStyle
    active?: boolean
    /** Tip preview uses a larger glyph. */
    large?: boolean
  }>(),
  { large: false },
)
</script>

<template>
  <span class="icon" :class="{ active, large }">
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

    <!-- serrated seal — geometrically centered on 16,16 -->
    <svg v-else-if="styleId === 'seal'" viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M16 4 L17.99 6 L20.59 4.91 L21.67 7.52 L24.49 7.51 L24.48 10.33 L27.09 11.41 L26 14.01 L28 16 L26 17.99 L27.09 20.59 L24.48 21.67 L24.49 24.49 L21.67 24.48 L20.59 27.09 L17.99 26 L16 28 L14.01 26 L11.41 27.09 L10.33 24.48 L7.51 24.49 L7.52 21.67 L4.91 20.59 L6 17.99 L4 16 L6 14.01 L4.91 11.41 L7.52 10.33 L7.51 7.51 L10.33 7.52 L11.41 4.91 L14.01 6 Z"
        fill="none"
        stroke="currentColor"
        stroke-width="1.1"
        stroke-linejoin="round"
      />
      <circle cx="16" cy="16" r="7.2" fill="none" stroke="currentColor" stroke-width="1" />
      <circle cx="16" cy="16" r="5.6" fill="none" stroke="currentColor" stroke-width="0.9" />
      <path d="M10.4 13.2 H21.6 M10.4 18.8 H21.6" fill="none" stroke="currentColor" stroke-width="0.9" />
      <text
        x="16"
        y="16"
        text-anchor="middle"
        dominant-baseline="central"
        font-size="5.5"
        fill="currentColor"
      >
        资料
      </text>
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
      <text
        x="16"
        y="16"
        text-anchor="middle"
        dominant-baseline="central"
        font-size="5"
        fill="currentColor"
      >
        复制
      </text>
    </svg>

    <!-- solid outer frame + dashed inner box -->
    <svg v-else viewBox="0 0 32 32" aria-hidden="true">
      <rect
        x="6"
        y="8"
        width="20"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="miter"
      />
      <rect
        x="8.5"
        y="10.5"
        width="15"
        height="11"
        fill="none"
        stroke="currentColor"
        stroke-width="1.1"
        stroke-dasharray="1.6 1.4"
      />
      <text
        x="16"
        y="16"
        text-anchor="middle"
        dominant-baseline="central"
        font-size="5.5"
        fill="currentColor"
      >
        复制
      </text>
    </svg>
  </span>
</template>

<style scoped>
.icon {
  width: 48px;
  height: 48px;
  display: inline-grid;
  place-items: center;
  border-radius: 8px;
  border: 1px solid var(--tt-border);
  background: var(--tt-workspace-bg);
  color: color-mix(in srgb, var(--tt-text) 70%, transparent);
  box-sizing: border-box;
  line-height: 0;
}
.icon.active {
  border-color: var(--tt-brand);
  color: var(--tt-brand);
  background: color-mix(in srgb, var(--tt-brand) 12%, var(--tt-workspace-bg));
}
.icon svg {
  width: 34px;
  height: 34px;
  display: block;
  overflow: visible;
}
.icon.large {
  width: 72px;
  height: 72px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
}
.icon.large svg {
  width: 72px;
  height: 72px;
}
</style>
