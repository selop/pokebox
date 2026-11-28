<script setup lang="ts">
import { useAppStore } from '@/stores/app'
import { perfTracker } from '@/utils/perfTracker'

const store = useAppStore()
const m = perfTracker.metrics
</script>

<template>
  <Transition name="perf-fade">
    <div v-if="store.isPerfOverlayOpen" class="perf-overlay">
      <div class="perf-section">
        <div class="perf-label">FRAME</div>
        <div class="perf-row">
          <span class="perf-key">FPS</span>
          <span class="perf-val">{{ m.fps.toFixed(1) }}</span>
        </div>
        <div class="perf-row">
          <span class="perf-key">Frame</span>
          <span class="perf-val">{{ m.frameTime.toFixed(2) }} ms</span>
        </div>
      </div>

      <div class="perf-section">
        <div class="perf-label">NAVIGATION</div>
        <div class="perf-row">
          <span class="perf-key">Load</span>
          <span class="perf-val">{{ m.assetLoadTime.toFixed(1) }} ms</span>
        </div>
        <div class="perf-row">
          <span class="perf-key">Rebuild</span>
          <span class="perf-val">{{ m.sceneRebuildTime.toFixed(1) }} ms</span>
        </div>
        <div class="perf-row">
          <span class="perf-key">Total</span>
          <span class="perf-val">{{ m.totalNavigationTime.toFixed(1) }} ms</span>
        </div>
      </div>

      <div class="perf-section">
        <div class="perf-label">WEBGL</div>
        <div class="perf-row">
          <span class="perf-key">Draw calls</span>
          <span class="perf-val">{{ m.drawCalls }}</span>
        </div>
        <div class="perf-row">
          <span class="perf-key">Triangles</span>
          <span class="perf-val">{{ m.triangles.toLocaleString() }}</span>
        </div>
        <div class="perf-row">
          <span class="perf-key">Textures</span>
          <span class="perf-val">{{ m.textures }}</span>
        </div>
        <div class="perf-row">
          <span class="perf-key">Geometries</span>
          <span class="perf-val">{{ m.geometries }}</span>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.perf-overlay {
  position: fixed;
  bottom: 16px;
  right: 16px;
  z-index: 60;
  background: var(--paper);
  border: var(--line);
  box-shadow: var(--lift);
  border-radius: var(--r-control);
  padding: 10px 14px;
  font-family: var(--font);
  font-size: 13px;
  color: var(--ink-soft);
  min-width: 220px;
  pointer-events: none;
}

.perf-section {
  margin-bottom: 6px;
}

.perf-section:last-child {
  margin-bottom: 0;
}

.perf-label {
  color: var(--blue);
  font-size: 12px;
  letter-spacing: 0.08em;
  margin-bottom: 2px;
}

.perf-row {
  display: flex;
  justify-content: space-between;
  line-height: 1.5;
}

.perf-key {
  color: var(--ink-soft);
}

.perf-val {
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.perf-fade-enter-active,
.perf-fade-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.perf-fade-enter-from,
.perf-fade-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

@media (max-width: 768px) {
  .perf-overlay {
    bottom: auto;
    top: 120px;
    right: 12px;
  }
}
</style>
