import { watch } from 'vue'
import type { useAppStore } from '@/stores/app'
import type { CardNavigator } from '@/three/CardNavigator'

/**
 * Runs the slideshow in single view.
 * Extracted from useThreeScene for single responsibility.
 */
export function useSceneTimers(
  store: ReturnType<typeof useAppStore>,
  cardNavigator: CardNavigator,
): { dispose: () => void } {
  let slideshowInterval: ReturnType<typeof setInterval> | null = null

  /** One slideshow step: the next highlight of the set, or simply the next card. */
  function advance() {
    const ids = store.slideshowHighlights ? store.highlightIds : []
    if (ids.length === 0) {
      cardNavigator.navigate(1)
      return
    }
    // A card that isn't a highlight (indexOf = -1) leads into the first one
    cardNavigator.goTo(ids[(ids.indexOf(store.currentCardId) + 1) % ids.length]!)
  }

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
          advance()
        }, 3000)
      }
    },
    { flush: 'sync' },
  )

  function dispose() {
    if (slideshowInterval) clearInterval(slideshowInterval)
  }

  return { dispose }
}
