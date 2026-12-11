<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ChevronDownIcon } from 'tdesign-icons-vue-next'
import { useWorkspaceStore } from '@/stores/workspace'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    size?: 'small' | 'medium'
    /** When set, use this zoom instead of workspace / crop zoom. */
    zoom?: number
  }>(),
  {
    disabled: false,
    size: 'small',
    zoom: undefined,
  },
)

const emit = defineEmits<{
  change: [zoom: number]
  fit: []
}>()

const workspace = useWorkspaceStore()
const open = ref(false)
const drafting = ref(false)
const inputValue = ref('')
const rootRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)

const presets = [
  { label: '25%', value: 0.25 },
  { label: '50%', value: 0.5 },
  { label: '75%', value: 0.75 },
  { label: '100%', value: 1 },
  { label: '150%', value: 1.5 },
  { label: '200%', value: 2 },
  { label: '300%', value: 3 },
  { label: '400%', value: 4 },
]

const activeZoom = computed(() => {
  if (typeof props.zoom === 'number' && Number.isFinite(props.zoom)) return props.zoom
  return workspace.cropping ? workspace.cropImageZoom : workspace.zoom
})
const displayPercent = computed(() => Math.round(activeZoom.value * 100))

watch(
  activeZoom,
  () => {
    if (!drafting.value) inputValue.value = `${displayPercent.value}%`
  },
  { immediate: true },
)

function parsePercent(raw: string) {
  const cleaned = raw.trim().replace(/%/g, '')
  if (!cleaned) return null
  const n = Number(cleaned)
  if (!Number.isFinite(n)) return null
  return Math.min(800, Math.max(5, n)) / 100
}

function commitInput() {
  drafting.value = false
  const zoom = parsePercent(inputValue.value)
  if (zoom == null) {
    inputValue.value = `${displayPercent.value}%`
    return
  }
  emit('change', zoom)
  inputValue.value = `${Math.round(zoom * 100)}%`
}

function onFocus() {
  if (props.disabled) return
  drafting.value = true
  inputValue.value = String(displayPercent.value)
}

function onBlur() {
  if (open.value) return
  commitInput()
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    commitInput()
    ;(e.target as HTMLInputElement).blur()
  } else if (e.key === 'Escape') {
    drafting.value = false
    inputValue.value = `${displayPercent.value}%`
    ;(e.target as HTMLInputElement).blur()
  }
}

function pickPreset(value: number) {
  open.value = false
  drafting.value = false
  emit('change', value)
  inputValue.value = `${Math.round(value * 100)}%`
}

function pickFit() {
  open.value = false
  drafting.value = false
  emit('fit')
}

async function toggleMenu() {
  if (props.disabled) return
  open.value = !open.value
  if (open.value) {
    await nextTick()
    inputRef.value?.focus()
  }
}

function onDocPointerDown(e: PointerEvent) {
  if (!open.value || !rootRef.value) return
  if (!rootRef.value.contains(e.target as Node)) {
    open.value = false
    if (drafting.value) commitInput()
  }
}

onMounted(() => document.addEventListener('pointerdown', onDocPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointerDown))
</script>

<template>
  <div ref="rootRef" class="zoom-select" :class="[`is-${size}`, { disabled, open }]">
    <div class="field">
      <input
        ref="inputRef"
        class="input"
        :value="inputValue"
        :disabled="disabled"
        inputmode="numeric"
        aria-label="缩放比例"
        @focus="onFocus"
        @blur="onBlur"
        @keydown="onKeydown"
        @input="inputValue = ($event.target as HTMLInputElement).value"
      />
      <button
        type="button"
        class="caret"
        :disabled="disabled"
        aria-label="缩放选项"
        @mousedown.prevent
        @click="toggleMenu"
      >
        <chevron-down-icon size="14px" />
      </button>
    </div>

    <div v-if="open" class="menu" @mousedown.prevent>
      <button
        v-for="item in presets"
        :key="item.value"
        type="button"
        class="item"
        :class="{ active: Math.round(activeZoom * 100) === Math.round(item.value * 100) }"
        @click="pickPreset(item.value)"
      >
        {{ item.label }}
      </button>
      <div class="divider" />
      <button type="button" class="item" @click="pickFit">适应窗口</button>
    </div>
  </div>
</template>

<style scoped>
.zoom-select {
  position: relative;
  min-width: 78px;
}

.field {
  display: flex;
  align-items: center;
  height: 28px;
  border: 1px solid var(--tt-border);
  border-radius: var(--td-radius-default);
  background: var(--tt-chrome-bg);
  overflow: hidden;
}

.zoom-select.open .field,
.field:focus-within {
  border-color: var(--tt-brand);
}

.input {
  width: 52px;
  height: 100%;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--tt-text);
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  padding: 0 2px 0 8px;
}

.caret {
  width: 22px;
  height: 100%;
  border: 0;
  border-left: 1px solid var(--tt-border);
  background: transparent;
  color: var(--tt-text-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
}

.caret:hover:not(:disabled) {
  color: var(--tt-text);
  background: var(--td-bg-color-container-hover);
}

.menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  z-index: 20;
  min-width: 108px;
  padding: 6px;
  border-radius: var(--td-radius-large);
  border: 1px solid var(--tt-border);
  background: var(--tt-chrome-bg);
  box-shadow: 0 12px 32px color-mix(in srgb, #000 22%, transparent);
}

.item {
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--tt-text);
  text-align: left;
  padding: 7px 10px;
  border-radius: var(--td-radius-default);
  cursor: pointer;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.item:hover,
.item.active {
  background: color-mix(in srgb, var(--tt-brand) 14%, transparent);
  color: var(--tt-brand);
}

.divider {
  height: 1px;
  margin: 4px 6px;
  background: var(--tt-border);
}

.disabled {
  opacity: 0.5;
  pointer-events: none;
}

.is-medium .field {
  height: 32px;
}

.is-medium .input {
  font-size: 13px;
}
</style>
