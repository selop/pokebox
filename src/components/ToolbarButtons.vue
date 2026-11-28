<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '@/stores/app'
import { useFullscreen } from '@/composables/useFullscreen'
import { SET_REGISTRY } from '@/data/cardCatalog'
import StatusChip from '@/components/StatusChip.vue'

const store = useAppStore()
const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()

const setLabel = computed(
  () => SET_REGISTRY.find((s) => s.id === store.currentSetId)?.label ?? 'Choose',
)
</script>

<template>
  <div class="toolbar">
    <!-- Zone Left: Navigation -->
    <div class="zone zone-left">
      <span class="wordmark">Pokebox</span>
      <button
        class="set-btn"
        aria-haspopup="dialog"
        :aria-label="`Set: ${setLabel}. Choose a set`"
        @click="store.toggleBoosterModal()"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M12 3 3 8l9 5 9-5-9-5Z" />
          <path d="m3 13 9 5 9-5" />
        </svg>
        <span class="set-btn-prefix">Set</span>
        <span>{{ store.setLoading ? 'Loading…' : setLabel }}</span>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" stroke-width="2">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <button
        v-if="store.sceneMode === 'furniture'"
        class="toolbar-btn"
        @click="store.randomizeSeed()"
      >
        &#x26A1; Randomize Interior
      </button>
    </div>

    <!-- Zone Right: View & Settings -->
    <div class="zone zone-right">
      <StatusChip />
      <button
        class="toolbar-btn"
        :class="{ accent: store.renderMode === 'solid' }"
        @click="store.toggleRenderMode()"
      >
        {{ store.renderMode === 'xray' ? '◈ X-Ray' : '◆ Solid' }}
      </button>
      <Transition name="btn-fade">
        <button
          v-if="store.renderMode === 'solid'"
          class="toolbar-btn"
          :class="{ active: store.isDimmed }"
          @click="store.toggleDimLights()"
        >
          {{ store.isDimmed ? '&#x2600; Brighten' : '&#x263E; Dim' }}
        </button>
      </Transition>
      <span class="toolbar-sep" />
      <button
        v-if="!store.isMobile"
        class="toolbar-btn toolbar-btn--icon"
        :title="isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'"
        @click="toggleFullscreen"
      >
        &#x26F6;
      </button>
      <button
        v-if="!store.isMobile"
        class="toolbar-btn toolbar-btn--icon"
        title="Settings"
        @click="store.togglePanel()"
      >
        &#x2699;
      </button>
      <button
        v-if="!store.isMobile"
        class="toolbar-btn toolbar-btn--icon"
        title="Graphics"
        @click="store.toggleGraphicsPanel()"
      >
        &#x2728;
      </button>
      <Transition name="btn-fade">
        <button
          v-if="
            store.sceneMode === 'cards' &&
            store.cardDisplayMode === 'single' &&
            !store.isMobile
          "
          class="toolbar-btn toolbar-btn--icon"
          title="Shader Controls"
          @click="store.toggleShaderPanel()"
        >
          &#x2726;
        </button>
      </Transition>
    </div>

  </div>
</template>

<style scoped>
/* Desktop: toolbar is transparent, zones are independently positioned */
.toolbar {
  display: contents;
}

.zone {
  display: flex;
  align-items: center;
  gap: 6px;
  z-index: 60;
}

.zone-left {
  position: fixed;
  top: 16px;
  left: 16px;
  /* Only the buttons take clicks; around them the scene stays clickable
     (click outside a card closes it) */
  pointer-events: none;
}

.zone-left > button {
  pointer-events: auto;
}

.zone-right {
  position: fixed;
  top: 16px;
  right: 16px;
}

.wordmark {
  margin-right: 10px;
  font:
    700 22px 'Syne',
    sans-serif;
  color: #f3efe8;
  text-shadow: 0 1px 3px #000;
}

.set-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 14px;
  border-radius: 10px;
  background: #1c1a18;
  border: 1px solid #3a362f;
  color: #f3efe8;
  font:
    500 14px Inter,
    system-ui,
    -apple-system,
    'Segoe UI',
    sans-serif;
  white-space: nowrap;
  cursor: pointer;
}

.set-btn:hover {
  border-color: #5a544a;
}

.set-btn:focus-visible {
  outline: 2px solid #3ddbc0;
  outline-offset: 2px;
}

.set-btn svg {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.set-btn-prefix {
  color: #b8b2a7;
  font-weight: 400;
}

.toolbar-sep {
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: rgba(255, 255, 255, 0.12);
  flex-shrink: 0;
}

.toolbar-btn {
  background: rgba(0, 0, 0, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.15);
  backdrop-filter: blur(10px);
  border-radius: 8px;
  padding: 7px 12px;
  font-family: 'Space Mono', monospace;
  font-size: 0.65rem;
  color: #aaa;
  cursor: pointer;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  white-space: nowrap;
  transition:
    border-color 0.2s,
    color 0.2s;
}

.toolbar-btn--icon {
  padding: 7px 10px;
  font-size: 0.8rem;
  line-height: 1;
}

.toolbar-btn:hover {
  border-color: #00f5d4;
  color: #00f5d4;
}

.toolbar-btn.accent {
  border-color: #f72585;
  color: #f72585;
}

.toolbar-btn.active {
  border-color: #7b61ff;
  color: #7b61ff;
}

/* fade transition for conditional buttons */
.btn-fade-enter-active,
.btn-fade-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}
.btn-fade-enter-from,
.btn-fade-leave-to {
  opacity: 0;
  transform: scale(0.92);
}
.btn-fade-leave-active {
  pointer-events: none;
}

@media (max-width: 768px) {
  .toolbar {
    position: fixed;
    top: 12px;
    left: 12px;
    z-index: 60;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    max-width: calc(100vw - 24px);
    gap: 6px;
  }

  .zone {
    display: contents;
  }

  .toolbar-sep,
  .set-btn-prefix {
    display: none;
  }

  .wordmark {
    font-size: 20px;
    margin-right: 6px;
  }

  .toolbar-btn {
    padding: 6px 8px;
    font-size: 0.58rem;
  }
}
</style>
