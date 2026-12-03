<script setup lang="ts">
import { inject } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { fabricApiKey } from '@/composables/canvasContext'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const editor = useEditorStore()
const api = inject(fabricApiKey)

const icons = [
  { kind: 'star' as const, icon: 'star' as const, label: '星星' },
  { kind: 'heart' as const, icon: 'heart' as const, label: '爱心' },
  { kind: 'location' as const, icon: 'location' as const, label: '定位' },
  { kind: 'arrow' as const, icon: 'arrow' as const, label: '箭头' },
  { kind: 'polygon' as const, icon: 'icon' as const, label: '多边形' },
]
</script>

<template>
  <div class="tt-submenu">
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">图标素材</div>
      <div class="tt-submenu-grid">
        <SubmenuButton
          v-for="item in icons"
          :key="item.kind"
          :icon="item.icon"
          :label="item.label"
          @click="api?.addIcon(item.kind)"
        />
      </div>
    </div>
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">颜色</div>
      <t-color-picker v-model="editor.shapeFill" format="HEX" :color-modes="['monochrome']" />
    </div>
  </div>
</template>
