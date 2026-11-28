import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import InstructionsModal from '@/components/InstructionsModal.vue'
import StatusChip from '@/components/StatusChip.vue'
import { classifyCameraError } from '@/composables/useFaceTracking'
import { readTrackingPref, writeTrackingPref } from '@/utils/trackingPrefs'

describe('classifyCameraError', () => {
  it.each([
    ['NotAllowedError', 'camera-blocked'],
    ['SecurityError', 'camera-blocked'],
    ['NotFoundError', 'camera-missing'],
    ['OverconstrainedError', 'camera-missing'],
    ['NotReadableError', 'camera-busy'],
    ['AbortError', 'camera-busy'],
    ['NotSupportedError', 'camera-unavailable'],
    ['SomethingElse', 'camera-unavailable'],
  ])('maps %s to %s', (name, expected) => {
    expect(classifyCameraError(new DOMException('x', name))).toBe(expected)
  })

  it('treats non-errors as unavailable', () => {
    expect(classifyCameraError('nope')).toBe('camera-unavailable')
  })
})

describe('tracking prompt', () => {
  let store: ReturnType<typeof useAppStore>

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    store = useAppStore()
  })

  it('shows on a first visit and is remembered once dismissed', async () => {
    expect(store.showInstructions).toBe(true)
    const wrapper = mount(InstructionsModal, { props: { isMobile: false } })
    expect(wrapper.find('h2').text()).toBe('See the box in real 3D')
    await wrapper.find('.dismiss-btn').trigger('click')
    expect(store.showInstructions).toBe(false)
    expect(readTrackingPref()).toBe('dismissed')

    setActivePinia(createPinia())
    expect(useAppStore().showInstructions).toBe(false)
  })

  it('emits enableCamera on desktop and enableGyroscope on mobile', async () => {
    const desktop = mount(InstructionsModal, { props: { isMobile: false } })
    await desktop.find('.start-btn').trigger('click')
    expect(desktop.emitted('enableCamera')).toHaveLength(1)

    const mobile = mount(InstructionsModal, { props: { isMobile: true } })
    expect(mobile.find('.start-btn').text()).toBe('Turn on motion')
    await mobile.find('.start-btn').trigger('click')
    expect(mobile.emitted('enableGyroscope')).toHaveLength(1)
  })

  it('explains a blocked camera and offers Try again', async () => {
    store.trackingError = 'camera-blocked'
    const wrapper = mount(InstructionsModal, { props: { isMobile: false } })
    expect(wrapper.find('section').attributes('role')).toBe('alert')
    expect(wrapper.find('h2').text()).toBe('Your browser blocked the camera')
    expect(wrapper.find('.start-btn').text()).toBe('Try again')
    expect(wrapper.find('.dismiss-btn').text()).toBe('Keep using mouse')
    await wrapper.find('.start-btn').trigger('click')
    expect(wrapper.emitted('enableCamera')).toHaveLength(1)
  })

  it.each([
    ['camera-missing', 'No camera found'],
    ['camera-busy', 'Your camera is in use'],
  ] as const)('has its own message for %s', (error, title) => {
    store.trackingError = error
    const wrapper = mount(InstructionsModal, { props: { isMobile: false } })
    expect(wrapper.find('h2').text()).toBe(title)
  })

  it('hides Try again when the device has no motion sensor', () => {
    store.trackingError = 'motion-unsupported'
    const wrapper = mount(InstructionsModal, { props: { isMobile: true } })
    expect(wrapper.find('.start-btn').exists()).toBe(false)
    expect(wrapper.find('.dismiss-btn').text()).toBe('Keep dragging')
  })

  it('disables the button while the camera is starting', () => {
    store.isTrackingStarting = true
    const wrapper = mount(InstructionsModal, { props: { isMobile: false } })
    const btn = wrapper.find('.start-btn')
    expect(btn.text()).toBe('Starting camera…')
    expect(btn.attributes('disabled')).toBeDefined()
  })

  it('ignores unknown stored values', () => {
    localStorage.setItem('pokebox.trackingPrompt', 'garbage')
    expect(readTrackingPref()).toBeNull()
    writeTrackingPref('enabled')
    expect(readTrackingPref()).toBe('enabled')
  })
})

describe('StatusChip', () => {
  let store: ReturnType<typeof useAppStore>

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    store = useAppStore()
  })

  it('shows mouse parallax by default and reopens the prompt on click', async () => {
    store.showInstructions = false
    const wrapper = mount(StatusChip)
    expect(wrapper.text()).toBe('Mouse parallax')
    expect(wrapper.attributes('aria-label')).toBe('Mouse parallax. Turn on head tracking')
    await wrapper.trigger('click')
    expect(store.showInstructions).toBe(true)
  })

  it('shows the error state', () => {
    store.trackingError = 'camera-busy'
    const wrapper = mount(StatusChip)
    expect(wrapper.text()).toBe('Camera in use')
    expect(wrapper.classes()).toContain('status-chip--error')
  })

  it('shows tracking on as a status, not a button', () => {
    store.isTrackingActive = true
    store.inputMode = 'camera'
    const wrapper = mount(StatusChip)
    expect(wrapper.element.tagName).toBe('SPAN')
    expect(wrapper.text()).toBe('Head tracking on')
    expect(wrapper.classes()).toContain('status-chip--on')
  })
})
