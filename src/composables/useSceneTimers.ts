import { watch } from 'vue'
import type { useAppStore } from '@/stores/app'
import type { CardNavigator } from '@/three/CardNavigator'

/**
 * Manages the slideshow and carousel auto-advance timers.
 * Extracted from useThreeScene for single responsibility.
 */
export function useSceneTimers(
  store: ReturnType<typeof useAppStore>,
  cardNavigator: CardNavigator,
): { resetCarouselTimer: () => void; dispose: () => void } {
  let slideshowInterval: ReturnType<typeof setInterval> | null = null
  let carouselInterval: ReturnType<typeof setInterval> | null = null

  watch(
    () => store.isSlideshowActive,
    (active) => {
      if (slideshowInterval) {
        clearInterval(slideshowInterval)
        slideshowInterval = null
      }
      if (active && store.cardDisplayMode === 'single') {
        slideshowInterval = setInterval(() => {
          if (store.cardDisplayMode !== 'single') {
            clearInterval(slideshowInterval!)
            slideshowInterval = null
            store.isSlideshowActive = false
            return
          }
          cardNavigator.navigate(1)
        }, 3000)
      }
    },
    { flush: 'sync' },
  )

  function advanceUnlessPaused() {
    if (!store.isCarouselPaused) store.advanceCarousel(1)
  }

  function resetCarouselTimer() {
    if (carouselInterval) {
      clearInterval(carouselInterval)
      carouselInterval = null
    }
    if (store.cardDisplayMode === 'carousel') {
      carouselInterval = setInterval(advanceUnlessPaused, 5500)
    }
  }

  // Hero showcase: entering it means the carousel view
  watch(
    () => store.isHeroShowcaseActive,
    (active) => {
      if (active) store.cardDisplayMode = 'carousel'
    },
    { immediate: true },
  )

  // Auto-advance runs while the carousel shows (immediate: the view can be restored on load)
  watch(() => store.cardDisplayMode === 'carousel', resetCarouselTimer, { immediate: true })

  function dispose() {
    if (slideshowInterval) clearInterval(slideshowInterval)
    if (carouselInterval) clearInterval(carouselInterval)
  }

  return { resetCarouselTimer, dispose }
}
