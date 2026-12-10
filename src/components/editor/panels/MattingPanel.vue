<script setup lang="ts">
import { inject, ref } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import { fabricApiKey } from '@/composables/canvasContext'
import { useI18n } from '@/composables/useI18n'
import SvgIcon from '@/components/editor/SvgIcon.vue'
import TtTooltip from '@/components/TtTooltip.vue'
import { MATTING_ACTIONS, type MattingActionDef } from '@/utils/mattingActions'

const api = inject(fabricApiKey)
const { t } = useI18n()

const busy = ref(false)
const activeId = ref('')

async function runAction(item: MattingActionDef) {
  if (!api?.applyMatting || busy.value) return
  activeId.value = item.id
  busy.value = true
  const loading = MessagePlugin.loading({
    content: t('matting.processing'),
    duration: 0,
  })
  try {
    const ok = await api.applyMatting(item.action)
    if (!ok) MessagePlugin.error(t('matting.failed'))
  } catch {
    MessagePlugin.error(t('matting.failed'))
  } finally {
    MessagePlugin.close(loading)
    busy.value = false
  }
}
</script>

<template>
  <div class="tt-submenu matting-panel">
    <section class="tt-submenu-section matting-section">
      <div class="section-title">
        <SvgIcon name="matting" :size="18" />
        {{ t('tool.matting') }}
      </div>

      <div class="matting-group">
        <div class="layout-grid">
          <div v-for="item in MATTING_ACTIONS" :key="item.id" class="layout-cell">
            <TtTooltip stretch :content="t(item.hintKey ?? item.labelKey)">
              <button
                type="button"
                class="layout-btn"
                :class="{ active: activeId === item.id, disabled: busy }"
                :disabled="busy"
                @click="runAction(item)"
              >
                <SvgIcon :name="item.icon" :size="22" />
                <span>{{ t(item.labelKey) }}</span>
              </button>
            </TtTooltip>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.matting-panel.tt-submenu {
  flex: 1;
  min-height: 0;
  height: 100%;
  gap: var(--td-comp-margin-l);
  overflow: hidden;
}
.matting-section {
  flex: 1;
  min-height: 0;
  gap: var(--td-comp-margin-l);
  overflow: auto;
}
.section-title {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  font: var(--td-font-title-medium);
  color: var(--td-text-color-primary);
}
.matting-group {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-m);
  padding: 10px;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-secondarycontainer);
}
.layout-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--td-comp-margin-s);
}
.layout-cell {
  min-width: 0;
}
.layout-btn {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  min-height: var(--td-comp-size-xxl);
  padding: 8px 4px;
  border: 1px solid transparent;
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-container);
  color: var(--tt-text-secondary);
  font: var(--td-font-body-small);
  line-height: 1.2;
  cursor: pointer;
  overflow: hidden;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;
}
.layout-btn:hover:not(:disabled) {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 40%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 10%, var(--tt-panel-bg));
}
.layout-btn.active {
  color: var(--tt-brand);
  border-color: color-mix(in srgb, var(--tt-brand) 45%, transparent);
  background: color-mix(in srgb, var(--tt-brand) 12%, var(--tt-panel-bg));
}
.layout-btn.disabled,
.layout-btn:disabled {
  cursor: not-allowed;
  opacity: 0.45;
  color: var(--td-text-color-disabled);
}
</style>
