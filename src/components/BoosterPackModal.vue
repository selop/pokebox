<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import { SET_REGISTRY } from '@/data/cardCatalog'
import { PACK_IMAGES } from '@/data/packImages'

/**
 * The set picker's interface. The packs themselves stand in the box
 * (buildPacks, PackAnimator); this is a transparent dialog over them with a
 * real button on each pack, which useThreeScene.syncPicker moves over its pack
 * every frame (`--x`, `--y`, `--w`, `--h`), so pointer, keyboard and screen
 * reader all work as they would on plain HTML. A bar along the bottom says
 * what to do and holds Close (and, on a phone, previous and next).
 */

const store = useAppStore()
const sets = SET_REGISTRY.filter((s) => PACK_IMAGES[s.id])

const opening = computed(() => store.packOpeningPhase !== 'idle')
const focusIndex = computed(() =>
  Math.max(
    0,
    sets.findIndex((s) => s.id === store.packPickerFocus),
  ),
)

const dialogRef = ref<HTMLElement | null>(null)

function packButton(i: number) {
  return dialogRef.value?.querySelector<HTMLButtonElement>(`[data-pack="${sets[i]?.id}"]`) ?? null
}

/** Move to the neighbouring pack (wrapping), and focus it when focus is on a pack. */
function step(dir: number) {
  if (opening.value) return
  const i = (focusIndex.value + dir + sets.length) % sets.length
  store.packPickerFocus = sets[i]!.id
  packButton(i)?.focus()
}

function close() {
  if (opening.value) return
  store.toggleBoosterModal()
}

function choose(setId: string) {
  if (opening.value) return
  store.openPack(setId)
}

function onKeydown(e: KeyboardEvent) {
  if (!store.showBoosterModal) return
  const keys: Record<string, () => void> = {
    Escape: close,
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
  }
  const run = keys[e.key]
  if (!run) return
  // The picker is on top: it takes these keys before the scene or the prompt card see them
  e.stopImmediatePropagation()
  e.preventDefault()
  run()
}

// Capture phase, so this runs ahead of the other window-level key handlers
onMounted(() => window.addEventListener('keydown', onKeydown, true))
onUnmounted(() => window.removeEventListener('keydown', onKeydown, true))

// Focus the current set's pack when the picker opens, and the set button again when it closes
watch(
  () => store.showBoosterModal,
  async (open) => {
    await nextTick()
    if (open) packButton(focusIndex.value)?.focus({ preventScroll: true })
    else document.querySelector<HTMLElement>('.set-btn')?.focus({ preventScroll: true })
  },
)

/** Mouse hover and keyboard focus both lift a pack; leaving keeps the last one on a phone. */
function hover(setId: string | null) {
  if (opening.value || (setId === null && store.packPickerSingle)) return
  // Leaving a pack with the mouse goes back to the one with keyboard focus
  const focused = (document.activeElement as HTMLElement | null)?.dataset.pack ?? null
  store.packPickerFocus = setId ?? focused
}

// A horizontal swipe brings the next pack to the middle on a phone
let swipeX: number | null = null
function onPointerDown(e: PointerEvent) {
  if (e.pointerType === 'touch') swipeX = e.clientX
}
function onPointerUp(e: PointerEvent) {
  if (swipeX === null) return
  const dx = e.clientX - swipeX
  swipeX = null
  if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1)
}

const hint = computed(() => {
  if (store.packOpeningPhase === 'waiting-load') return 'Loading cards…'
  if (opening.value) return 'Opening…'
  if (store.isMobile) return 'Swipe to browse · Tap the pack to open it'
  return store.packPickerSingle
    ? '← → to browse · Enter opens'
    : 'Choose a pack to open · ← → and Enter · Esc closes'
})
</script>

