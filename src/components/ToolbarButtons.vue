<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '@/stores/app'
import { useFullscreen } from '@/composables/useFullscreen'
import { SET_REGISTRY } from '@/data/cardCatalog'
import StatusChip from '@/components/StatusChip.vue'

const store = useAppStore()
const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()

/** Says what the button will do, not the current state */
const lightsLabel = computed(() => (store.isDimmed ? 'Brighten lights' : 'Dim lights'))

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
        class="tb-btn set-btn"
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
      <button v-if="store.sceneMode === 'furniture'" class="tb-btn" @click="store.randomizeSeed()">
        Rearrange the room
      </button>
    </div>

    <!-- Zone Right: status, lights, settings -->
    <div class="zone zone-right">
      <StatusChip />
      <Transition name="btn-fade">
        <button
          v-if="store.renderMode === 'solid'"
          class="tb-btn"
          :aria-label="store.isMobile ? lightsLabel : undefined"
          @click="store.toggleDimLights()"
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
            <template v-if="store.isDimmed">
              <circle cx="12" cy="12" r="4" />
              <path
                d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"
              />
            </template>
            <path v-else d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
          </svg>
          <span class="tb-label">{{ lightsLabel }}</span>
        </button>
      </Transition>
      <button
        id="tune-toggle"
        class="tb-btn"
        :class="{ 'tb-btn--on': store.tunePage }"
        :aria-expanded="!!store.tunePage"
        :aria-label="store.isMobile ? 'Tune' : undefined"
        @click="store.toggleTune()"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="8" cy="17" r="2" />
        </svg>
        <span class="tb-label">Tune</span>
      </button>
      <button
        v-if="!store.isMobile"
        class="tb-btn tb-btn--icon"
        :aria-label="isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'"
        @click="toggleFullscreen"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path
            :d="
              isFullscreen
                ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'
                : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'
            "
          />
        </svg>
      </button>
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
  gap: 8px;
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
    800 22px var(--font);
  /* Sticker lettering: paper fill with the same ink outline as the panels */
  color: var(--paper);
  -webkit-text-stroke: 6px var(--ink);
  paint-order: stroke fill;
  text-shadow: 0 3px 0 var(--ink);
}

.tb-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 44px;
  padding: 0 14px;
  border-radius: var(--r-control);
  background: var(--paper);
  border: var(--line);
  box-shadow: var(--lift);
  color: var(--ink);
  font:
    500 14px var(--font);
  white-space: nowrap;
  cursor: pointer;
}

.tb-btn--icon {
  width: 44px;
  padding: 0;
}

.tb-btn:hover {
  background: var(--well);
}

/* The button presses down onto its shadow */
.tb-btn:active {
  translate: 0 2px;
  box-shadow: 0 1px 0 var(--ink);
}

.tb-btn--on {
  background: var(--pika);
  border-color: var(--ink);
  color: var(--ink);
}

.tb-btn:focus-visible {
  outline: var(--focus);
  outline-offset: 2px;
}

.tb-btn svg {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.set-btn-prefix {
  color: var(--ink-soft);
  font-weight: 400;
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
    gap: 8px;
  }

  .zone {
    display: contents;
  }

  .set-btn-prefix,
  .zone-right .tb-label {
    display: none;
  }

  .zone-right .tb-btn {
    width: 44px;
    padding: 0;
  }

  .wordmark {
    font-size: 20px;
    margin-right: 4px;
  }
}
</style>
