<script setup lang="ts">
import { useAppStore } from '@/stores/app'

const store = useAppStore()
</script>

<template>
  <TransitionGroup name="toast-slide" tag="div" class="toast-stack" role="status">
    <button
      v-for="toast in store.toasts"
      :key="toast.id"
      class="toast-item"
      title="Dismiss"
      @click="store.removeToast(toast.id)"
    >
      {{ toast.message }}
    </button>
  </TransitionGroup>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  /* Above the dock and its hint line */
  bottom: 130px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 200;
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}

.toast-item {
  min-height: 44px;
  padding: 0 16px;
  border-radius: var(--r-control);
  background: var(--red-soft);
  border: 2px solid var(--red);
  color: var(--red-ink);
  font:
    500 14px var(--font);
  white-space: nowrap;
  pointer-events: auto;
  cursor: pointer;
  max-width: 90vw;
  overflow: hidden;
  text-overflow: ellipsis;
}

.toast-item:focus-visible {
  outline: var(--focus);
  outline-offset: 2px;
}

.toast-slide-enter-active,
.toast-slide-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}
.toast-slide-enter-from {
  opacity: 0;
  transform: translateY(12px);
}
.toast-slide-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
