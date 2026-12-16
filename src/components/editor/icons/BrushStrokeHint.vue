<script setup lang="ts">
import type { AnnotateLayout } from '@/types'

defineProps<{
  kind: AnnotateLayout
}>()

/** Shared S-curve for stroke samples. */
const STROKE = 'M8 36 C28 8, 44 56, 64 28 S100 8, 112 24'
</script>

<template>
  <svg
    class="hint-art"
    viewBox="0 0 120 48"
    width="120"
    height="48"
    aria-hidden="true"
  >
    <!-- Freehand / default solid -->
    <path
      v-if="kind === 'free'"
      :d="STROKE"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />

    <!-- Pen: tapered calligraphy ribbon -->
    <path
      v-else-if="kind === 'brushPen'"
      d="M8 34 C22 14, 36 40, 52 22 C60 14, 68 18, 76 28 C86 40, 98 18, 112 22 L110 26 C98 22, 88 40, 76 30 C68 22, 60 18, 52 26 C38 42, 24 18, 10 36 Z"
      fill="currentColor"
      opacity="0.92"
    />

    <!-- Ink: soft thick–thin brush -->
    <g v-else-if="kind === 'brushInk'">
      <path
        d="M10 32 C26 10, 40 46, 58 24 C70 10, 84 18, 96 30 C104 38, 110 28, 114 22"
        fill="none"
        stroke="currentColor"
        stroke-width="7"
        stroke-linecap="round"
        opacity="0.22"
      />
      <path
        d="M10 32 C26 10, 40 46, 58 24 C70 10, 84 18, 96 30 C104 38, 110 28, 114 22"
        fill="none"
        stroke="currentColor"
        stroke-width="3.2"
        stroke-linecap="round"
        opacity="0.9"
      />
    </g>

    <!-- Pencil: thin sketchy double stroke -->
    <g v-else-if="kind === 'brushPencil'">
      <path
        :d="STROKE"
        fill="none"
        stroke="currentColor"
        stroke-width="1.2"
        stroke-linecap="round"
        opacity="0.55"
      />
      <path
        d="M9 35 C29 10, 45 54, 65 30 S99 10, 111 25"
        fill="none"
        stroke="currentColor"
        stroke-width="0.9"
        stroke-linecap="round"
        opacity="0.35"
      />
    </g>

    <!-- Marker: flat highlighter band -->
    <path
      v-else-if="kind === 'brushMarker'"
      :d="STROKE"
      fill="none"
      stroke="currentColor"
      stroke-width="10"
      stroke-linecap="butt"
      stroke-linejoin="round"
      opacity="0.45"
    />

    <!-- Oil: chunky irregular body -->
    <g v-else-if="kind === 'brushOil'">
      <path
        d="M8 34 C20 16, 34 44, 50 26 C58 16, 66 20, 74 30 C84 42, 96 16, 112 24 L109 30 C96 24, 86 44, 74 34 C66 26, 58 22, 50 30 C36 46, 22 22, 10 36 Z"
        fill="currentColor"
        opacity="0.88"
      />
      <circle cx="34" cy="28" r="2.2" fill="currentColor" opacity="0.35" />
      <circle cx="72" cy="26" r="1.8" fill="currentColor" opacity="0.3" />
      <circle cx="92" cy="24" r="2.4" fill="currentColor" opacity="0.25" />
    </g>

    <!-- Watercolor: soft layered washes -->
    <g v-else-if="kind === 'brushWater'">
      <path
        :d="STROKE"
        fill="none"
        stroke="currentColor"
        stroke-width="12"
        stroke-linecap="round"
        opacity="0.14"
      />
      <path
        :d="STROKE"
        fill="none"
        stroke="currentColor"
        stroke-width="7"
        stroke-linecap="round"
        opacity="0.22"
      />
      <path
        d="M14 30 C30 14, 46 42, 66 26 S100 14, 110 26"
        fill="none"
        stroke="currentColor"
        stroke-width="4"
        stroke-linecap="round"
        opacity="0.4"
      />
    </g>

    <!-- Airbrush: soft spray dots along path -->
    <g v-else-if="kind === 'brushAir'">
      <path
        :d="STROKE"
        fill="none"
        stroke="currentColor"
        stroke-width="8"
        stroke-linecap="round"
        opacity="0.12"
      />
      <circle cx="16" cy="30" r="2.4" fill="currentColor" opacity="0.35" />
      <circle cx="28" cy="18" r="1.6" fill="currentColor" opacity="0.28" />
      <circle cx="36" cy="34" r="2.8" fill="currentColor" opacity="0.32" />
      <circle cx="48" cy="22" r="1.8" fill="currentColor" opacity="0.4" />
      <circle cx="58" cy="30" r="3" fill="currentColor" opacity="0.3" />
      <circle cx="70" cy="20" r="2" fill="currentColor" opacity="0.36" />
      <circle cx="82" cy="28" r="2.6" fill="currentColor" opacity="0.28" />
      <circle cx="94" cy="18" r="1.7" fill="currentColor" opacity="0.34" />
      <circle cx="104" cy="24" r="2.2" fill="currentColor" opacity="0.3" />
      <circle cx="42" cy="28" r="1.2" fill="currentColor" opacity="0.22" />
      <circle cx="76" cy="32" r="1.4" fill="currentColor" opacity="0.2" />
    </g>

    <!-- Fallback -->
    <path
      v-else
      :d="STROKE"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
    />
  </svg>
</template>

<style scoped>
.hint-art {
  display: block;
  color: var(--td-text-color-primary, #fff);
}
</style>
