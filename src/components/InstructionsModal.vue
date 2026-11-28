<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useAppStore } from '@/stores/app'

// Non-blocking prompt card: the scene is live behind it and parallax already
// follows the mouse or a touch drag. Head tracking (desktop) or motion
// (mobile) is offered as an upgrade.

const props = defineProps<{
  isMobile: boolean
}>()

const store = useAppStore()

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && store.showInstructions) {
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
  if (props.isMobile) {
    emit('enableGyroscope')
  } else {
    emit('enableCamera')
  }
}

function onClose() {
  store.showInstructions = false
}
</script>

<template>
  <Transition name="prompt">
    <section
      v-if="store.showInstructions"
      class="instructions"
      :aria-label="isMobile ? 'Motion' : 'Head tracking'"
    >
      <div class="prompt-body">
        <span class="prompt-icon" aria-hidden="true">
          <svg
            v-if="isMobile"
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
          <h2>{{ isMobile ? 'Look around' : 'See the box in real 3D' }}</h2>
          <p v-if="isMobile">
            Drag to look around, or turn on motion and the box shifts as you tilt your phone.
          </p>
          <p v-else>
            Move your mouse to look around. Turn on your webcam and the view follows your head, like
            looking through a window.
          </p>
        </div>
      </div>
      <div class="prompt-actions">
        <button class="start-btn" @click="onStart">
          {{ isMobile ? 'Turn on motion' : 'Enable camera' }}
        </button>
        <button class="dismiss-btn" @click="onClose">Not now</button>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.instructions {
  position: fixed;
  left: 20px;
  bottom: 20px;
  z-index: 70;
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(420px, calc(100vw - 40px));
  padding: 16px 20px;
  border-radius: 16px;
  background: #1c1a18;
  border: 1px solid #3a362f;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
  color: #f3efe8;
  font-family:
    Inter,
    system-ui,
    -apple-system,
    'Segoe UI',
    sans-serif;
}

.prompt-body {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.prompt-icon {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: #12332d;
  color: #3ddbc0;
}

.prompt-text h2 {
  margin: 0 0 4px;
  font:
    700 18px 'Syne',
    sans-serif;
}

.prompt-text p {
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
  color: #b8b2a7;
}

.prompt-actions {
  display: flex;
  gap: 8px;
}

.start-btn,
.dismiss-btn {
  height: 44px;
  border: 0;
  border-radius: 10px;
  font-family: inherit;
  font-size: 14px;
  cursor: pointer;
}

.start-btn {
  padding: 0 18px;
  background: #3ddbc0;
  color: #06231d;
  font-weight: 600;
}

.start-btn:hover {
  background: #5fe4cd;
}

.dismiss-btn {
  padding: 0 14px;
  background: transparent;
  color: #f3efe8;
  font-weight: 500;
}

.dismiss-btn:hover {
  background: #2a2723;
}

.start-btn:focus-visible,
.dismiss-btn:focus-visible {
  outline: 2px solid #3ddbc0;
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
    left: 12px;
    right: 12px;
    bottom: calc(150px + env(safe-area-inset-bottom));
    width: auto;
    padding: 16px;
  }

  .prompt-text h2 {
    font-size: 17px;
  }

  .start-btn {
    flex: 1;
  }
}
</style>
