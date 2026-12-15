<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import { CARD_CATALOG, cardName, loadSetCatalog, SET_REGISTRY } from '@/data/cardCatalog'
import { pageCount, stepView, viewLabel, viewStart } from '@/data/binderPages'
import type { CardDisplayMode } from '@/types'

// The one set of browsing controls, the same in every view: previous card,
// view switch, search across all sets, share, next card. In the binder,
// previous and next turn the page and a label says which page is open.

const store = useAppStore()

// --- View switch ---
// Phones get the swipeable stack where desktop gets the fan
const views = computed<{ value: CardDisplayMode; label: string }[]>(() => [
  store.isMobile ? { value: 'stack', label: 'Stack' } : { value: 'fan', label: 'Fan' },
  { value: 'single', label: 'Single' },
  { value: 'binder', label: 'Binder' },
])

const inBinder = computed(() => store.cardDisplayMode === 'binder')
const pageLabel = computed(() =>
  viewLabel(store.binderPage, CARD_CATALOG.value.length, store.isMobile),
)
// In the binder, previous/next say so when the first or last page is open
const binderAtEnd = (dir: number) => {
  if (!inBinder.value || store.inspectedCardId) return false
  const n = CARD_CATALOG.value.length
  return stepView(store.binderPage, dir, n, store.isMobile) === viewStart(store.binderPage, n, store.isMobile)
}
const atFirst = computed(() => binderAtEnd(-1))
const atLast = computed(() => binderAtEnd(1))
const shortPageLabel = computed(
  () =>
    `${viewStart(store.binderPage, CARD_CATALOG.value.length, true) + 1}/${pageCount(CARD_CATALOG.value.length)}`,
)
const prevLabel = computed(() =>
  !inBinder.value || store.inspectedCardId ? 'Previous card' : 'Previous page',
)
const nextLabel = computed(() =>
  !inBinder.value || store.inspectedCardId ? 'Next card' : 'Next page',
)

function setView(mode: CardDisplayMode) {
  if (mode === store.cardDisplayMode) {
    // Fan and stack show a random hand: choosing them again deals a new one
    if (mode === 'fan' || mode === 'stack') store.randomizeSeed()
    return
  }
  store.cardDisplayMode = mode
}

// --- Search across all sets ---
interface SearchEntry {
  setId: string
  setLabel: string
  id: string
  name: string
  front: string
}

const MAX_RESULTS = 20
const query = ref('')
const isOpen = ref(false)
const activeIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)
const searchRef = ref<HTMLElement | null>(null)
const allCards = shallowRef<SearchEntry[] | null>(null)
let loadingAll: Promise<void> | null = null

/** Fetch every set's catalog the first time the search box is used. */
function loadAllSets() {
  loadingAll ??= Promise.all(
    SET_REGISTRY.map(async (set) => {
      // A set whose JSON fails to load just contributes no results
      const cards = await loadSetCatalog(set.id).catch(() => [])
      return cards.map((c) => ({
        setId: set.id,
        setLabel: set.label,
        id: c.id,
        name: cardName(c),
        front: c.front,
      }))
    }),
  ).then((perSet) => {
    allCards.value = perSet.flat()
  })
}

/** Matches by name or card number, the current set's cards first. */
const matches = computed(() => {
  const q = query.value.toLowerCase().trim()
  if (!q || !allCards.value) return []
  const num = q.replace(/^#/, '')
  const found = allCards.value.filter(
    (c) => c.name.toLowerCase().includes(q) || c.id.toLowerCase().startsWith(num),
  )
  const here = (c: SearchEntry) => c.setId === store.currentSetId
  return [...found.filter(here), ...found.filter((c) => !here(c))]
})
const results = computed(() => matches.value.slice(0, MAX_RESULTS))
const showResults = computed(() => isOpen.value && query.value.trim() !== '')

watch(query, () => {
  activeIndex.value = 0
  isOpen.value = true
})

function onSearchFocus() {
  loadAllSets()
  isOpen.value = true
}

function closeSearch() {
  isOpen.value = false
  inputRef.value?.blur()
}

function selectResult(entry: SearchEntry | undefined) {
  if (!entry) return
  query.value = ''
  closeSearch()
  store.goToCard(entry.setId, entry.id)
}

function onSearchKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Keep Esc from also dismissing the head-tracking prompt
    e.stopPropagation()
    closeSearch()
  } else if (e.key === 'Enter') {
    selectResult(results.value[activeIndex.value])
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const n = results.value.length
    if (n === 0) return
    e.preventDefault()
    activeIndex.value = (activeIndex.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
  }
}

