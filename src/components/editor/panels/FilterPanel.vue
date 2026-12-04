<script setup lang="ts">
import { inject, reactive, ref } from 'vue'
import { fabricApiKey } from '@/composables/canvasContext'

const api = inject(fabricApiKey)

const toggles = reactive<Record<string, boolean>>({
  Grayscale: false,
  Invert: false,
  Sepia: false,
})

const brightness = ref(0)
const blur = ref(0)
const noise = ref(0)
const pixel = ref(0.2)

function asNumber(value: unknown) {
  return typeof value === 'number' ? value : Number(value)
}

function onToggle(name: string, checked: unknown) {
  const on = Boolean(checked)
  toggles[name] = on
  if (on) {
    api?.applyFilter(name)
    return
  }
  api?.clearFilters()
  Object.entries(toggles).forEach(([key, enabled]) => {
    if (enabled) api?.applyFilter(key)
  })
  if (brightness.value) api?.applyFilter('Brightness', brightness.value)
  if (blur.value) api?.applyFilter('Blur', blur.value)
  if (noise.value) api?.applyFilter('Noise', noise.value)
  if (pixel.value) api?.applyFilter('Pixelate', pixel.value)
}

function clearAll() {
  Object.keys(toggles).forEach((k) => {
    toggles[k] = false
  })
  brightness.value = 0
  blur.value = 0
  noise.value = 0
  pixel.value = 0.2
  api?.clearFilters()
}
</script>

<template>
  <div class="tt-submenu">
    <div class="tt-submenu-section">
      <div class="tt-submenu-label">基础滤镜</div>
      <t-list size="small">
        <t-list-item>
          灰度 Grayscale
          <template #action>
            <t-switch :value="toggles.Grayscale" @change="(v) => onToggle('Grayscale', v)" />
          </template>
        </t-list-item>
        <t-list-item>
          反相 Invert
          <template #action>
            <t-switch :value="toggles.Invert" @change="(v) => onToggle('Invert', v)" />
          </template>
        </t-list-item>
        <t-list-item>
          棕褐 Sepia
          <template #action>
            <t-switch :value="toggles.Sepia" @change="(v) => onToggle('Sepia', v)" />
          </template>
        </t-list-item>
      </t-list>
    </div>

    <div class="tt-range-block">
      <div class="tt-range-head"><span>亮度</span><strong>{{ brightness.toFixed(2) }}</strong></div>
      <t-slider
        v-model="brightness"
        :min="-1"
        :max="1"
        :step="0.01"
        @change="(v) => api?.applyFilter('Brightness', asNumber(v))"
      />
    </div>
    <div class="tt-range-block">
      <div class="tt-range-head"><span>模糊</span><strong>{{ blur.toFixed(2) }}</strong></div>
      <t-slider
        v-model="blur"
        :min="0"
        :max="1"
        :step="0.01"
        @change="(v) => api?.applyFilter('Blur', asNumber(v))"
      />
    </div>
    <div class="tt-range-block">
      <div class="tt-range-head"><span>噪点</span><strong>{{ noise.toFixed(2) }}</strong></div>
      <t-slider
        v-model="noise"
        :min="0"
        :max="1"
        :step="0.01"
        @change="(v) => api?.applyFilter('Noise', asNumber(v))"
      />
    </div>
    <div class="tt-range-block">
      <div class="tt-range-head"><span>像素化</span><strong>{{ pixel.toFixed(2) }}</strong></div>
      <t-slider
        v-model="pixel"
        :min="0.05"
        :max="1"
        :step="0.01"
        @change="(v) => api?.applyFilter('Pixelate', asNumber(v))"
      />
    </div>

    <t-button block theme="danger" variant="outline" @click="clearAll">清除全部滤镜</t-button>
  </div>
</template>
