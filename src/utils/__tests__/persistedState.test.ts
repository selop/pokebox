import { describe, it, expect, beforeEach } from 'vitest'
import { nextTick } from 'vue'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import { SET_REGISTRY } from '@/data/cardCatalog'
import { loadPersistedState, mergeKnown, savePersistedState } from '@/utils/persistedState'

const KEY = 'pokebox.state.v1'

describe('mergeKnown', () => {
  it('copies known keys of the same type, recursing into objects', () => {
    const target = { a: 1, b: 'x', nested: { c: true, d: 2 } }
    mergeKnown(target, { a: 5, b: 7, extra: 1, nested: { c: false, d: 'no' } })
    expect(target).toEqual({ a: 5, b: 'x', nested: { c: false, d: 2 } })
    expect('extra' in target).toBe(false)
  })

  it('rejects non-finite numbers and non-objects', () => {
    const target = { a: 1 }
    mergeKnown(target, { a: Number.NaN })
    mergeKnown(target, 'garbage')
    mergeKnown(target, null)
    expect(target.a).toBe(1)
  })
})

describe('loadPersistedState', () => {
  beforeEach(() => localStorage.clear())

  it('returns null for missing or corrupt data', () => {
    expect(loadPersistedState()).toBeNull()
    localStorage.setItem(KEY, '{not json')
    expect(loadPersistedState()).toBeNull()
    localStorage.setItem(KEY, '[1,2]')
    expect(loadPersistedState()).toBeNull()
  })

  it('round-trips', () => {
    savePersistedState({ isDimmed: true })
    expect(loadPersistedState()).toEqual({ isDimmed: true })
  })
})

describe('store persistence', () => {
  const otherSet = SET_REGISTRY[SET_REGISTRY.length - 1]!.id

  beforeEach(() => {
    localStorage.clear()
    window.history.replaceState(null, '', '/')
    setActivePinia(createPinia())
  })

  it('restores settings, calibration, view and position', () => {
    savePersistedState({
      config: { screenWidthCm: 42, lights: { ambientIntensity: 0.1 }, bogus: 1 },
      cardTransform: { z: 3 },
      renderMode: 'xray',
      isDimmed: true,
      isIdleFloatActive: false,
      cardDisplayMode: 'single',
      setId: otherSet,
      cardId: '017',
    })
    const store = useAppStore()
    store.enablePersistence()
    expect(store.config.screenWidthCm).toBe(42)
    expect(store.config.lights.ambientIntensity).toBe(0.1)
    expect(store.cardTransform.z).toBe(3)
    expect(store.renderMode).toBe('xray')
    expect(store.isDimmed).toBe(true)
    expect(store.isIdleFloatActive).toBe(false)
    expect(store.cardDisplayMode).toBe('single')
    expect(store.currentSetId).toBe(otherSet)
    expect(store.currentCardId).toBe('017')
  })

  it('falls back to the fan when an older build saved the removed carousel view', () => {
    savePersistedState({ cardDisplayMode: 'carousel', slideshowHighlights: false })
    const store = useAppStore()
    store.enablePersistence()
    expect(store.cardDisplayMode).toBe('fan')
    expect(store.slideshowHighlights).toBe(false)
  })

  it('ignores invalid saved values', () => {
    // 'stack' is a real view, but a phone-only one
    savePersistedState({ renderMode: 'neon', cardDisplayMode: 'stack', setId: 'nope' })
    const store = useAppStore()
    const defaultSet = store.currentSetId
    store.enablePersistence()
    expect(store.renderMode).toBe('solid')
    expect(store.cardDisplayMode).toBe('fan')
    expect(store.currentSetId).toBe(defaultSet)
  })

  it('writes the current set and card to the address bar', async () => {
    const store = useAppStore()
    store.enablePersistence()
    let params = new URLSearchParams(window.location.search)
    expect(params.get('set')).toBe(store.currentSetId)
    expect(params.get('card')).toBe(store.currentCardId)

    store.currentCardId = '042'
    await nextTick()
    params = new URLSearchParams(window.location.search)
    expect(params.get('card')).toBe('042')
  })

  it('saves changes', async () => {
    const store = useAppStore()
    store.enablePersistence()
    store.isDimmed = true
    store.config.screenWidthCm = 50
    await nextTick()
    window.dispatchEvent(new Event('pagehide'))
    const saved = loadPersistedState()!
    expect(saved.isDimmed).toBe(true)
    expect((saved.config as { screenWidthCm: number }).screenWidthCm).toBe(50)
  })
})