function onPointerDown(e: PointerEvent) {
  if (!searchRef.value?.contains(e.target as Node)) isOpen.value = false
}

function onGlobalKeydown(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement).tagName
  if (e.key !== '/' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  e.preventDefault()
  inputRef.value?.focus()
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('keydown', onGlobalKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown)
  window.removeEventListener('keydown', onGlobalKeydown)
})

// --- Share ---
const linkCopied = ref(false)

async function copyToClipboard(url: string) {
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    // Clipboard API blocked (e.g. PWA standalone) — legacy fallback
    const ta = document.createElement('textarea')
    ta.value = url
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
  }
  linkCopied.value = true
  setTimeout(() => (linkCopied.value = false), 2000)
}

async function shareCard() {
  const url = store.shareUrl()
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Pokebox', url })
    } catch (err) {
      // User cancelled — do nothing; any other error — fall back to clipboard
      if (err instanceof DOMException && err.name === 'AbortError') return
      await copyToClipboard(url)
    }
  } else {
    await copyToClipboard(url)
  }
}

// --- Hint line (desktop only) ---
const hint = computed(() => {
  if (store.inspectedCardId) return 'Arrow keys change card · Esc or a click outside the card closes it'
  switch (store.cardDisplayMode) {
    case 'binder':
      return 'Arrow keys turn the page · ↑ ↓ pick a card, Enter or a click takes it out · / to search'
    case 'fan':
      return `${store.isTrackingActive ? 'Move your head' : 'Move the mouse'} to look around · Click a card to inspect · Arrow keys pick a card`
    default:
      return `Arrow keys change card · / to search · Space plays ${store.slideshowHighlights ? 'the highlights' : 'the slideshow'}`
  }
})

// --- Slideshow (single view): the set's highlights by default, every card if Tune says so ---
/** Labelled with what it will do, like "Dim lights". */
const shadowboxLabel = computed(() => (store.shadowboxOn ? 'Flat card' : 'Shadowbox'))

const slideshowLabel = computed(
  () =>
    `${store.isSlideshowActive ? 'Stop' : 'Play'} ${store.slideshowHighlights ? 'highlights' : 'slideshow'}`,
)
</script>

