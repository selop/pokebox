<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '@/stores/app'
import { CARD_CATALOG, cardName, SET_REGISTRY } from '@/data/cardCatalog'

// Names the card in front and carries the one action that belongs to the
// current view: slideshow (single), Close (inspecting a fan card), or
// pausing the rotation (carousel).

const store = useAppStore()

const setLabel = (id: string) => SET_REGISTRY.find((s) => s.id === id)?.label ?? ''

const kind = computed<'inspect' | 'single' | 'carousel' | null>(() => {
  if (store.inspectedCardId) return 'inspect'
  if (store.cardDisplayMode === 'single' || store.cardDisplayMode === 'carousel') {
    return store.cardDisplayMode
  }
  return null
})

const card = computed(() => {
  if (kind.value === 'carousel') {
    const hero = store.carouselHeroCatalog[store.carouselIndex]
    return hero && { name: cardName(hero), set: setLabel(hero.setId), id: hero.originalCardId }
  }
  const id = store.inspectedCardId ?? store.currentCardId
  const entry = CARD_CATALOG.value.find((c) => c.id === id)
  return entry && { name: cardName(entry), set: setLabel(store.currentSetId), id: entry.id }
})
</script>

<template>
  <!-- With the Tune drawer open there is no room beside the card, so the
       caption drops its side placement and joins the bottom stack -->
  <section
    v-if="kind && card"
    class="caption"
    :class="store.tunePage ? 'caption--inline' : `caption--${kind}`"
    aria-label="Current card"
  >
    <div class="caption-text">
      <h1>{{ card.name }}</h1>
      <p>{{ card.set }} · #{{ card.id }}</p>
    </div>

    <div class="caption-actions">
      <template v-if="kind === 'inspect'">
        <button class="caption-btn close-inspect" @click="store.closeInspect()">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
          <span>Close</span>
        </button>
      </template>
      <template v-else-if="kind === 'single'">
        <button class="caption-btn slideshow-btn" @click="store.toggleSlideshow()">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
            <path :d="store.isSlideshowActive ? 'M7 7h10v10H7Z' : 'M8 5v14l11-7Z'" />
          </svg>
          <span>{{ store.isSlideshowActive ? 'Stop slideshow' : 'Play slideshow' }}</span>
        </button>
      </template>
      <template v-else>
        <button class="caption-btn" @click="store.isCarouselPaused = !store.isCarouselPaused">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
            <path :d="store.isCarouselPaused ? 'M8 5v14l11-7Z' : 'M8 5v14M16 5v14'" />
          </svg>
          <span>{{ store.isCarouselPaused ? 'Resume rotation' : 'Pause rotation' }}</span>
        </button>
      </template>
    </div>

    <p v-if="kind === 'inspect'" class="caption-hint">Or press Esc, or click outside the card.</p>
  </section>
</template>

<style scoped>
.caption {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 20px;
  max-width: 100%;
  box-sizing: border-box;
  padding: 12px 16px;
  border-radius: 16px;
  /* The scene behind is busy, so the text gets its own ground */
  background: rgba(28, 26, 24, 0.88);
  border: 1px solid #3a362f;
  pointer-events: auto;
  color: #f3efe8;
  font-family:
    Inter,
    system-ui,
    -apple-system,
    'Segoe UI',
    sans-serif;
}

h1 {
  margin: 0;
  font:
    700 22px 'Syne',
    sans-serif;
}

p {
  margin: 2px 0 0;
  font-size: 14px;
  color: #b8b2a7;
}

.caption-hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.4;
}

.caption-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.caption-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 14px;
  border-radius: 10px;
  background: #0d0c0b;
  border: 1px solid #3a362f;
  color: inherit;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.caption-btn:hover {
  border-color: #5a544a;
}

.caption-btn:focus-visible {
  outline: 2px solid #3ddbc0;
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

/* Room beside the card: single sits to its left, inspect to its right.
   The card is 85% of the viewport height tall, so half its width is ~30.5vh. */
@media (min-width: 769px) and (min-aspect-ratio: 13/10) {
  .caption--single,
  .caption--inspect {
    position: fixed;
    top: 50%;
    width: 240px;
    padding: 16px;
    transform: translateY(-50%);
    flex-direction: column;
    gap: 12px;
  }

  .caption--single {
    right: calc(50% + 30.5vh + 32px);
    align-items: flex-end;
    text-align: right;
  }

  .caption--single .caption-actions {
    justify-content: flex-end;
  }

  .caption--inspect {
    left: calc(50% + 30.5vh + 40px);
    align-items: flex-start;
  }

  .caption--single h1,
  .caption--inspect h1 {
    font-size: 24px;
  }

  .caption--single p,
  .caption--inspect p {
    margin-top: 4px;
  }
}

@media (max-width: 768px) {
  .caption {
    width: 100%;
    justify-content: space-between;
    padding: 8px 8px 8px 14px;
  }

  h1 {
    font-size: 17px;
  }

  .caption-btn {
    padding: 0 12px;
  }
}
</style>
