import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import { usePointerParallax } from '@/composables/usePointerParallax'
import { prefersReducedMotion } from '@/utils/reducedMotion'

function pointer(type: string, init: { x: number; y: number; id?: number; pointerType: string }) {
  const e = new MouseEvent(type, { clientX: init.x, clientY: init.y, bubbles: true })
  Object.defineProperty(e, 'pointerType', { value: init.pointerType })
  Object.defineProperty(e, 'pointerId', { value: init.id ?? 1 })
  return e
}

describe('usePointerParallax', () => {
  let store: ReturnType<typeof useAppStore>
  let canvas: HTMLElement
  let parallax: ReturnType<typeof usePointerParallax>

  beforeEach(() => {
    setActivePinia(createPinia())
    store = useAppStore()
    window.innerWidth = 1000
    window.innerHeight = 800
    canvas = document.createElement('div')
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1000, height: 800, right: 1000, bottom: 800 }) as DOMRect
    document.body.appendChild(canvas)
    parallax = usePointerParallax()
    parallax.attach(canvas)
  })

  afterEach(() => {
    parallax.detach()
    canvas.remove()
    prefersReducedMotion.value = false
  })

  it('travels less far when the system asks for reduced motion', () => {
    prefersReducedMotion.value = true
    window.dispatchEvent(pointer('pointermove', { x: 1000, y: 0, pointerType: 'mouse' }))
    expect(store.targetEye.x).toBeCloseTo(store.dimensions.screenW * 0.2)
    expect(store.targetEye.y).toBeCloseTo(store.dimensions.screenH * 0.2)
  })

  it('moves the eye with the mouse across the window', () => {
    const { screenW, screenH } = store.dimensions
    window.dispatchEvent(pointer('pointermove', { x: 1000, y: 0, pointerType: 'mouse' }))
    expect(store.targetEye.x).toBeCloseTo(screenW * 0.5)
    expect(store.targetEye.y).toBeCloseTo(screenH * 0.5)

    window.dispatchEvent(pointer('pointermove', { x: 500, y: 400, pointerType: 'mouse' }))
    expect(store.targetEye.x).toBeCloseTo(0)
    expect(store.targetEye.y).toBeCloseTo(0)
  })

  it('recentres when the mouse leaves the window', () => {
    window.dispatchEvent(pointer('pointermove', { x: 0, y: 800, pointerType: 'mouse' }))
    expect(store.targetEye.x).toBeLessThan(0)
    document.documentElement.dispatchEvent(new MouseEvent('mouseleave'))
    expect(store.targetEye.x).toBe(0)
    expect(store.targetEye.y).toBe(0)
  })

  it('moves the eye with a touch drag and eases back on release', () => {
    const { screenW } = store.dimensions
    canvas.dispatchEvent(pointer('pointerdown', { x: 500, y: 400, pointerType: 'touch' }))
    canvas.dispatchEvent(pointer('pointermove', { x: 750, y: 400, pointerType: 'touch' }))
    expect(store.targetEye.x).toBeCloseTo(screenW * 0.25)
    canvas.dispatchEvent(pointer('pointerup', { x: 750, y: 400, pointerType: 'touch' }))
    expect(store.targetEye.x).toBe(0)
  })

  it('ignores touch moves without a drag in progress', () => {
    canvas.dispatchEvent(pointer('pointermove', { x: 900, y: 100, pointerType: 'touch' }))
    expect(store.targetEye.x).toBe(0)
  })

  it('stands down while head tracking or the gyroscope is active', () => {
    store.isTrackingActive = true
    store.targetEye.x = 3
    window.dispatchEvent(pointer('pointermove', { x: 0, y: 0, pointerType: 'mouse' }))
    expect(store.targetEye.x).toBe(3)
  })
})
