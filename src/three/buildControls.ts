import { CanvasTexture, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Camera, Scene } from 'three'
import type { DerivedDimensions } from '@/types'
import { paint } from '@/three/buildBox'

/**
 * The single view's controls as things in the box, so they take part in the
 * parallax: previous and next are two tiles standing beside the card at its
 * depth, and the dock stands on a plinth at the front of the mat. They are
 * pictures only. The dock's HTML buttons stay on top of them, transparent, and
 * take the clicks, keyboard focus and screen reader; useThreeScene moves the
 * arrow buttons over the tiles every frame. The plinth's front face lies in
 * the screen plane, where the box meets the window, so it never moves on
 * screen and the dock's HTML sits on it without being moved at all.
 */

const INK = 0x1b2a5c // --ink
const PAPER = 0xffffff // --paper
const HOVER = 0xd3e1ff // --well-hover

/** Controls stay readable when the lights are dimmed: they carry most of their own light and are not in glowMaterials. */
const CONTROL_GLOW = 0.6

/** Tile size as a share of the screen height: about the 56px of the HTML arrows on a 900px window, at the card's depth. */
const TILE = 0.07
/** Space between the card's edge and a tile, as a share of the tile. */
const TILE_GAP = 0.6
/** How far a hovered tile comes forward, and a pressed one sinks back, in cm. */
const LIFT = 0.5
const PRESS = -0.25
/** How deep the plinth runs into the box, in cm. */
const PLINTH_DEPTH = 3
/** Keeps the plinth's face just behind the screen plane, so it never clips the near edge. */
const PLINTH_INSET = 0.05

export interface ControlTile {
  mesh: Mesh<RoundedBoxGeometry, MeshStandardMaterial[]>
  face: MeshStandardMaterial
  /** Where the tile stands, before hover and press move it. */
  rest: Vector3
  lift: number
}

export interface SceneControls {
  prev: ControlTile
  next: ControlTile
  plinth: Mesh<RoundedBoxGeometry, MeshStandardMaterial[]>
  /** The size the plinth's geometry was built for, so it is only rebuilt when the dock changes size. */
  plinthSize: string
}

export interface ControlState {
  hover: boolean
  press: boolean
}

function material(hex: number, map: CanvasTexture | null = null) {
  const made = new MeshStandardMaterial({
    color: paint(hex),
    emissive: paint(hex),
    emissiveIntensity: CONTROL_GLOW,
    roughness: 0.55,
    map,
  })
  made.emissiveMap = map
  return made
}

/** The arrow of the HTML button's icon (a 24-unit path), in navy on white. */
function arrowFace(dir: -1 | 1): CanvasTexture | null {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 256, 256)
  // The icon is 24px on a 56px button
  const k = 256 / 56
  ctx.translate(128 - 12 * k, 128 - 12 * k)
  ctx.scale(k, k)
  ctx.strokeStyle = '#1b2a5c'
  ctx.lineWidth = 1.8
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.stroke(new Path2D(dir < 0 ? 'M19 12H5M11 6l-6 6 6 6' : 'M5 12h14M13 6l6 6-6 6'))
  return new CanvasTexture(canvas)
}

function tile(dir: -1 | 1, size: number): ControlTile {
  // The arrow pictures are drawn once and shared by every rebuild
  if (!arrowFaces.has(dir)) arrowFaces.set(dir, arrowFace(dir))
  const face = material(PAPER, arrowFaces.get(dir)!)
  const side = material(INK)
  // Box faces come in the order +x −x +y −y +z −z
  const mesh = new Mesh(
    new RoundedBoxGeometry(size, size, size * 0.35, 4, size * 0.14),
    [side, side, side, side, face, side],
  )
  mesh.castShadow = mesh.receiveShadow = true
  return { mesh, face, rest: new Vector3(), lift: 0 }
}

const arrowFaces = new Map<-1 | 1, CanvasTexture | null>()

