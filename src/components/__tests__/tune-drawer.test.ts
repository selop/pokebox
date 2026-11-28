import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import TuneDrawer from '@/components/TuneDrawer.vue'
import { CARD_CATALOG } from '@/data/cardCatalog'
import { DEFAULT_CONFIG } from '@/data/defaults'

describe('TuneDrawer', () => {
  let store: ReturnType<typeof useAppStore>

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    store = useAppStore()
  })

  it('is closed until Tune is toggled, and Esc closes it again', async () => {
    const wrapper = mount(TuneDrawer, { attachTo: document.body })
    expect(wrapper.find('.tune-drawer').exists()).toBe(false)

    store.toggleTune()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('h2').text()).toBe('Tune')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(store.tunePage).toBeNull()
    wrapper.unmount()
  })

  it('turns a screen choice into centimetres and shows the sliders only for Custom', async () => {
    store.tunePage = 'main'
    const wrapper = mount(TuneDrawer)
    const select = wrapper.find('select')
    // The app default is one of the presets
    expect((select.element as HTMLSelectElement).value).toBe('17')
    expect(wrapper.text()).not.toContain('Width')

    await select.setValue('27')
    expect(store.config.screenHeightCm).toBe(33.62)
    expect(store.config.screenWidthCm).toBe(59.77)

    await select.setValue('custom')
    expect(wrapper.text()).toContain('Width')
    expect(store.config.screenHeightCm).toBe(33.62)
  })

  it('shows a saved size that matches no preset as Custom', () => {
    store.config.screenHeightCm = 20
    store.tunePage = 'main'
    const wrapper = mount(TuneDrawer)
    expect((wrapper.find('select').element as HTMLSelectElement).value).toBe('custom')
  })

  it('asks to turn head tracking on, and off once it runs', async () => {
    store.tunePage = 'main'
    const wrapper = mount(TuneDrawer)
    const btn = wrapper.find('.tune-status button')
    expect(wrapper.find('.tune-status-label').text()).toBe('Head tracking is off')
    await btn.trigger('click')
    expect(wrapper.emitted('enableCamera')).toHaveLength(1)

    store.isTrackingActive = true
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.tune-status-label').text()).toBe('Camera is following you')
    expect(btn.text()).toBe('Turn off')
    await btn.trigger('click')
    expect(wrapper.emitted('disableTracking')).toHaveLength(1)
  })

  it.each(['main', 'position', 'foil', 'graphics', 'tracking'] as const)(
    'labels every slider on the %s page',
    (page) => {
      store.config.dof.enabled = true
      store.config.bloom.enabled = true
      store.tunePage = page
      const wrapper = mount(TuneDrawer)
      const sliders = wrapper.findAll('input[type="range"]')
      expect(sliders.length).toBeGreaterThan(0)
      for (const slider of sliders) {
        const label = wrapper.find(`label[for="${slider.attributes('id')}"]`)
        expect(label.exists() && label.text().length > 0).toBe(true)
      }
    },
  )

  it('opens the foil page on the foil of the card in front and resets only that foil', async () => {
    CARD_CATALOG.value = [
      { id: '1', label: '#1 A', front: '', mask: '', foil: '', holoType: 'master-ball' },
    ]
    store.currentCardId = '1'
    store.tunePage = 'foil'
    const wrapper = mount(TuneDrawer)
    expect((wrapper.find('select').element as HTMLSelectElement).value).toBe('master-ball')

    const first = wrapper.find('input[type="range"]')
    const defaults = { ...DEFAULT_CONFIG.shaders.masterBall }
    await first.setValue(first.attributes('max'))
    expect(store.config.shaders.masterBall).not.toEqual(defaults)
    store.config.shaders.ultraRare.baseBrightness = 1.23

    await wrapper.findAll('.tune-btn')[1]!.trigger('click')
    expect(store.config.shaders.masterBall).toEqual(defaults)
    expect(store.config.shaders.ultraRare.baseBrightness).toBe(1.23)
  })
})
