<script setup lang="ts">
import { useAppStore } from '@/stores/app'

const store = useAppStore()
</script>

<template>
  <div class="tracking-data">
    <h3>Eye Position</h3>
    <div class="data-row">
      <span>X</span>
      <span class="data-value">{{ store.targetEye.x.toFixed(4) }}</span>
    </div>
    <div class="data-row">
      <span>Y</span>
      <span class="data-value">{{ store.targetEye.y.toFixed(4) }}</span>
    </div>
    <div class="data-row">
      <span>Z</span>
      <span class="data-value">{{ store.targetEye.z.toFixed(4) }}</span>
    </div>
  </div>
</template>

<style scoped>
.tracking-data {
  position: fixed;
  top: 208px;
  left: 16px;
  z-index: 50;
  width: 160px;
  box-sizing: border-box;
  background: var(--paper);
  border: var(--line);
  box-shadow: var(--lift);
  border-radius: var(--r-control);
  padding: 12px 14px;
  font-size: 13px;
}

.tracking-data h3 {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-soft);
  margin-bottom: 8px;
}

.data-row {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 4px;
  color: var(--ink-soft);
}

.data-value {
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 768px) {
  .tracking-data {
    display: none;
  }
}
</style>
