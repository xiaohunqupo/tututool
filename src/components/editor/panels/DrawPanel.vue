<script setup lang="ts">
import { useEditorStore } from '@/stores/editor'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const editor = useEditorStore()
</script>

<template>
  <div class="tt-submenu">
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">画笔类型</div>
      <div class="tt-submenu-row">
        <SubmenuButton
          icon="freeDraw"
          label="自由"
          :active="editor.drawMode === 'free'"
          @click="editor.drawMode = 'free'"
        />
        <SubmenuButton
          icon="line"
          label="直线"
          :active="editor.drawMode === 'line'"
          @click="editor.drawMode = 'line'"
        />
      </div>
    </div>
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">颜色</div>
      <t-color-picker
        v-model="editor.brushColor"
        format="HEX"
        :color-modes="['monochrome']"
        :swatch-colors="['#e34d59', '#ed7b2f', '#00a870', '#0052d9', '#ffffff', '#000000']"
      />
    </div>
    <div class="tt-range-block">
      <div class="tt-range-head">
        <span>线宽</span>
        <strong>{{ editor.brushWidth }}</strong>
      </div>
      <t-slider v-model="editor.brushWidth" :min="1" :max="40" />
    </div>
  </div>
</template>
