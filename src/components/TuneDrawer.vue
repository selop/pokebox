<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import type { CardTransform, LightConfig, SceneMode, TunePage } from '@/types'
import TuneSlider from '@/components/tune/TuneSlider.vue'
import GraphicsPanel from '@/components/GraphicsPanel.vue'
import ShaderControlsPanel from '@/components/ShaderControlsPanel.vue'

// One drawer for every setting. The main page holds what most visitors need
// (look, head tracking, screen size); the developer sliders sit one level
// down under Advanced. The scene stays live beside it.

const store = useAppStore()

const emit = defineEmits<{
  enableCamera: []
  enableGyroscope: []
  disableTracking: []
}>()

const SUB_PAGES: { id: Exclude<TunePage, 'main'>; title: string; note: string }[] = [
  {
    id: 'position',
    title: 'Card position and lighting',
    note: 'Where the card sits and how the box is lit',
  },
  { id: 'foil', title: 'Foil shader', note: 'Applies to every card with this foil' },
  {
    id: 'graphics',
    title: 'Graphics and performance',
    note: 'Tone mapping, blur, glow and timings',
  },
  {
    id: 'tracking',
    title: 'Tracking fine-tuning',
    note: 'Shows the camera preview while this page is open',
  },
]
const ABOUT_PAGE = {
  id: 'about',
  title: 'About Pokebox',
  note: 'What it is, who made it and what it does with your data',
} as const
const subPage = computed(() => [...SUB_PAGES, ABOUT_PAGE].find((p) => p.id === store.tunePage))

/** Load timings are only sent anywhere when the build has a collector configured. */
const sendsTimings = !!import.meta.env.VITE_OTEL_COLLECTOR_URL

// --- Head tracking / motion ---
const trackingLabel = computed(() => {
  if (store.isTrackingActive) return store.isMobile ? 'Motion is on' : 'Camera is following you'
  if (store.isTrackingStarting) return store.isMobile ? 'Starting motion…' : 'Starting camera…'
  return store.isMobile ? 'Motion is off' : 'Head tracking is off'
})

function toggleTracking() {
  if (store.isTrackingActive) emit('disableTracking')
  else if (store.isMobile) emit('enableGyroscope')
  else emit('enableCamera')
}

// --- Your screen ---
// The scene only needs the height in cm (the width follows the window's shape),
// so a preset is a diagonal and a shape. The 17-inch entry is the app default.
const SCREENS = [
  { id: '13', label: '13-inch laptop', w: 28.0, h: 17.5 },
  { id: '14', label: '14-inch laptop', w: 30.16, h: 18.85 },
  { id: '16', label: '16-inch laptop', w: 34.46, h: 21.54 },
  { id: '17', label: '17-inch laptop', w: 35.57, h: 24.81 },
  { id: '24', label: '24-inch monitor', w: 53.13, h: 29.89 },
  { id: '27', label: '27-inch monitor', w: 59.77, h: 33.62 },
]
/** Custom stays selected while its sliders are in use, even on a preset's exact size. */
const customChosen = ref(false)
const screenId = computed({
  get() {
    if (customChosen.value) return 'custom'
    const match = SCREENS.find(
      (s) =>
        Math.abs(s.h - store.config.screenHeightCm) < 0.05 &&
        Math.abs(s.w - store.config.screenWidthCm) < 0.05,
    )
    return match?.id ?? 'custom'
  },
  set(id: string) {
    const preset = SCREENS.find((s) => s.id === id)
    customChosen.value = !preset
    if (!preset) return
    store.config.screenWidthCm = preset.w
    store.config.screenHeightCm = preset.h
  },
})

// --- Advanced: card position and lighting ---
const sceneMode = computed({
  get: () => store.sceneMode,
  set: (mode: SceneMode) => store.setSceneMode(mode),
})

type Slider<K> = { key: K; label: string; min: number; max: number; step: number }

