import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { setActivePinia, createPinia } from 'pinia'
import { readUrlParams, useAppStore, writeUrlParams } from '@/stores/app'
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

describe('binder address bar', () => {
  // A stand-in localStorage: this jsdom has none
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
    })
    window.history.replaceState(null, '', '/')
    setActivePinia(createPinia())
  })
  afterEach(() => vi.unstubAllGlobals())

  const state = (over: Partial<Parameters<typeof writeUrlParams>[1]> = {}) => ({
    setId: 'sv3-5_en',
    cardId: '025',
    mode: 'binder' as const,
    page: 2,
    inspected: null,
    ...over,
  })

  it('reads view=binder and a 1-based page, ignoring nonsense', () => {
    expect(readUrlParams('?view=binder&set=sv3-5_en&page=3')).toMatchObject({
      setId: 'sv3-5_en',
      view: 'binder',
      page: 2,
      cardId: null,
    })
    expect(readUrlParams('?view=binder&page=0')).toMatchObject({ view: 'binder', page: null })
    expect(readUrlParams('?view=binder&page=x')).toMatchObject({ page: null })
    expect(readUrlParams('?view=carousel&card=025')).toMatchObject({ view: null, cardId: '025' })
    expect(readUrlParams('?view=single&card=025')).toMatchObject({ view: 'single', cardId: '025' })
  })

  it('reads tune only for a valid Tune page and never writes it back', () => {
    expect(readUrlParams('?tune=foil').tune).toBe('foil')
    expect(readUrlParams('?tune=nope').tune).toBeNull()
    expect(readUrlParams('').tune).toBeNull()
    expect(writeUrlParams(new URL('https://x/'), state()).searchParams.has('tune')).toBe(false)
  })

  it('writes the page in the binder, the card only while one is inspected', () => {
    const url = (s: ReturnType<typeof state>) =>
      Object.fromEntries(writeUrlParams(new URL('https://x/?card=001'), s).searchParams)
    expect(url(state())).toEqual({ set: 'sv3-5_en', view: 'binder', page: '3' })
    expect(url(state({ inspected: '025' }))).toEqual({
      set: 'sv3-5_en',
      view: 'binder',
      page: '3',
      card: '025',
    })
    // Leaving the binder drops view and page
    const back = writeUrlParams(
      new URL('https://x/?view=binder&page=3&set=sv3-5_en'),
      state({ mode: 'fan' }),
    )
    expect(Object.fromEntries(back.searchParams)).toEqual({ set: 'sv3-5_en', card: '025' })
  })

  it('opens the binder from a link and keeps it in the address bar and the share link', async () => {
    window.history.replaceState(null, '', '/?view=binder&set=sv3-5_en&page=3')
    const store = useAppStore()
    store.enablePersistence()
    expect(store.cardDisplayMode).toBe('binder')
    expect(store.binderPage).toBe(2)
    expect(store.binderOpenCardId).toBeNull()
    let params = new URLSearchParams(window.location.search)
    expect(params.get('view')).toBe('binder')
    expect(params.get('page')).toBe('3')
    expect(params.has('card')).toBe(false)

    store.inspectedCardId = '020'
    await nextTick()
    params = new URLSearchParams(new URL(store.shareUrl()).search)
    expect(Object.fromEntries(params)).toEqual({
      set: 'sv3-5_en',
      view: 'binder',
      page: '3',
      card: '020',
    })

    store.inspectedCardId = null
    store.cardDisplayMode = 'single'
    await nextTick()
    params = new URLSearchParams(window.location.search)
    expect(params.has('view')).toBe(false)
    expect(params.has('page')).toBe(false)
    expect(params.get('card')).toBe(store.currentCardId)
  })

  it('asks the binder to open a linked card', () => {
    window.history.replaceState(null, '', '/?view=binder&set=sv3-5_en&card=042')
    const store = useAppStore()
    expect(store.cardDisplayMode).toBe('binder')
    expect(store.binderOpenCardId).toBe('042')
  })

  it('comes back to the binder and its page after a reload', () => {
    savePersistedState({ cardDisplayMode: 'binder', binderPage: 4 })
    const store = useAppStore()
    store.enablePersistence()
    expect(store.cardDisplayMode).toBe('binder')
    expect(store.binderPage).toBe(4)
  })

  it('shows the card of a plain share link to someone who left the binder open', () => {
    savePersistedState({ cardDisplayMode: 'binder', binderPage: 4, setId: 'sv8-5_en' })
    window.history.replaceState(null, '', '/?set=sv3-5_en&card=042')
    const store = useAppStore()
    store.enablePersistence()
    expect(store.cardDisplayMode).toBe('binder')
    expect(store.binderOpenCardId).toBe('042')
    // The saved page belonged to another set
    expect(store.binderPage).toBe(0)
  })
})
