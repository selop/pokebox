import { describe, it, expect } from 'vitest'
import { Box3, PerspectiveCamera, Scene } from 'three'
import { buildControls, fitPlinth, placeTiles, screenRect, showControls } from '@/three/buildControls'

const dims = { screenW: 49.6, screenH: 24.81, boxD: 19.8, eyeDefaultZ: 60 }
const viewport = { width: 1440, height: 720 }
const card = { x: 0, y: -0.5, z: -5, width: 15 }
const idle = { hover: false, press: false }

/** The off-axis camera of useThreeScene, eye straight in front of the screen. */
function camera(eyeX = 0) {
  const cam = new PerspectiveCamera()
  const near = 1
  const ez = dims.eyeDefaultZ
  const k = near / ez
  cam.position.set(eyeX, 0, ez)
  cam.lookAt(eyeX, 0, 0)
  cam.projectionMatrix.makePerspective(
    (-dims.screenW / 2 - eyeX) * k,
    (dims.screenW / 2 - eyeX) * k,
    (dims.screenH / 2) * k,
    (-dims.screenH / 2) * k,
    near,
    500,
  )
  cam.updateMatrixWorld()
  return cam
}

describe('buildControls', () => {
  it('stands the tiles beside the card and the plinth under the dock, inside the box', () => {
    const scene = new Scene()
    const controls = buildControls(scene, dims)
    placeTiles(controls, card, { prev: idle, next: idle }, false)
    fitPlinth(controls, dims, { left: 400, top: 620, width: 640, height: 80 }, viewport)
    showControls(controls, true)

    const prev = new Box3().setFromObject(controls.prev.mesh)
    const next = new Box3().setFromObject(controls.next.mesh)
    expect(prev.max.x).toBeLessThan(card.x - card.width / 2)
    expect(next.min.x).toBeGreaterThan(card.x + card.width / 2)

    for (const mesh of [controls.prev.mesh, controls.next.mesh, controls.plinth]) {
      const { min, max } = new Box3().setFromObject(mesh)
      expect(min.x).toBeGreaterThan(-dims.screenW / 2)
      expect(max.x).toBeLessThan(dims.screenW / 2)
      expect(min.y).toBeGreaterThanOrEqual(-dims.screenH / 2 - 1e-6)
      expect(min.z).toBeGreaterThan(-dims.boxD)
      expect(max.z).toBeLessThan(0)
    }
  })

  it('fits the plinth face to the dock, which lies in the screen plane', () => {
    const controls = buildControls(new Scene(), dims)
    const dock = { left: 400, top: 620, width: 640, height: 80 }
    fitPlinth(controls, dims, dock, viewport)
    const { min, max } = new Box3().setFromObject(controls.plinth)
    const cm = dims.screenH / viewport.height
    expect(max.x - min.x).toBeCloseTo(dock.width * cm)
    expect(max.y).toBeCloseTo(dims.screenH / 2 - dock.top * cm)
    expect(min.y).toBeCloseTo(-dims.screenH / 2)
  })

  it('lays each button over its tile, following the eye', () => {
    const controls = buildControls(new Scene(), dims)
    placeTiles(controls, card, { prev: idle, next: idle }, false)
    const centred = screenRect(controls.next, camera(), viewport)
    // Straight on, a tile 5cm behind the screen shows a little smaller than its size
    const size = controls.next.mesh.geometry.parameters.width
    const scale = dims.eyeDefaultZ / (dims.eyeDefaultZ - card.z)
    expect(centred.width).toBeCloseTo(size * scale * (viewport.height / dims.screenH), 1)

    // Eye to the right: the tile, being behind the screen, slides right with it
    const moved = screenRect(controls.next, camera(10), viewport)
    expect(moved.left).toBeGreaterThan(centred.left)
  })

  it('brings a hovered tile forward, but only changes its colour with reduced motion', () => {
    const controls = buildControls(new Scene(), dims)
    const hover = { prev: { hover: true, press: false }, next: idle }
    for (let i = 0; i < 30; i++) placeTiles(controls, card, hover, false)
    expect(controls.prev.mesh.position.z).toBeGreaterThan(card.z)

    const still = buildControls(new Scene(), dims)
    for (let i = 0; i < 30; i++) placeTiles(still, card, hover, true)
    expect(still.prev.mesh.position.z).toBe(card.z)
    expect(still.prev.face.color.equals(still.next.face.color)).toBe(false)
  })
})
