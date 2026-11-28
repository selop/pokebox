import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import { useSceneTimers } from '@/composables/useSceneTimers'
import { CARD_CATALOG } from '@/data/cardCatalog'
import type { CardNavigator } from '@/three/CardNavigator'
import type { CardCatalogEntry, HoloType } from '@/types'

function card(id: string, holoType: HoloType): CardCatalogEntry {
  return { id, label: `#${id} Card`, front: '', mask: '', foil: '', holoType }
}

describe('slideshow', () => {
  let store: ReturnType<typeof useAppStore>
  let nav: { navigate: ReturnType<typeof vi.fn>; goTo: ReturnType<typeof vi.fn> }
  let timers: ReturnType<typeof useSceneTimers>

  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    store = useAppStore()
    // Twelve cards, of which the nine highest-numbered ultra rares are the highlights
    CARD_CATALOG.value = Array.from({ length: 12 }, (_, i) =>
      card(String(i + 1).padStart(3, '0'), i < 2 ? 'reverse-holo' : 'ultra-rare'),
    )
    store.currentSetId = 'sv5_en'
    store.cardDisplayMode = 'single'
    // The real navigator changes the card through the store; mirror that
    nav = {
      navigate: vi.fn(),
      goTo: vi.fn((id: string) => (store.currentCardId = id)),
    }
    timers = useSceneTimers(store, nav as unknown as CardNavigator)
  })

  afterEach(() => {
    timers.dispose()
    vi.useRealTimers()
  })

  it('leads from any card into the highlights and loops through them', () => {
    expect(store.highlightIds).toHaveLength(9)
    store.currentCardId = '001' // not a highlight
    store.isSlideshowActive = true

    vi.advanceTimersByTime(3000)
    expect(store.currentCardId).toBe(store.highlightIds[0])

    vi.advanceTimersByTime(3000 * 9)
    expect(store.currentCardId).toBe(store.highlightIds[0])
    expect(nav.goTo).toHaveBeenCalledTimes(10)
    expect(nav.navigate).not.toHaveBeenCalled()
  })

  it('steps through every card when highlights are switched off', () => {
    store.slideshowHighlights = false
    store.isSlideshowActive = true
    vi.advanceTimersByTime(6000)
    expect(nav.navigate.mock.calls).toEqual([[1], [1]])
    expect(nav.goTo).not.toHaveBeenCalled()
  })

  it('stops when the view leaves single', () => {
    store.isSlideshowActive = true
    store.cardDisplayMode = 'fan'
    vi.advanceTimersByTime(3000)
    expect(store.isSlideshowActive).toBe(false)
    expect(nav.goTo).not.toHaveBeenCalled()
  })
})