<template>
  <div
    v-if="store.showBoosterModal"
    ref="dialogRef"
    class="picker"
    :class="{ 'picker--opening': opening, 'picker--single': store.packPickerSingle }"
    role="dialog"
    aria-modal="true"
    aria-label="Choose a set"
    @click.self="close"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
  >
    <button
      v-for="(set, i) in sets"
      :key="set.id"
      class="pack"
      :class="{ 'pack--focus': i === focusIndex }"
      :data-pack="set.id"
      :disabled="opening"
      :aria-pressed="set.id === store.currentSetId"
      :aria-label="
        set.id === store.currentSetId ? `Open ${set.label} again, showing now` : `Open ${set.label}`
      "
      @click="choose(set.id)"
      @mouseenter="hover(set.id)"
      @mouseleave="hover(null)"
      @focus="hover(set.id)"
    >
      <span class="pack-name" aria-hidden="true">
        {{ set.label }}
        <span v-if="set.id === store.currentSetId" class="pack-now">Showing now</span>
      </span>
    </button>

    <div class="picker-bar">
      <button
        v-if="store.packPickerSingle"
        class="bar-btn"
        aria-label="Previous pack"
        :disabled="opening"
        @click="step(-1)"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <p class="picker-hint" role="status">{{ hint }}</p>
      <button
        v-if="store.packPickerSingle"
        class="bar-btn"
        aria-label="Next pack"
        :disabled="opening"
        @click="step(1)"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
      <button class="bar-btn close-btn" :disabled="opening" @click="close">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
        <span>Close</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Transparent: the packs are in the box behind it */
.picker {
  position: fixed;
  inset: 0;
  z-index: 70;
  touch-action: pan-y;
}

/* Lies over its pack in the box; syncPicker writes where */
.pack {
  position: absolute;
  left: calc(var(--x, -999px) - var(--w, 44px) / 2);
  top: calc(var(--y, -999px) - var(--h, 44px) / 2);
  width: max(44px, var(--w, 44px));
  height: max(44px, var(--h, 44px));
  padding: 0;
  border: none;
  border-radius: var(--r-inner);
  background: transparent;
  cursor: pointer;
}

.pack:focus-visible {
  outline: var(--focus);
  outline-offset: 6px;
}

.pack:disabled {
  cursor: default;
}

.pack-name {
  position: absolute;
  top: calc(100% + 10px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 3px 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.92);
  font: 700 13px var(--font);
  color: var(--ink);
  white-space: nowrap;
  pointer-events: none;
}

.pack-now {
  font-weight: 500;
  font-size: 12px;
  color: var(--ink-soft);
}

.pack-now::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 5px;
  border-radius: 50%;
  background: var(--pika);
  box-shadow: 0 0 0 1px var(--ink);
  vertical-align: 1px;
}

.picker--opening .pack-name {
  opacity: 0;
}

/* One at a time: only the pack in the middle carries its name and takes clicks */
.picker--single .pack:not(.pack--focus) {
  pointer-events: none;
}

.picker--single .pack:not(.pack--focus) .pack-name {
  display: none;
}

.picker-bar {
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px;
  border: var(--line);
  border-radius: var(--r-panel);
  background: var(--paper);
  box-shadow: var(--lift);
  max-width: calc(100vw - 24px);
}

.picker-hint {
  margin: 0;
  padding: 0 12px;
  font: 500 14px var(--font);
  color: var(--ink-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 44px;
  height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline);
  border-radius: var(--r-control);
  background: var(--well);
  font: 700 14px var(--font);
  color: var(--ink);
  cursor: pointer;
}

.bar-btn svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.bar-btn:hover:not(:disabled) {
  border-color: var(--blue);
}

.bar-btn:focus-visible {
  outline: var(--focus);
  outline-offset: 2px;
}

.bar-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

@media (max-width: 768px) {
  .picker-bar {
    bottom: calc(12px + env(safe-area-inset-bottom));
  }

  .picker-hint {
    font-size: 13px;
    padding: 0 4px;
  }

  .close-btn span {
    display: none;
  }
}
</style>
