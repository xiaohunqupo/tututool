<script setup lang="ts">
import { inject, ref } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const api = inject(fabricApiKey)
const angle = ref(0)

function onChange(val: unknown) {
  const n = Number(val)
  angle.value = n
  api?.setAngle(n)
}

function nudge(delta: number) {
  angle.value = Math.max(-180, Math.min(180, angle.value + delta))
  api?.setAngle(angle.value)
}
</script>

<template>
  <div class="tt-submenu">
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">快捷旋转</div>
      <div class="tt-submenu-row">
        <SubmenuButton icon="rotateLeft" label="-90°" @click="api?.rotateBy(-90)" />
        <SubmenuButton icon="rotateRight" label="+90°" @click="api?.rotateBy(90)" />
        <SubmenuButton icon="rotateLeft" label="-30°" @click="nudge(-30)" />
        <SubmenuButton icon="rotateRight" label="+30°" @click="nudge(30)" />
      </div>
    </div>
    <div class="tt-range-block">
      <div class="tt-range-head">
        <span>角度</span>
        <strong>{{ angle }}°</strong>
      </div>
      <t-slider v-model="angle" :min="-180" :max="180" @change="onChange" />
    </div>
  </div>
</template>
