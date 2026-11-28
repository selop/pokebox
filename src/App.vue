<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import ThreeCanvas from './components/ThreeCanvas.vue'
import VideoFeed from './components/VideoFeed.vue'
import TrackingData from './components/TrackingData.vue'
import ToolbarButtons from './components/ToolbarButtons.vue'
import TuneDrawer from './components/TuneDrawer.vue'
import InstructionsModal from './components/InstructionsModal.vue'
import BoosterPackModal from './components/BoosterPackModal.vue'
import CardCaption from './components/CardCaption.vue'
import CardDock from './components/CardDock.vue'
import PerfOverlay from './components/PerfOverlay.vue'
import ToastContainer from './components/ToastContainer.vue'
import { useFaceTracking } from './composables/useFaceTracking'
import { useAppStore } from './stores/app'
import { readTrackingPref, writeTrackingPref } from './utils/trackingPrefs'

const store = useAppStore()
// Bring back saved settings and position before the scene initialises
store.enablePersistence()

const videoFeedRef = ref<InstanceType<typeof VideoFeed> | null>(null)
const videoElRef = ref<HTMLVideoElement | null>(null)
const threeCanvasRef = ref<InstanceType<typeof ThreeCanvas> | null>(null)

// Lazy-init face tracking when camera is requested
const faceTracking = useFaceTracking(videoElRef)

function onEnableCamera() {
  // Get the video element from the VideoFeed component
  if (!videoElRef.value && videoFeedRef.value?.videoEl) {
    videoElRef.value = videoFeedRef.value.videoEl
  }
  faceTracking.start()
}

async function onEnableGyroscope() {
  const gyroscope = threeCanvasRef.value?.gyroscope
  if (!gyroscope || store.isTrackingStarting) return
  store.trackingError = null
  store.isTrackingStarting = true
  const ok = await gyroscope.start()
  store.isTrackingStarting = false
  if (ok) {
    store.inputMode = 'gyroscope'
    store.isTrackingActive = true
    store.statusText = 'Gyroscope active'
    store.showInstructions = false
    writeTrackingPref('enabled')
  } else {
    store.showInstructions = true
  }
}

/** Turn off from the Tune drawer: back to mouse or drag, and don't resume next visit. */
function onDisableTracking() {
  if (store.inputMode === 'gyroscope') {
    threeCanvasRef.value?.gyroscope.stop()
    store.isTrackingActive = false
    store.inputMode = 'pointer'
  } else {
    faceTracking.stop()
  }
  writeTrackingPref('dismissed')
}

/**
 * Visitors who turned head tracking on before get it back without a click,
 * but only when the browser still grants the camera without asking.
 * Motion on iOS always needs a tap, so mobile just shows the prompt again.
 */
async function resumeTracking() {
  if (store.isMobile || readTrackingPref() !== 'enabled') return
  try {
    const status = await navigator.permissions?.query({ name: 'camera' as PermissionName })
    if (status?.state === 'granted') {
      await nextTick()
      onEnableCamera()
      return
    }
  } catch {
    // Permissions API without camera support (Firefox, older Safari)
  }
  store.showInstructions = true
}

onMounted(() => {
  if (store.isMobile && readTrackingPref() === 'enabled') store.showInstructions = true
  resumeTracking()
})
</script>

<template>
  <ThreeCanvas ref="threeCanvasRef" />
  <VideoFeed v-show="store.isPanelOpen && store.isTrackingActive" ref="videoFeedRef" />
  <TrackingData v-if="store.isPanelOpen && store.isTrackingActive" />
  <ToolbarButtons />
  <TuneDrawer
    @enable-camera="onEnableCamera"
    @enable-gyroscope="onEnableGyroscope"
    @disable-tracking="onDisableTracking"
  />
  <PerfOverlay />
  <ToastContainer />
  <BoosterPackModal />
  <!-- Everything anchored to the bottom edge stacks here, so nothing needs to know the dock's height -->
  <div class="bottom-stack" :class="{ 'bottom-stack--beside-tune': store.tunePage }">
    <!-- On phones the first-run prompt gets the space to itself -->
    <CardCaption
      v-if="store.sceneMode === 'cards' && !(store.isMobile && store.showInstructions)"
    />
    <InstructionsModal
      :is-mobile="store.isMobile"
      @enable-camera="onEnableCamera"
      @enable-gyroscope="onEnableGyroscope"
    />
    <CardDock v-if="store.sceneMode === 'cards'" />
  </div>
</template>

<style scoped>
.bottom-stack {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 0 16px calc(16px + env(safe-area-inset-bottom));
  /* The scene stays clickable between and beside the children */
  pointer-events: none;
}

/* Keep the dock centred in what the open Tune drawer leaves of the window */
@media (min-width: 900px) {
  .bottom-stack--beside-tune {
    right: 440px;
  }
}

@media (max-width: 768px) {
  .bottom-stack {
    padding: 0 12px calc(12px + env(safe-area-inset-bottom));
  }
}
</style>