<template>
  <div class="dock-wrap">
    <Transition name="copied">
      <p v-if="linkCopied" class="copied" role="status">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24">
          <path d="m5 12 5 5 9-10" />
        </svg>
        <span>Link to this {{ inBinder && !store.inspectedCardId ? 'page' : 'card' }} copied</span>
      </p>
    </Transition>

    <!-- mousedown.prevent on the buttons: a mouse click leaves keyboard focus alone, so Space and the arrow keys keep driving the scene -->
    <!-- In single view on a wide screen, previous and next sit beside the card
         (not while the Tune drawer covers the right-hand side). In solid mode they
         and the dock are objects in the box (buildControls): the buttons stay on
         top of them, transparent, and the scene moves the arrows over their tiles. -->
    <nav
      class="dock"
      :class="{
        'dock--side-arrows': store.cardDisplayMode === 'single' && !store.tunePage,
        'dock--in-scene': store.sceneControls,
      }"
      aria-label="Browse cards"
      data-scene-control="dock"
    >
      <button
        class="dock-btn dock-btn--icon dock-prev"
        data-scene-control="prev"
        :aria-label="prevLabel"
        :aria-disabled="atFirst || undefined"
        @mousedown.prevent
        @click="store.stepCard(-1)"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      </button>

      <div class="views" role="group" aria-label="View">
        <button
          v-for="view in views"
          :key="view.value"
          class="view-btn"
          :aria-pressed="store.cardDisplayMode === view.value"
          @mousedown.prevent
          @click="setView(view.value)"
        >
          {{ view.label }}
        </button>
      </div>

      <p v-if="inBinder" class="page-label" aria-live="polite">
        <span :class="{ 'visually-hidden': store.isMobile }">{{ pageLabel }}</span>
        <span v-if="store.isMobile" aria-hidden="true">{{ shortPageLabel }}</span>
      </p>

      <div ref="searchRef" class="search">
        <div
          v-if="showResults"
          id="dock-search-results"
          class="results"
          role="listbox"
          aria-label="Search results"
          @mousedown.prevent
        >
          <p class="results-count">
            <template v-if="!allCards">Loading sets…</template>
            <template v-else-if="matches.length === 0">No cards found</template>
            <template v-else>
              {{ matches.length }} {{ matches.length === 1 ? 'card' : 'cards' }} across all sets
            </template>
          </p>
          <button
            v-for="(card, i) in results"
            :key="`${card.setId}:${card.id}`"
            class="result"
            :class="{ 'result--active': i === activeIndex }"
            role="option"
            :aria-selected="i === activeIndex"
            @mousemove="activeIndex = i"
            @click="selectResult(card)"
          >
            <img :src="card.front" alt="" class="result-thumb" loading="lazy" />
            <span class="result-text">
              <span class="result-name">{{ card.name }}</span>
              <span class="result-set">{{ card.setLabel }} · #{{ card.id }}</span>
            </span>
          </button>
        </div>
        <label class="search-field">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="6" />
            <path d="m20 20-4.5-4.5" />
          </svg>
          <input
            ref="inputRef"
            v-model="query"
            type="search"
            :placeholder="store.isMobile || store.viewportWidth <= 768 ? 'Search' : 'Search all sets'"
            aria-label="Search all sets"
            role="combobox"
            aria-controls="dock-search-results"
            :aria-expanded="showResults"
            autocomplete="off"
            @focus="onSearchFocus"
            @keydown="onSearchKeydown"
          />
        </label>
      </div>

      <button class="dock-btn" aria-label="Share" @mousedown.prevent @click="shareCard">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
          <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
        </svg>
        <span class="share-label">Share</span>
      </button>

      <button
        v-if="store.canShadowbox"
        class="dock-btn shadowbox-btn"
        :aria-label="shadowboxLabel"
        @mousedown.prevent
        @click="store.toggleShadowbox()"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path v-if="store.shadowboxOn" d="M5 4h14v16H5Z" />
          <template v-else>
            <path d="M4 7h11v13H4Z" />
            <path d="M8 4h12v12" />
          </template>
        </svg>
        <span class="share-label">{{ shadowboxLabel }}</span>
      </button>

      <button
        v-if="store.cardDisplayMode === 'single'"
        class="dock-btn slideshow-btn"
        :aria-label="slideshowLabel"
        @mousedown.prevent
        @click="store.toggleSlideshow()"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path :d="store.isSlideshowActive ? 'M7 7h10v10H7Z' : 'M8 5v14l11-7Z'" />
        </svg>
        <span class="share-label">{{ slideshowLabel }}</span>
      </button>

      <button
        class="dock-btn dock-btn--icon dock-next"
        data-scene-control="next"
        :aria-label="nextLabel"
        :aria-disabled="atLast || undefined"
        @mousedown.prevent
        @click="store.stepCard(1)"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </button>
    </nav>

    <p class="hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.dock-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  max-width: 100%;
  pointer-events: auto;
  color: var(--ink);
  font-family: var(--font);
  font-size: 14px;
}

svg {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

button,
input {
  font: inherit;
  color: inherit;
}

button {
  cursor: pointer;
}

button:focus-visible {
  outline: var(--focus);
  outline-offset: 2px;
}

.dock {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  max-width: 100%;
  box-sizing: border-box;
  padding: 8px;
  border-radius: var(--r-panel);
  background: var(--paper);
  border: var(--line);
  box-shadow: var(--lift);
}

.dock-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 44px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--r-control);
  background: transparent;
  font-weight: 500;
}

.dock-btn--icon {
  width: 44px;
  padding: 0;
}

.dock-btn:hover,
.view-btn:hover {
  background: var(--well-hover);
}

.views {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: var(--r-control);
  background: var(--well);
}

.view-btn {
  height: 44px;
  padding: 0 16px;
  border: 0;
  border-radius: var(--r-inner);
  background: transparent;
  font-weight: 500;
}

.view-btn[aria-pressed='true'] {
  background: var(--pika);
  box-shadow: inset 0 0 0 2px var(--ink);
  color: var(--ink);
  font-weight: 600;
}

