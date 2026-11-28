import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import CardDock from '@/components/CardDock.vue'
import CardCaption from '@/components/CardCaption.vue'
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
    store.registerSceneActions({ stepCard, closeInspect: vi.fn() })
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

describe('CardCaption', () => {
  let store: ReturnType<typeof useAppStore>

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    store = useAppStore()
    catalog.CARD_CATALOG.value = SETS['sv3-5_en']!
    store.currentSetId = 'sv3-5_en'
    store.currentCardId = '133'
  })

  it('stays out of the way in the fan until a card is inspected', async () => {
    const closeInspect = vi.fn()
    store.registerSceneActions({ stepCard: vi.fn(), closeInspect })
    const wrapper = mount(CardCaption)
    expect(wrapper.find('.caption').exists()).toBe(false)

    store.inspectedCardId = '025'
    await wrapper.vm.$nextTick()
    expect(wrapper.find('h1').text()).toBe('Pikachu')
    expect(wrapper.find('.caption-text p').text()).toBe('151 · #025')
    await wrapper.find('.close-inspect').trigger('click')
    expect(closeInspect).toHaveBeenCalledOnce()
  })

  it('has no caption in single view; the slideshow button is in the dock there', async () => {
    const dock = mount(CardDock)
    expect(dock.find('.slideshow-btn').exists()).toBe(false)

    store.cardDisplayMode = 'single'
    await dock.vm.$nextTick()
    expect(mount(CardCaption).find('.caption').exists()).toBe(false)
    expect(dock.find('.dock').classes()).toContain('dock--side-arrows')
    const btn = dock.find('.slideshow-btn')
    expect(btn.text()).toBe('Play slideshow')
    await btn.trigger('click')
    expect(store.isSlideshowActive).toBe(true)
    expect(btn.text()).toBe('Stop slideshow')
  })

  it('names the centre carousel card and shares it, not the last single card', () => {
    // The carousel follows the selected set; 161 is a curated pick for this one
    catalog.CARD_CATALOG.value = [entry('001', 'Exeggcute'), entry('161', 'Umbreon ex')]
    store.currentSetId = 'sv8-5_en'
    store.currentCardId = '001'
    store.cardDisplayMode = 'carousel'
    const wrapper = mount(CardCaption)
    expect(wrapper.find('h1').text()).toBe('Umbreon ex')
    expect(wrapper.find('.caption-text p').text()).toBe('Prismatic Evolutions · #161')
    expect(new URL(store.shareUrl()).search).toBe('?set=sv8-5_en&card=161')
  })
})
