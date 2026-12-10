<script setup lang="ts">
import { computed } from 'vue'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import ColorEyedropper from '@/components/editor/ColorEyedropper.vue'

const props = withDefaults(
  defineProps<{
    modelValue: string
    /** Tooltip on the swatch trigger. */
    tooltip?: string
    /** Show inline clear (input-style) when the field has a value. */
    clearable?: boolean
    clearTooltip?: string
    /** Override empty swatch state (e.g. text stroke width ≤ 0). */
    empty?: boolean
    /** Override displayed text (defaults to modelValue). */
    displayValue?: string
    /** Color picker fallback when modelValue is empty. */
    emptyFallback?: string
    enableAlpha?: boolean
  }>(),
  {
    clearable: false,
    emptyFallback: '#000000',
    enableAlpha: true,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  clear: []
}>()

const shown = computed(() =>
  props.displayValue !== undefined ? props.displayValue : props.modelValue,
)
const isEmpty = computed(() =>
  props.empty !== undefined ? props.empty : !props.modelValue,
)
const canClear = computed(() => props.clearable && !isEmpty.value)

function onPick(color: string) {
  emit('update:modelValue', color)
}

function onClear(e: MouseEvent) {
  e.preventDefault()
  e.stopPropagation()
  emit('clear')
  emit('update:modelValue', '')
}
</script>

<template>
  <div class="color-field">
    <div class="color-input" :class="{ 'has-clear': clearable }">
      <t-popup trigger="click" placement="bottom" attach="body" class="color-popup">
        <TtTooltip :content="tooltip" stretch>
          <button type="button" class="color-trigger">
            <i
              class="color-swatch"
              :class="{ 'is-empty': isEmpty }"
              :style="{ '--swatch-color': isEmpty ? 'transparent' : modelValue || 'transparent' }"
            />
            <span class="color-value">{{ shown }}</span>
          </button>
        </TtTooltip>
        <template #content>
          <t-color-picker-panel
            :model-value="modelValue || emptyFallback"
            format="HEX"
            :enable-alpha="enableAlpha"
            :color-modes="['monochrome']"
            :recent-colors="false"
            @change="(v: string) => onPick(v)"
          />
        </template>
      </t-popup>
      <button
        v-if="clearable"
        type="button"
        class="color-input-clear"
        :class="{ visible: canClear }"
        :disabled="!canClear"
        :aria-label="clearTooltip || tooltip"
        :title="clearTooltip || undefined"
        :tabindex="canClear ? 0 : -1"
        @click="onClear"
      >
        <SvgIcon name="cancel" :size="12" />
      </button>
    </div>
    <ColorEyedropper @pick="onPick" />
  </div>
</template>

<style scoped>
.color-field {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.color-input {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  width: 136px;
  height: 32px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-default);
  background: var(--td-bg-color-container);
  min-width: 0;
  overflow: hidden;
}
.color-input:hover {
  background: var(--td-bg-color-container-hover);
}
.color-popup {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
}
.color-input :deep(.color-popup),
.color-input :deep(.t-popup) {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  align-items: stretch;
}
.color-input :deep(.tt-tooltip-host) {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  align-items: stretch;
}
.color-input :deep(.tt-tooltip-host.stretch) {
  width: 100%;
}
.color-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 0 8px 0 6px;
  border: none;
  border-radius: 0;
  background: transparent;
  color: var(--tt-text-secondary);
  cursor: pointer;
}
.color-trigger:hover {
  color: var(--tt-text);
}
.color-swatch {
  --swatch-color: transparent;
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 3px;
  border: 1px solid color-mix(in srgb, var(--td-component-border) 80%, transparent);
  flex: 0 0 16px;
  background-color: transparent;
  background-image:
    linear-gradient(var(--swatch-color), var(--swatch-color)),
    linear-gradient(45deg, #bbb 25%, transparent 25%),
    linear-gradient(-45deg, #bbb 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #bbb 75%),
    linear-gradient(-45deg, transparent 75%, #bbb 75%);
  background-size:
    auto,
    8px 8px,
    8px 8px,
    8px 8px,
    8px 8px;
  background-position:
    0 0,
    0 0,
    0 4px,
    4px -4px,
    -4px 0;
}
.color-swatch.is-empty {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--td-error-color) 55%, transparent);
}
.color-value {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--td-font-body-small);
  text-align: left;
}
.color-input-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 100%;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  color: var(--td-text-color-placeholder);
  cursor: pointer;
  flex: 0 0 22px;
  line-height: 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease, background 0.12s ease, color 0.12s ease;
}
.color-input-clear :deep(.svg-icon) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 0;
}
.color-input-clear :deep(svg) {
  display: block;
  flex-shrink: 0;
}
.color-input-clear.visible {
  opacity: 1;
  pointer-events: auto;
}
.color-input:hover .color-input-clear.visible,
.color-input:focus-within .color-input-clear.visible {
  opacity: 1;
}
.color-input-clear:hover:not(:disabled) {
  color: var(--tt-text);
  background: var(--td-bg-color-component-hover);
}
.color-input-clear:disabled {
  opacity: 0;
  pointer-events: none;
  cursor: default;
}
</style>