.page-label {
  margin: 0;
  font-variant-numeric: tabular-nums;
  padding: 0 6px;
  font-weight: 700;
  white-space: nowrap;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.dock-btn[aria-disabled='true'] {
  opacity: 0.4;
}

.search {
  position: relative;
}

.search-field {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 12px;
  box-sizing: border-box;
  border-radius: var(--r-control);
  background: var(--well);
  border: 2px solid var(--hairline);
  color: var(--ink-soft);
  cursor: text;
}

.search-field:focus-within {
  outline: var(--focus);
  outline-offset: -1px;
}

.search-field input {
  width: 180px;
  min-width: 0;
  background: transparent;
  border: 0;
  outline: 0;
  color: var(--ink);
}

.search-field input::placeholder {
  color: var(--ink-soft);
  opacity: 1;
}

.search-field input::-webkit-search-cancel-button {
  display: none;
}

.results {
  position: absolute;
  left: 0;
  bottom: calc(100% + 16px);
  width: 340px;
  max-height: min(420px, 50vh);
  overflow-y: auto;
  box-sizing: border-box;
  padding: 6px;
  border-radius: 12px;
  background: var(--paper);
  border: var(--line);
  box-shadow: var(--lift);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.results-count {
  margin: 6px 10px;
  font-size: 13px;
  color: var(--ink-soft);
}

.result {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--r-inner);
  background: transparent;
  text-align: left;
}

.result--active {
  background: var(--pika-soft);
}

.result-thumb {
  flex: none;
  width: 30px;
  height: 42px;
  object-fit: cover;
  border-radius: 4px;
  background: var(--hairline);
}

.result-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.result-name {
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result-set {
  font-size: 13px;
  color: var(--ink-soft);
}

.copied {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  margin: 0;
  padding: 0 14px;
  border-radius: 18px;
  background: var(--pika);
  border: var(--line);
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
}

.copied svg {
  stroke-width: 2;
}

.copied-enter-active,
.copied-leave-active {
  transition: opacity 0.2s ease;
}

.copied-enter-from,
.copied-leave-to {
  opacity: 0;
}

.hint {
  margin: 0;
  padding: 4px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.92);
  text-align: center;
  font-size: 13px;
  color: var(--ink-soft);
}

/* Single view with room beside the card: previous on its left, next on its right.
   The card is 85% of the viewport height tall, so half its width is ~30.5vh. */
@media (min-width: 769px) and (min-aspect-ratio: 13/10) {
  .dock--side-arrows .dock-prev,
  .dock--side-arrows .dock-next {
    position: fixed;
    top: 50%;
    width: 56px;
    height: 56px;
    transform: translateY(-50%);
    border-radius: var(--r-panel);
    background: var(--paper);
    border: var(--line);
    box-shadow: var(--lift);
  }

  .dock--side-arrows .dock-prev {
    right: calc(50% + 30.5vh + 32px);
  }

  .dock--side-arrows .dock-next {
    left: calc(50% + 30.5vh + 32px);
  }

  .dock--side-arrows .dock-prev:hover,
  .dock--side-arrows .dock-next:hover {
    background: var(--well-hover);
    border-color: var(--blue);
  }

  .dock--side-arrows .dock-prev svg,
  .dock--side-arrows .dock-next svg {
    width: 24px;
    height: 24px;
  }
}

/* Objects in the box draw the dock and the arrows; the buttons only carry the labels and take the input */
@media (min-width: 769px) and (min-aspect-ratio: 13/10) {
  .dock--in-scene {
    background: transparent;
    border-color: transparent;
    box-shadow: none;
  }

  .dock--in-scene .dock-prev,
  .dock--in-scene .dock-next {
    left: var(--x);
    top: var(--y);
    right: auto;
    width: var(--size);
    height: var(--size);
    transform: translate(-50%, -50%);
    border: 0;
    background: transparent;
    box-shadow: none;
    color: transparent;
  }

  .dock--in-scene .dock-prev:hover,
  .dock--in-scene .dock-next:hover {
    background: transparent;
  }
}

@media (max-width: 768px) {
  .dock-wrap,
  .dock {
    width: 100%;
  }

  .dock {
    flex-wrap: wrap;
    gap: 8px 4px;
  }

  /* View switch on its own row, then previous · search · share · next */
  .views {
    order: -1;
    flex: 0 0 100%;
    box-sizing: border-box;
  }

  .view-btn {
    flex: 1;
    height: 44px;
    padding: 0;
  }

  .search {
    position: static;
    flex: 1;
    min-width: 0;
    container-type: inline-size;
  }

  .search-field input {
    width: 100%;
    /* 16px keeps iOS from zooming the page on focus */
    font-size: 16px;
  }

  /* Too narrow for the word (a small phone, single view's extra button): the magnifier alone says search */
  @container (max-width: 100px) {
    .search-field input::placeholder {
      color: transparent;
    }
  }

  /* While searching, the field takes the row; the arrows and the page label come back on leaving it */
  .dock:has(.search:focus-within) :is(.dock-prev, .dock-next, .page-label, .slideshow-btn, .shadowbox-btn) {
    display: none;
  }

  .results {
    right: 0;
    bottom: calc(100% + 8px);
    width: auto;
    max-height: 40vh;
  }

  .dock-btn {
    width: 44px;
    padding: 0;
  }

  .share-label,
  .hint {
    display: none;
  }
}
</style>
