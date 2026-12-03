import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import CardDock from '@/components/CardDock.vue'
import * as catalog from '@/data/cardCatalog'
import type { CardCatalogEntry } from '@/types'

function entry(id: string, name: string): CardCatalogEntry {
  return {
    id,
    label: `#${id} ${name}`,
    front: `${id}.webp`,
    mask: '',
    foil: '',
    holoType: 'regular-holo',
  }
}

const SETS: Record<string, CardCatalogEntry[]> = {
  'sv3-5_en': [entry('133', 'Eevee'), entry('025', 'Pikachu')],
  'sv8-5_en': [entry('074', 'Eevee'), entry('167', 'Eevee ex')],
}

describe('CardDock', () => {
  let store: ReturnType<typeof useAppStore>

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    store = useAppStore()
    vi.restoreAllMocks()
    vi.spyOn(catalog, 'loadSetCatalog').mockImplementation(async (setId) => {
      const cards = SETS[setId]
      if (!cards) throw new Error('missing set JSON')
      return cards
    })
  })

  it('switches view and deals a new fan when Fan is chosen again', async () => {
    const wrapper = mount(CardDock)
    const [fan, single] = wrapper.findAll('.view-btn')
    expect(fan!.attributes('aria-pressed')).toBe('true')

    await single!.trigger('click')
    expect(store.cardDisplayMode).toBe('single')
    expect(single!.attributes('aria-pressed')).toBe('true')

    await fan!.trigger('click')
    expect(store.cardDisplayMode).toBe('fan')
    store.sceneSeed = 1
    await fan!.trigger('click')
    expect(store.sceneSeed).not.toBe(1)
  })

  it('sends previous and next to the scene', async () => {
    const stepCard = vi.fn()
    store.registerSceneActions({ stepCard })
    const wrapper = mount(CardDock)
    await wrapper.find('[aria-label="Next card"]').trigger('click')
    await wrapper.find('[aria-label="Previous card"]').trigger('click')
    expect(stepCard.mock.calls).toEqual([[1], [-1]])
  })

  it('searches every set, lists the current set first and opens the pick', async () => {
    store.currentSetId = 'sv8-5_en'
    const wrapper = mount(CardDock)
    const input = wrapper.find('input')
    await input.trigger('focus')
    await input.setValue('eevee')
    await flushPromises()

    // Sets whose JSON fails to load are skipped, not fatal
    expect(wrapper.find('.results-count').text()).toBe('3 cards across all sets')
    expect(wrapper.findAll('.result-set').map((r) => r.text())).toEqual([
      'Prismatic Evolutions · #074',
      'Prismatic Evolutions · #167',
      '151 · #133',
    ])

    await input.trigger('keydown', { key: 'ArrowUp' })
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(store.currentSetId).toBe('sv3-5_en')
    expect(store.currentCardId).toBe('133')
    expect(store.cardDisplayMode).toBe('single')
    expect(wrapper.find('.results').exists()).toBe(false)
  })

  it('finds a card by number', async () => {
    const wrapper = mount(CardDock)
    await wrapper.find('input').trigger('focus')
    await wrapper.find('input').setValue('#025')
    await flushPromises()
    expect(wrapper.findAll('.result-name').map((r) => r.text())).toEqual(['Pikachu'])
  })
})

describe('CardDock in single view', () => {
  let store: ReturnType<typeof useAppStore>

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    store = useAppStore()
    catalog.CARD_CATALOG.value = SETS['sv3-5_en']!
    store.currentSetId = 'sv3-5_en'
    store.currentCardId = '133'
  })

  it('holds the slideshow button and moves the arrows beside the card', async () => {
    const dock = mount(CardDock)
    expect(dock.find('.slideshow-btn').exists()).toBe(false)

    store.cardDisplayMode = 'single'
    await dock.vm.$nextTick()
    expect(dock.find('.dock').classes()).toContain('dock--side-arrows')
    const btn = dock.find('.slideshow-btn')
    expect(btn.text()).toBe('Play highlights')
    await btn.trigger('click')
    expect(store.isSlideshowActive).toBe(true)
    expect(btn.text()).toBe('Stop highlights')

    store.slideshowHighlights = false
    await dock.vm.$nextTick()
    expect(btn.text()).toBe('Stop slideshow')
  })
})

// No localStorage.clear() here: the binder needs no saved state
describe('CardDock in the binder', () => {
  let store: ReturnType<typeof useAppStore>
  // 30 cards: 4 pages, two spreads on desktop
  const cards = Array.from({ length: 30 }, (_, i) =>
    entry(String(i + 1).padStart(3, '0'), `Card ${i + 1}`),
  )

  beforeEach(() => {
    setActivePinia(createPinia())
    store = useAppStore()
    vi.restoreAllMocks()
    catalog.CARD_CATALOG.value = cards
    store.currentSetId = 'sv3-5_en'
  })

  it('offers Binder in the view switch, labels the pages and turns them with previous and next', async () => {
    const stepCard = vi.fn()
    store.registerSceneActions({ stepCard })
    const dock = mount(CardDock)
    expect(dock.findAll('.view-btn').map((b) => b.text())).toEqual(['Fan', 'Single', 'Binder'])
    expect(dock.find('.page-label').exists()).toBe(false)

    await dock.findAll('.view-btn')[2]!.trigger('click')
    expect(store.cardDisplayMode).toBe('binder')
    expect(dock.findAll('.view-btn')[2]!.attributes('aria-pressed')).toBe('true')
    expect(dock.find('.page-label').text()).toBe('Pages 1–2 of 4')
    expect(dock.find('.slideshow-btn').exists()).toBe(false)
    expect(dock.find('.hint').text()).toContain('turn the page')

    await dock.find('[aria-label="Next page"]').trigger('click')
    await dock.find('[aria-label="Previous page"]').trigger('click')
    expect(stepCard.mock.calls).toEqual([[1], [-1]])

    store.binderPage = 2
    await dock.vm.$nextTick()
    expect(dock.find('.page-label').text()).toBe('Pages 3–4 of 4')

    // While a card is out of the binder, previous and next step through the cards
    store.inspectedCardId = '019'
    await dock.vm.$nextTick()
    expect(dock.find('[aria-label="Next card"]').exists()).toBe(true)
  })

  it('opens a search result on its page in the binder', async () => {
    vi.spyOn(catalog, 'loadSetCatalog').mockResolvedValue(cards)
    store.cardDisplayMode = 'binder'
    await store.goToCard('sv3-5_en', '025')
    expect(store.cardDisplayMode).toBe('binder')
    expect(store.currentCardId).toBe('025')
    // Card 25 is on page 3 (0-based 2), the first page of the second spread
    expect(store.binderPage).toBe(2)
    expect(store.binderOpenCardId).toBe('025')
  })
})
