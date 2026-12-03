<script setup lang="ts">
import { inject } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { fabricApiKey } from '@/composables/canvasContext'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const editor = useEditorStore()
const api = inject(fabricApiKey)
</script>

<template>
  <div class="tt-submenu">
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">形状</div>
      <div class="tt-submenu-row">
        <SubmenuButton
          icon="rect"
          label="矩形"
          :active="editor.shapeType === 'rect'"
          @click="editor.shapeType = 'rect'"
        />
        <SubmenuButton
          icon="circle"
          label="圆形"
          :active="editor.shapeType === 'circle'"
          @click="editor.shapeType = 'circle'"
        />
        <SubmenuButton
          icon="triangle"
          label="三角"
          :active="editor.shapeType === 'triangle'"
          @click="editor.shapeType = 'triangle'"
        />
      </div>
    </div>
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">填充</div>
      <t-color-picker v-model="editor.shapeFill" format="HEX" :color-modes="['monochrome']" />
    </div>
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">描边</div>
      <t-color-picker v-model="editor.shapeStroke" format="HEX" :color-modes="['monochrome']" />
    </div>
    <div class="tt-range-block">
      <div class="tt-range-head">
        <span>描边宽度</span>
        <strong>{{ editor.shapeStrokeWidth }}</strong>
      </div>
      <t-slider v-model="editor.shapeStrokeWidth" :min="0" :max="20" />
    </div>
    <div class="tt-submenu-row">
      <SubmenuButton icon="apply" label="添加形状" @click="api?.addShape()" />
    </div>
  </div>
</template>
