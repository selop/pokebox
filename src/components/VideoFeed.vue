<script setup lang="ts">
import { ref } from 'vue'

const videoEl = ref<HTMLVideoElement | null>(null)
defineExpose({ videoEl })
</script>

<template>
  <video ref="videoEl" class="video-feed" autoplay playsinline></video>
</template>

<style scoped>
.video-feed {
  position: fixed;
  top: 76px;
  left: 16px;
  width: 160px;
  height: 120px;
  border-radius: var(--r-control);
  border: var(--line);
  z-index: 100;
  object-fit: cover;
  transform: scaleX(-1);
  opacity: 0.85;
}

@media (max-width: 768px) {
  .video-feed {
    display: none;
  }
}
</style>