const CARD_SLIDERS: Slider<keyof CardTransform>[] = [
  { key: 'x', label: 'Left / right', min: -50, max: 50, step: 1 },
  { key: 'y', label: 'Down / up', min: -50, max: 50, step: 1 },
  { key: 'z', label: 'Depth into the box', min: 0, max: 100, step: 1 },
  { key: 'rotY', label: 'Rotation', min: -180, max: 180, step: 1 },
]

const LIGHT_SLIDERS: Slider<keyof LightConfig>[] = [
  { key: 'ambientIntensity', label: 'Ambient', min: 0, max: 5, step: 0.1 },
  { key: 'directionalIntensity', label: 'Directional', min: 0, max: 3, step: 0.1 },
  { key: 'backlightIntensity', label: 'Backlight', min: 0, max: 15, step: 0.1 },
  { key: 'spotlightIntensity', label: 'Spotlight', min: 0, max: 20, step: 0.1 },
  { key: 'spotlightX', label: 'Spotlight left / right', min: -1, max: 1, step: 0.05 },
  { key: 'spotlightY', label: 'Spotlight down / up', min: -1, max: 1, step: 0.05 },
  { key: 'spotlightAngle', label: 'Spotlight angle', min: 10, max: 90, step: 1 },
  { key: 'spotlightPenumbra', label: 'Spotlight softness', min: 0, max: 1, step: 0.05 },
]

function reset() {
  customChosen.value = false
  store.resetDefaults()
  store.triggerRebuild()
}

// --- Open / close ---
const drawerRef = ref<HTMLElement | null>(null)

function close() {
  store.tunePage = null
  // Hand focus back to the button that opened the drawer
  document.getElementById('tune-toggle')?.focus()
}

watch(
  () => store.tunePage,
  async (page) => {
    if (!page) return
    await nextTick()
    drawerRef.value?.focus()
  },
)

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !store.tunePage) return
  // The drawer is on top: it takes Esc before the prompt card or the scene see it
  e.stopImmediatePropagation()
  close()
}

