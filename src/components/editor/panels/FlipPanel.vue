<script setup lang="ts">
import { inject } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const api = inject(fabricApiKey)
</script>

<template>
  <div class="tt-submenu">
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">翻转方向</div>
      <div class="tt-submenu-row">
        <SubmenuButton icon="flipX" label="Flip X" @click="api?.flip('x')" />
        <SubmenuButton icon="flipY" label="Flip Y" @click="api?.flip('y')" />
      </div>
    </div>
  </div>
</template>
