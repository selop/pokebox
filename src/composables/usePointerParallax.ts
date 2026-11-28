import { useAppStore } from '@/stores/app'
import { prefersReducedMotion } from '@/utils/reducedMotion'

/**
 * Share of the screen size the eye may travel from centre in each direction.
 * Matches the gyroscope's full deflection so every input feels the same.
 */
const RANGE = 0.5

/** With "reduce motion" on, the view still answers the pointer, but gently. */
const REDUCED_MOTION_SCALE = 0.4

/** Touch drag distance, as a share of the canvas width, for full deflection. */
const DRAG_FULL_DEFLECTION = 0.5

/**
 * Default parallax input: moves the virtual eye from the mouse position
 * (hover) or from a touch drag, so the off-axis effect is visible without a
 * camera or gyroscope. It stands down while head tracking or the gyroscope
 * drives `store.targetEye`.
 *
 * Follows the attach/detach pattern of useMouseTilt.
 */
export function usePointerParallax() {
  const store = useAppStore()

  let canvas: HTMLElement | null = null
  let dragId: number | null = null
  let dragStartX = 0
  let dragStartY = 0
  let dragStartNx = 0
  let dragStartNy = 0
  // Current normalised eye offset in [-1, 1]
  let nx = 0
  let ny = 0

  function isActive(): boolean {
    return !store.isTrackingActive
  }

  function apply() {
    const dims = store.dimensions
    const range = prefersReducedMotion.value ? RANGE * REDUCED_MOTION_SCALE : RANGE
    store.targetEye.x = nx * dims.screenW * range
    store.targetEye.y = ny * dims.screenH * range
  }

  function recenter() {
    if (!isActive()) return
    nx = 0
    ny = 0
    apply()
  }

  function clamp(v: number): number {
    return Math.max(-1, Math.min(1, v))
  }

  /** Mouse and pen: tracked over the whole window, so hovering the toolbar doesn't snap the view. */
  function onWindowPointerMove(e: PointerEvent) {
    if (e.pointerType === 'touch' || !isActive()) return
    const w = window.innerWidth
    const h = window.innerHeight
    if (w === 0 || h === 0) return
    // Pointer to the right moves the eye right, which shows more of the box's left wall
    nx = clamp((e.clientX / w) * 2 - 1)
    ny = clamp(1 - (e.clientY / h) * 2)
    apply()
  }

  /** Touch: a drag on the canvas moves the eye relative to where the drag began. */
  function onPointerMove(e: PointerEvent) {
    if (e.pointerType !== 'touch' || e.pointerId !== dragId || !isActive() || !canvas) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0) return
    const span = rect.width * DRAG_FULL_DEFLECTION
    nx = clamp(dragStartNx + (e.clientX - dragStartX) / span)
    ny = clamp(dragStartNy - (e.clientY - dragStartY) / span)
    apply()
  }

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType !== 'touch' || dragId !== null) return
    dragId = e.pointerId
    dragStartX = e.clientX
    dragStartY = e.clientY
    dragStartNx = nx
    dragStartNy = ny
  }

  function onPointerEnd(e: PointerEvent) {
    if (e.pointerType !== 'touch' || e.pointerId !== dragId) return
    dragId = null
    // Ease back to the centre when the finger lifts
    recenter()
  }

  function attach(el: HTMLElement): void {
    canvas = el
    // Let touch drags reach us instead of scrolling or zooming the page
    canvas.style.touchAction = 'none'
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointerup', onPointerEnd)
    canvas.addEventListener('pointercancel', onPointerEnd)
    window.addEventListener('pointermove', onWindowPointerMove)
    // Ease back to the centre when the mouse leaves the window
    document.documentElement.addEventListener('mouseleave', recenter)
  }

  function detach(): void {
    if (!canvas) return
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointerup', onPointerEnd)
    canvas.removeEventListener('pointercancel', onPointerEnd)
    window.removeEventListener('pointermove', onWindowPointerMove)
    document.documentElement.removeEventListener('mouseleave', recenter)
    canvas = null
    dragId = null
  }

  return { attach, detach }
}