// Capture phase, so this runs ahead of the other window-level key handlers
onMounted(() => window.addEventListener('keydown', onKeydown, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<template>
  <Transition name="tune">
    <aside
      v-if="store.tunePage"
      ref="drawerRef"
      class="tune-drawer"
      :aria-label="subPage?.title ?? 'Tune'"
      tabindex="-1"
    >
      <!-- Main page -->
      <template v-if="!subPage">
        <header class="tune-header">
          <div>
            <h2>Tune</h2>
            <p>Saved on this device</p>
          </div>
          <button class="tune-icon-btn" aria-label="Close Tune" @click="close">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>

        <section class="tune-section">
          <h3>Look</h3>
          <TuneSlider
            v-model="store.config.holoIntensity"
            label="Holo intensity"
            :min="0"
            :max="1"
            :step="0.01"
            :display="`${Math.round(store.config.holoIntensity * 100)}%`"
          />
          <TuneSlider
            v-model="store.config.boxDepthRatio"
            label="Box depth"
            :min="0.2"
            :max="2"
            :step="0.1"
            :display="store.config.boxDepthRatio.toFixed(1)"
          />
          <label class="tune-row">
            <span>Let the card float in single view</span>
            <input
              v-model="store.isIdleFloatActive"
              type="checkbox"
              role="switch"
              class="tune-switch"
            />
          </label>
          <label class="tune-row">
            <span>Slideshow plays only the set's highlights</span>
            <input
              v-model="store.slideshowHighlights"
              type="checkbox"
              role="switch"
              class="tune-switch"
            />
          </label>
          <label class="tune-row">
            <span>Show the box as a wireframe</span>
            <input
              type="checkbox"
              role="switch"
              class="tune-switch"
              :checked="store.renderMode === 'xray'"
              @change="store.toggleRenderMode()"
            />
          </label>
        </section>

        <section class="tune-section">
          <h3>{{ store.isMobile ? 'Motion' : 'Head tracking' }}</h3>
          <div class="tune-status">
            <span class="tune-status-label">
              <span class="tune-dot" :class="{ 'tune-dot--on': store.isTrackingActive }" />
              {{ trackingLabel }}
            </span>
            <button :disabled="store.isTrackingStarting" @click="toggleTracking">
              {{ store.isTrackingActive ? 'Turn off' : 'Turn on' }}
            </button>
          </div>
          <TuneSlider
            v-if="!store.isMobile"
            v-model="store.config.movementScale"
            label="Movement"
            :min="0.5"
            :max="3"
            :step="0.1"
            :display="`${store.config.movementScale.toFixed(1)}×`"
          />
        </section>

        <template v-if="!store.isMobile">
          <section class="tune-section">
            <h3>Your screen</h3>
            <p class="tune-note">Pick your screen so the 3D window lines up.</p>
            <label class="tune-row">
              <span>Screen</span>
              <select v-model="screenId" class="tune-select">
                <option v-for="s in SCREENS" :key="s.id" :value="s.id">{{ s.label }}</option>
                <option value="custom">Custom size</option>
              </select>
            </label>
            <template v-if="screenId === 'custom'">
              <TuneSlider
                v-model="store.config.screenWidthCm"
                label="Width"
                :min="15"
                :max="100"
                :step="0.1"
                :display="`${store.config.screenWidthCm.toFixed(1)} cm`"
              />
              <TuneSlider
                v-model="store.config.screenHeightCm"
                label="Height"
                :min="10"
                :max="60"
                :step="0.1"
                :display="`${store.config.screenHeightCm.toFixed(1)} cm`"
              />
            </template>
            <TuneSlider
              v-model="store.config.viewingDistanceCm"
              label="Distance from screen"
              :min="30"
              :max="120"
              :step="5"
              :display="`${store.config.viewingDistanceCm} cm`"
            />
          </section>

          <section class="tune-section tune-section--tight">
            <h3>Advanced</h3>
            <button
              v-for="p in SUB_PAGES"
              :key="p.id"
              class="tune-nav"
              @click="store.tunePage = p.id"
            >
              <span>{{ p.title }}</span>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" stroke-width="2">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
          </section>
        </template>

        <button class="tune-btn" @click="reset">Reset to defaults</button>

        <button class="tune-nav" @click="store.tunePage = 'about'">
          <span>About, credits and privacy</span>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" stroke-width="2">
            <path d="m9 6 6 6-6 6" />
          </svg>
        </button>
      </template>

      <!-- Advanced sub-page -->
      <template v-else>
        <header class="tune-header">
          <button class="tune-back" @click="store.tunePage = 'main'">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke-width="2">
              <path d="m15 6-6 6 6 6" />
            </svg>
            <span>Tune</span>
          </button>
          <button class="tune-icon-btn" aria-label="Close Tune" @click="close">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div class="tune-title">
          <h2>{{ subPage.title }}</h2>
          <p>{{ subPage.note }}</p>
        </div>

        <ShaderControlsPanel v-if="subPage.id === 'foil'" />
        <GraphicsPanel v-else-if="subPage.id === 'graphics'" />

        <template v-else-if="subPage.id === 'position'">
          <label class="tune-row">
            <span>Scene</span>
            <select v-model="sceneMode" class="tune-select">
              <option value="cards">Pokémon cards</option>
              <option value="furniture">Furnished room</option>
            </select>
          </label>
          <section v-if="store.sceneMode === 'cards'" class="tune-section">
            <h3>Card in single view</h3>
            <TuneSlider
              v-for="s in CARD_SLIDERS"
              :key="s.key"
              v-model="store.cardTransform[s.key]"
              :label="s.label"
              :min="s.min"
              :max="s.max"
              :step="s.step"
            />
          </section>
          <section class="tune-section">
            <h3>Lighting</h3>
            <TuneSlider
              v-for="s in LIGHT_SLIDERS"
              :key="s.key"
              v-model="store.config.lights[s.key]"
              :label="s.label"
              :min="s.min"
              :max="s.max"
              :step="s.step"
            />
          </section>
        </template>

        <template v-else-if="subPage.id === 'about'">
          <section class="tune-section tune-prose">
            <p>
              Pokebox turns your screen into a window onto a box of holographic Pokémon cards. The
              view follows your mouse, the tilt of your phone, or your head once you turn the camera
              on.
            </p>
          </section>
          <section class="tune-section tune-prose">
            <h3>Privacy</h3>
            <p>
              Head tracking runs in your browser. The video stays on this device and nothing is
              recorded.
            </p>
            <p>Turning the camera on downloads the face detector from the jsDelivr CDN.</p>
            <p>Your settings and the last card you looked at are saved in this browser only.</p>
            <p v-if="sendsTimings">
              This site measures how long the page and the card images take to load and sends those
              timings to its own server. They contain no video and no head position.
            </p>
          </section>
          <section class="tune-section tune-prose">
            <h3>Credits</h3>
            <p>
              Made by Sergej Lopatkin. The
              <a href="https://github.com/selop/pokebox" target="_blank" rel="noopener"
                >source code</a
              >
              is on GitHub under the MIT licence.
            </p>
            <p>
              Card data and images come from
              <a href="https://malie.io/" target="_blank" rel="noopener">malie.io</a>. Head tracking
              uses MediaPipe, the 3D scene uses Three.js. The wood, linen and felt lining the box
              are scans from
              <a href="https://polyhaven.com/" target="_blank" rel="noopener">Poly Haven</a>.
            </p>
            <p>
              Pokebox is an independent fan project. Pokémon and all related trademarks belong to
              The Pokémon Company and Nintendo.
            </p>
          </section>
        </template>

        <section v-else class="tune-section">
          <TuneSlider
            v-model="store.config.smoothing"
            label="Smoothing"
            :min="0.02"
            :max="0.5"
            :step="0.01"
          />
          <TuneSlider
            v-model="store.config.webcamOffsetX"
            label="Camera offset, left / right"
            :min="-30"
            :max="30"
            :step="0.5"
            :display="`${store.config.webcamOffsetX} cm`"
          />
          <TuneSlider
            v-model="store.config.webcamOffsetY"
            label="Camera offset, down / up"
            :min="-30"
            :max="30"
            :step="0.5"
            :display="`${store.config.webcamOffsetY} cm`"
          />
          <p v-if="!store.isTrackingActive" class="tune-note">
            Turn head tracking on to see the camera preview and the eye position.
          </p>
        </section>
      </template>
    </aside>
  </Transition>
</template>

<!-- Not scoped: the page components (GraphicsPanel, ShaderControlsPanel, TuneSlider)
     share these .tune-* classes. Everything is nested under .tune-drawer. -->
<style>
.tune-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 80;
  width: min(440px, 100vw);
  box-sizing: border-box;
  padding: 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
  background: var(--paper);
  border-left: 2px solid var(--ink);
  color: var(--ink);
  font-family: var(--font);
  font-size: 14px;
  outline: none;

  h2 {
    margin: 0;
    font: 800 20px var(--font);
  }

  h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink-soft);
  }

  /* A page lists several groups one after another: space them apart */
  h3:not(:first-child) {
    margin-top: 8px;
  }

  button,
  select,
  input {
    font: inherit;
    color: inherit;
  }

  button {
    cursor: pointer;
  }

  button:focus-visible,
  select:focus-visible,
  input:focus-visible {
    outline: var(--focus);
    outline-offset: 2px;
  }

  svg {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .tune-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .tune-header p,
  .tune-title p,
  .tune-note {
    margin: 2px 0 0;
    font-size: 13px;
    line-height: 1.4;
    color: var(--ink-soft);
  }

  .tune-icon-btn,
  .tune-back {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 44px;
    min-width: 44px;
    border: 0;
    border-radius: var(--r-control);
    background: transparent;
  }

  .tune-back {
    padding: 0 12px 0 8px;
    color: var(--blue);
    font-weight: 500;
  }

  .tune-icon-btn:hover,
  .tune-back:hover {
    background: var(--well-hover);
  }

  .tune-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .tune-section--tight {
    gap: 6px;
  }

  .tune-prose p {
    margin: 0;
    line-height: 1.5;
  }

  a {
    color: var(--blue);
  }

  a:hover {
    color: var(--ink);
  }

  a:focus-visible {
    outline: var(--focus);
    outline-offset: 2px;
  }

  .tune-slider {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .tune-slider-head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }

  .tune-slider-head span {
    color: var(--ink-soft);
    font-variant-numeric: tabular-nums;
  }

  .tune-slider input {
    width: 100%;
    height: 24px;
    margin: 0;
    accent-color: var(--blue);
    cursor: pointer;
  }

  .tune-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
  }

  .tune-select {
    height: 44px;
    max-width: 60%;
    padding: 0 12px;
    border-radius: var(--r-control);
    background: var(--well);
    border: 2px solid var(--hairline);
  }

  .tune-switch {
    appearance: none;
    flex: none;
    position: relative;
    width: 44px;
    height: 26px;
    margin: 0;
    border-radius: 13px;
    background: var(--well);
    border: 2px solid var(--hairline);
    cursor: pointer;
    transition: background 0.15s;
  }

  .tune-switch::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--ink-soft);
    transition: transform 0.15s;
  }

  .tune-switch:checked {
    background: var(--pika);
    border-color: var(--ink);
  }

  .tune-switch:checked::after {
    background: var(--ink);
    transform: translateX(18px);
  }

  .tune-status {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 4px 4px 4px 14px;
    border-radius: var(--r-control);
    background: var(--well);
    border: 2px solid var(--hairline);
  }

  .tune-status-label {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .tune-dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--amber);
  }

  .tune-dot--on {
    background: var(--green);
  }

  .tune-status button {
    height: 44px;
    padding: 0 14px;
    border: 0;
    border-radius: var(--r-inner);
    background: transparent;
    color: var(--blue);
    font-weight: 500;
  }

  .tune-status button:disabled {
    opacity: 0.6;
    cursor: progress;
  }

  .tune-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--r-control);
    background: var(--well);
    text-align: left;
  }

  .tune-nav:hover,
  .tune-status button:hover:not(:disabled) {
    background: var(--well-hover);
  }

  .tune-actions {
    display: flex;
    gap: 8px;
  }

  .tune-btn {
    flex: none;
    height: 44px;
    padding: 0 14px;
    border-radius: var(--r-control);
    background: transparent;
    border: var(--line);
    font-weight: 500;
  }

  .tune-actions .tune-btn {
    flex: 1;
  }

  .tune-btn:hover {
    border-color: var(--blue);
  }
}

.tune-enter-active,
.tune-leave-active {
  transition: transform 0.2s ease;
}

.tune-enter-from,
.tune-leave-to {
  transform: translateX(100%);
}

/* Phones: a bottom sheet, so the card stays visible above while a slider moves */
@media (max-width: 768px) {
  .tune-drawer {
    top: auto;
    width: 100%;
    max-height: 62vh;
    padding-bottom: calc(20px + env(safe-area-inset-bottom));
    border-left: 0;
    border-top: 2px solid var(--ink);
    border-radius: 20px 20px 0 0;
  }

  .tune-enter-from,
  .tune-leave-to {
    transform: translateY(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tune-enter-active,
  .tune-leave-active,
  .tune-drawer .tune-switch,
  .tune-drawer .tune-switch::after {
    transition: none;
  }
}
</style>
