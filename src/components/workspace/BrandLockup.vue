<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@/composables/useI18n'
import iconUrl from '@/assets/brand/icon-64.png'

const { locale } = useI18n()

const brandTitle = computed(() => (locale.value === 'en' ? 'tututool' : '图图兔'))
</script>

<template>
  <div class="brand" :title="brandTitle">
    <img class="mark" :src="iconUrl" alt="" draggable="false" width="28" height="28" />
    <span class="name">{{ brandTitle }}</span>
  </div>
</template>

<style scoped>
.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  user-select: none;
  margin-right: 6px;
  height: 32px;
}
.mark {
  width: 28px;
  height: 28px;
  object-fit: contain;
  display: block;
  flex-shrink: 0;
}
.name {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--tt-text);
  line-height: 1;
  white-space: nowrap;
}
</style>
