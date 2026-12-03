<script setup lang="ts">
import { inject } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { fabricApiKey } from '@/composables/canvasContext'
import SubmenuButton from '@/components/editor/SubmenuButton.vue'

const editor = useEditorStore()
const api = inject(fabricApiKey)

function toggle(style: 'bold' | 'italic' | 'underline') {
  if (style === 'bold') api?.styleActiveText({ fontWeight: 'bold' })
  if (style === 'italic') api?.styleActiveText({ fontStyle: 'italic' })
  if (style === 'underline') api?.styleActiveText({ underline: true })
}

function align(value: 'left' | 'center' | 'right') {
  api?.styleActiveText({ textAlign: value })
}
</script>

<template>
  <div class="tt-submenu">
    <div class="tt-submenu-row">
      <SubmenuButton icon="text" label="添加文字" @click="api?.addText()" />
    </div>
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">样式</div>
      <div class="tt-submenu-row">
        <SubmenuButton icon="bold" label="粗体" @click="toggle('bold')" />
        <SubmenuButton icon="italic" label="斜体" @click="toggle('italic')" />
        <SubmenuButton icon="underline" label="下划线" @click="toggle('underline')" />
      </div>
    </div>
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">对齐</div>
      <div class="tt-submenu-row">
        <SubmenuButton icon="alignLeft" label="左" @click="align('left')" />
        <SubmenuButton icon="alignCenter" label="中" @click="align('center')" />
        <SubmenuButton icon="alignRight" label="右" @click="align('right')" />
      </div>
    </div>
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">颜色</div>
      <t-color-picker v-model="editor.textColor" format="HEX" :color-modes="['monochrome']" />
    </div>
    <div class="tt-range-block">
      <div class="tt-range-head">
        <span>字号</span>
        <strong>{{ editor.textSize }}</strong>
      </div>
      <t-slider v-model="editor.textSize" :min="12" :max="128" />
    </div>
  </div>
</template>