/** Add the arrow tiles and the plinth to the scene, hidden until the single view shows them. */
export function buildControls(scene: Scene, dims: DerivedDimensions): SceneControls {
  const size = dims.screenH * TILE
  const prev = tile(-1, size)
  const next = tile(1, size)
  const paper = material(PAPER)
  const side = material(INK)
  const plinth = new Mesh(new RoundedBoxGeometry(1, 1, 1), [side, side, paper, side, paper, side])
  plinth.castShadow = plinth.receiveShadow = true

  for (const mesh of [prev.mesh, next.mesh, plinth]) {
    mesh.visible = false
    scene.add(mesh)
  }
  const controls = { prev, next, plinth, plinthSize: '' }
  scene.userData.controls = controls
  return controls
}

/** The card the tiles stand beside: its centre and width, in cm. */
export interface CardFrame {
  x: number
  y: number
  z: number
  width: number
}

/** Stand the tiles beside the card, coming forward on hover and sinking when pressed. */
export function placeTiles(
  controls: SceneControls,
  card: CardFrame,
  states: { prev: ControlState; next: ControlState },
  reducedMotion: boolean,
): void {
  for (const [dir, t, state] of [
    [-1, controls.prev, states.prev],
    [1, controls.next, states.next],
  ] as const) {
    const size = t.mesh.geometry.parameters.width
    t.rest.set(card.x + dir * (card.width / 2 + size * (TILE_GAP + 0.5)), card.y, card.z)
    // With reduced motion the tile only changes colour
    const target = reducedMotion ? 0 : state.press ? PRESS : state.hover ? LIFT : 0
    t.lift += (target - t.lift) * 0.3
    t.mesh.position.copy(t.rest)
    t.mesh.position.z += t.lift
    const tint = paint(state.hover || state.press ? HOVER : PAPER)
    t.face.color.copy(tint)
    t.face.emissive.copy(tint)
  }
}

/** A rectangle in CSS pixels of the window. */
export interface PixelRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Build the plinth under the dock: its front face covers the dock's rectangle
 * from the dock's top down to the floor, and it runs back into the box.
 */
export function fitPlinth(
  controls: SceneControls,
  dims: DerivedDimensions,
  dock: PixelRect,
  viewport: { width: number; height: number },
): void {
  const cm = dims.screenH / viewport.height
  const width = dock.width * cm
  const top = dims.screenH / 2 - dock.top * cm
  const floor = -dims.screenH / 2
  const height = top - floor
  const key = `${width.toFixed(2)}×${height.toFixed(2)}`
  const { plinth } = controls
  if (key !== controls.plinthSize) {
    controls.plinthSize = key
    plinth.geometry.dispose()
    plinth.geometry = new RoundedBoxGeometry(width, height, PLINTH_DEPTH, 4, 0.5)
  }
  const centreX = (dock.left + dock.width / 2 - viewport.width / 2) * cm
  plinth.position.set(centreX, floor + height / 2, -PLINTH_INSET - PLINTH_DEPTH / 2)
}

const corner = new Vector3()

/** Where a tile at rest shows on screen, in CSS pixels (the button laid over it). */
export function screenRect(
  t: ControlTile,
  camera: Camera,
  viewport: { width: number; height: number },
): PixelRect {
  const { width: w, height: h } = t.mesh.geometry.parameters
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const x of [t.rest.x - w / 2, t.rest.x + w / 2]) {
    for (const y of [t.rest.y - h / 2, t.rest.y + h / 2]) {
      corner.set(x, y, t.rest.z).project(camera)
      const px = ((corner.x + 1) / 2) * viewport.width
      const py = ((1 - corner.y) / 2) * viewport.height
      minX = Math.min(minX, px)
      maxX = Math.max(maxX, px)
      minY = Math.min(minY, py)
      maxY = Math.max(maxY, py)
    }
  }
  return { left: minX, top: minY, width: maxX - minX, height: maxY - minY }
}

/** Free the controls' geometry and materials (the arrow pictures are shared and stay). */
export function disposeControls(controls: SceneControls): void {
  for (const mesh of [controls.prev.mesh, controls.next.mesh, controls.plinth]) {
    mesh.geometry.dispose()
    for (const m of mesh.material) m.dispose()
  }
}

/** Show or hide the controls together. */
export function showControls(controls: SceneControls, visible: boolean): void {
  controls.prev.mesh.visible = controls.next.mesh.visible = controls.plinth.visible = visible
}
