<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '@/stores/app'
import type { TrackingError } from '@/types'

// Shows which input drives the parallax right now, and any camera or motion
// error. While tracking is off it doubles as the way back to the prompt card.

const store = useAppStore()

const ERROR_LABELS: Record<TrackingError, string> = {
  'camera-blocked': 'Camera blocked',
  'camera-missing': 'No camera found',
  'camera-busy': 'Camera in use',
  'camera-unavailable': "Camera didn't start",
  'tracker-failed': "Tracking didn't load",
  'motion-blocked': 'Motion blocked',
  'motion-unsupported': 'No motion sensor',
}

const state = computed<'error' | 'on' | 'idle'>(() => {
  if (store.isTrackingActive) return 'on'
  if (store.trackingError) return 'error'
  return 'idle'
})

const label = computed(() => {
  if (store.isTrackingActive) {
    return store.inputMode === 'gyroscope' ? 'Motion on' : 'Head tracking on'
  }
  if (store.isTrackingStarting) return store.isMobile ? 'Starting motion…' : 'Starting camera…'
  if (store.trackingError) return ERROR_LABELS[store.trackingError]
  return store.isMobile ? 'Drag to look' : 'Mouse parallax'
})

/** What clicking the chip does, for screen readers and the tooltip. */
const action = computed(() => {
  if (store.trackingError) return 'Show what happened'
  return store.isMobile ? 'Turn on motion' : 'Turn on head tracking'
})

const interactive = computed(() => !store.isTrackingActive && !store.isTrackingStarting)

function onClick() {
  if (interactive.value) store.showInstructions = true
}
</script>

<template>
  <button
    v-if="interactive"
    type="button"
    class="status-chip"
    :class="`status-chip--${state}`"
    :title="action"
    :aria-label="`${label}. ${action}`"
    @click="onClick"
  >
    <span class="status-dot" aria-hidden="true" />
    <span>{{ label }}</span>
  </button>
  <span v-else class="status-chip" :class="`status-chip--${state}`" role="status">
    <span class="status-dot" aria-hidden="true" />
    <span>{{ label }}</span>
  </span>
</template>

<style scoped>
.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--r-panel);
  background: var(--paper);
  border: var(--line);
  box-shadow: 0 2px 0 var(--ink);
  color: var(--ink-soft);
  font-family:
    var(--font);
  font-size: 13px;
  white-space: nowrap;
}

button.status-chip {
  position: relative;
  cursor: pointer;
}

/* The chip is 32px tall; this stretches what can be tapped to 44px */
button.status-chip::after {
  content: '';
  position: absolute;
  inset: -6px 0;
}

button.status-chip:hover {
  border-color: var(--blue);
  color: var(--ink);
}

button.status-chip:focus-visible {
  outline: var(--focus);
  outline-offset: 2px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--amber);
  flex: none;
}

.status-chip--on .status-dot {
  background: var(--green);
}

.status-chip--error {
  background: var(--red-soft);
  border-color: var(--red);
  color: var(--red-ink);
}

.status-chip--error .status-dot {
  background: var(--red);
}

button.status-chip--error:hover {
  border-color: var(--red);
  color: var(--red-ink);
}
</style>
