<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { useAppStore } from '@/stores/app'
import type { TrackingError } from '@/types'
import { writeTrackingPref } from '@/utils/trackingPrefs'

// Non-blocking prompt card: the scene is live behind it and parallax already
// follows the mouse or a touch drag. Head tracking (desktop) or motion
// (mobile) is offered as an upgrade. When starting it fails, the same card
// says what happened and offers Try again.

const props = defineProps<{
  isMobile: boolean
}>()

const store = useAppStore()

interface ErrorCopy {
  title: string
  body: string
  /** False when trying again can't help (no sensor at all). */
  canRetry: boolean
}

const ERROR_COPY: Record<TrackingError, ErrorCopy> = {
  'camera-blocked': {
    title: 'Your browser blocked the camera',
    body: 'Allow camera access for this site in your browser settings, then try again. Mouse parallax keeps working until you do.',
    canRetry: true,
  },
  'camera-missing': {
    title: 'No camera found',
    body: 'Connect a webcam, then try again. Mouse parallax keeps working in the meantime.',
    canRetry: true,
  },
  'camera-busy': {
    title: 'Your camera is in use',
    body: 'Another app or tab is using the camera. Close it, then try again. Mouse parallax keeps working in the meantime.',
    canRetry: true,
  },
  'camera-unavailable': {
    title: "The camera didn't start",
    body: "Your browser didn't provide a camera feed. Try again, or keep using the mouse.",
    canRetry: true,
  },
  'tracker-failed': {
    title: "Head tracking didn't load",
    body: "The face detector couldn't be downloaded. Check your connection, then try again. Mouse parallax keeps working in the meantime.",
    canRetry: true,
  },
  'motion-blocked': {
    title: 'Motion access was blocked',
    body: 'Allow motion and orientation access for this site, then try again. Dragging keeps working until you do.',
    canRetry: true,
  },
  'motion-unsupported': {
    title: "This device doesn't report tilt",
    body: "Motion isn't available here, so drag to look around instead.",
    canRetry: false,
  },
}

const error = computed(() => (store.trackingError ? ERROR_COPY[store.trackingError] : null))

const startLabel = computed(() => {
  if (store.isTrackingStarting) return props.isMobile ? 'Starting motion…' : 'Starting camera…'
  if (error.value) return 'Try again'
  return props.isMobile ? 'Turn on motion' : 'Enable camera'
})

const dismissLabel = computed(() => {
  if (!error.value) return 'Not now'
  return props.isMobile ? 'Keep dragging' : 'Keep using mouse'
})

function onKeydown(e: KeyboardEvent) {
  // While a fan card is inspected, Esc closes that first
  if (e.key === 'Escape' && store.showInstructions && !store.inspectedCardId) {
    onClose()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

const emit = defineEmits<{
  enableCamera: []
  enableGyroscope: []
}>()

function onStart() {
  if (store.isTrackingStarting) return
  if (props.isMobile) {
    emit('enableGyroscope')
  } else {
    emit('enableCamera')
  }
}

function onClose() {
  store.showInstructions = false
  writeTrackingPref('dismissed')
}
</script>

<template>
  <Transition name="prompt">
    <section
      v-if="store.showInstructions"
      class="instructions"
      :class="{ 'instructions--error': error }"
      :role="error ? 'alert' : undefined"
      :aria-label="error ? error.title : isMobile ? 'Motion' : 'Head tracking'"
    >
      <div class="prompt-body">
        <span class="prompt-icon" aria-hidden="true">
          <svg
            v-if="error"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M4 8h3l2-3h6l2 3h3v11H4Z" />
            <circle cx="12" cy="13" r="3.5" />
            <path d="M3 3l18 18" />
          </svg>
          <svg
            v-else-if="isMobile"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="8" y="3" width="8" height="18" rx="2" transform="rotate(18 12 12)" />
            <path d="M3 8a9 9 0 0 1 3-4M21 16a9 9 0 0 1-3 4" />
          </svg>
          <svg
            v-else
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M4 8h3l2-3h6l2 3h3v11H4Z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </span>
        <div class="prompt-text">
          <template v-if="error">
            <h2>{{ error.title }}</h2>
            <p>{{ error.body }}</p>
          </template>
          <template v-else>
            <h2>{{ isMobile ? 'Look around' : 'See the box in real 3D' }}</h2>
            <p v-if="isMobile">
              Drag to look around, or turn on motion and the box shifts as you tilt your phone.
            </p>
            <p v-else>
              Move your mouse to look around. Turn on your webcam and the view follows your head,
              like looking through a window. Video stays on this device.
            </p>
          </template>
        </div>
      </div>
      <div class="prompt-actions">
        <button
          v-if="!error || error.canRetry"
          class="start-btn"
          :disabled="store.isTrackingStarting"
          @click="onStart"
        >
          {{ startLabel }}
        </button>
        <button class="dismiss-btn" @click="onClose">{{ dismissLabel }}</button>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
/* Sits in App's bottom stack, centred above the dock */
.instructions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px 16px;
  box-sizing: border-box;
  max-width: min(720px, 100%);
  pointer-events: auto;
  padding: 16px 20px;
  border-radius: var(--r-panel);
  background: var(--paper);
  border: var(--line);
  box-shadow: var(--lift);
  color: var(--ink);
  font-family:
    var(--font);
}

.prompt-body {
  flex: 1 1 320px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 16px;
}

.prompt-icon {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--pika-soft);
  color: var(--ink);
}

.prompt-text h2 {
  margin: 0 0 4px;
  font:
    800 18px var(--font);
}

.prompt-text p {
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
  color: var(--ink-soft);
}

.prompt-actions {
  display: flex;
  gap: 8px;
}

.start-btn,
.dismiss-btn {
  height: 44px;
  border: 0;
  border-radius: var(--r-control);
  font-family: inherit;
  font-size: 14px;
  cursor: pointer;
}

.start-btn {
  border: var(--line);
  box-shadow: 0 2px 0 var(--ink);
  padding: 0 18px;
  background: var(--pika);
  color: var(--ink);
  font-weight: 600;
}

.start-btn:hover:not(:disabled) {
  background: var(--pika-bright);
}

.start-btn:disabled {
  cursor: progress;
  opacity: 0.7;
}

.instructions--error {
  border-color: var(--red);
}

.instructions--error .prompt-icon {
  background: var(--red-soft);
  color: var(--red-ink);
}

.dismiss-btn {
  padding: 0 14px;
  background: transparent;
  color: var(--ink);
  font-weight: 500;
}

.dismiss-btn:hover {
  background: var(--well-hover);
}

.start-btn:focus-visible,
.dismiss-btn:focus-visible {
  outline: var(--focus);
  outline-offset: 2px;
}

.prompt-enter-active,
.prompt-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
}

.prompt-enter-from,
.prompt-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

@media (prefers-reduced-motion: reduce) {
  .prompt-enter-active,
  .prompt-leave-active {
    transition: none;
  }
}

@media (max-width: 768px) {
  .instructions {
    width: 100%;
    padding: 16px;
  }

  .prompt-body {
    align-items: flex-start;
    gap: 12px;
  }

  .prompt-actions {
    flex: 1 1 100%;
  }

  .prompt-text h2 {
    font-size: 17px;
  }

  .start-btn {
    flex: 1;
  }
}
</style>
