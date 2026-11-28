import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  Vector3,
} from 'three'
import type { Scene, SpotLight } from 'three'
import type { DerivedDimensions } from '@/types'

/**
 * The air in the box: the walls fall into shade toward the back, and dust
 * drifts through the spotlight. Both tell the eye how deep the box is.
 */

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  draw(ctx)
  return new CanvasTexture(canvas)
}

const shade = (alpha: number) => `rgba(8, 12, 30, ${alpha})`

/** How dark the side walls get at the back, and the back wall at its edges (0–1). */
const DEPTH_SHADE = 0.42
const EDGE_SHADE = 0.2

/**
 * Shade laid over the lining: the side walls, floor and ceiling darken toward
 * the back, and the back wall darkens a little along its edges, the way the
 * inside of a real box does. One inward-facing box just inside the walls.
 */
export function buildDepthShade(scene: Scene, dims: DerivedDimensions): void {
  // Left edge of the texture is the front of the box, right edge the back
  const depth = canvasTexture(64, (ctx) => {
    const fade = ctx.createLinearGradient(0, 0, 64, 0)
    fade.addColorStop(0.15, shade(0))
    fade.addColorStop(0.7, shade(DEPTH_SHADE * 0.45))
    fade.addColorStop(1, shade(DEPTH_SHADE))
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 64, 64)
  })
  const edges = canvasTexture(128, (ctx) => {
    // One fade in from each side; they add up in the corners
    for (let side = 0; side < 4; side++) {
      const fade = ctx.createLinearGradient(0, 0, 0, 128 * 0.22)
      fade.addColorStop(0, shade(EDGE_SHADE))
      fade.addColorStop(1, shade(0))
      ctx.fillStyle = fade
      ctx.fillRect(0, 0, 128, 128)
      ctx.translate(64, 64)
      ctx.rotate(Math.PI / 2)
      ctx.translate(-64, -64)
    }
  })
  if (!depth || !edges) return

  const { screenW, screenH, boxD } = dims
  const inset = 0.06 // clear of the mat and the back-wall print
  const shell = new BoxGeometry(screenW - inset, screenH - inset, boxD - inset)
  // The four side faces come first (4 vertices each): map them front-to-back
  const position = shell.getAttribute('position')
  const uv = shell.getAttribute('uv')
  for (let i = 0; i < 16; i++) uv.setXY(i, 0.5 - position.getZ(i) / boxD, 0.5)

  const overlay = (map: CanvasTexture) =>
    new MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: BackSide })
  const side = overlay(depth)
  const open = new MeshBasicMaterial({ visible: false })
  // Faces: +x −x +y −y, then +z (the open front) and −z (the back wall)
  const mesh = new Mesh(shell, [side, side, side, side, open, overlay(edges)])
  mesh.position.z = -boxD / 2
  scene.add(mesh)
}

const DUST_COUNT = 90
/** Width of a mote's sprite; the soft dot fills about half of it. */
const MOTE_CM = 0.15

/** Dust drifting in the box. Call tickDust every frame. */
export function buildDust(scene: Scene, dims: DerivedDimensions): Points {
  const { screenW, screenH, boxD } = dims
  const positions = new Float32Array(DUST_COUNT * 3)
  const drift = new Float32Array(DUST_COUNT * 3)
  const phase = new Float32Array(DUST_COUNT)
  for (let i = 0; i < DUST_COUNT; i++) {
    positions[i * 3] = (Math.random() - 0.5) * screenW
    positions[i * 3 + 1] = (Math.random() - 0.5) * screenH
    positions[i * 3 + 2] = -Math.random() * boxD
    // Centimetres per second: a slow wander with a slight rise, as in warm air
    drift[i * 3] = (Math.random() - 0.5) * 0.3
    drift[i * 3 + 1] = 0.05 + Math.random() * 0.15
    drift[i * 3 + 2] = (Math.random() - 0.5) * 0.16
    phase[i] = Math.random() * Math.PI * 2
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(DUST_COUNT * 3), 3))

  const dust = new Points(
    geometry,
    new PointsMaterial({
      // three sizes points as if the view were 90° tall; this window is far
      // narrower, so scale up by its focal ratio to get the size in centimetres
      size: MOTE_CM * ((2 * dims.eyeDefaultZ) / screenH),
      map: canvasTexture(32, (ctx) => {
        const dot = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
        dot.addColorStop(0, '#fff')
        dot.addColorStop(0.35, 'rgba(255, 255, 255, 0.5)')
        dot.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx.fillStyle = dot
        ctx.fillRect(0, 0, 32, 32)
      }),
      vertexColors: true, // each mote's brightness lives in its colour
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  dust.frustumCulled = false // motes move; the bounding sphere would go stale
  dust.userData = { drift, phase }
  scene.add(dust)
  return dust
}

const beamDir = new Vector3()

/** Move the dust and light each mote by how far into the spotlight's beam it is. */
export function tickDust(
  dust: Points,
  dims: DerivedDimensions,
  time: number,
  dt: number,
  spotlight: SpotLight,
  dimmed: boolean,
): void {
  const position = dust.geometry.getAttribute('position') as BufferAttribute
  const color = dust.geometry.getAttribute('color') as BufferAttribute
  const { drift, phase } = dust.userData as { drift: Float32Array; phase: Float32Array }
  const hw = dims.screenW / 2
  const hh = dims.screenH / 2

  const from = spotlight.position
  beamDir.subVectors(spotlight.target.position, from).normalize()
  const cosEdge = Math.cos(spotlight.angle)
  const cosCore = Math.cos(spotlight.angle * (1 - spotlight.penumbra))
  const lamp = Math.min(spotlight.intensity / 3, 1)

  for (let i = 0; i < position.count; i++) {
    const wobble = time + phase[i]!
    let x = position.getX(i) + (drift[i * 3]! + Math.sin(wobble * 1.3) * 0.12) * dt
    let y = position.getY(i) + (drift[i * 3 + 1]! + Math.sin(wobble * 0.9) * 0.08) * dt
    let z = position.getZ(i) + drift[i * 3 + 2]! * dt
    // A mote that leaves the box comes back in on the other side
    if (x > hw) x = -hw
    else if (x < -hw) x = hw
    if (y > hh) y = -hh
    else if (y < -hh) y = hh
    if (z > 0) z = -dims.boxD
    else if (z < -dims.boxD) z = 0
    position.setXYZ(i, x, y, z)

    // 0 outside the beam, 1 in its core
    const dx = x - from.x
    const dy = y - from.y
    const dz = z - from.z
    const cos = (dx * beamDir.x + dy * beamDir.y + dz * beamDir.z) / (Math.hypot(dx, dy, dz) || 1)
    // With no penumbra the core and the edge coincide: the beam is simply on or off
    const soft = cosCore - cosEdge
    const inBeam = soft > 1e-6 ? (cos - cosEdge) / soft : cos > cosEdge ? 1 : 0
    const beam = Math.min(Math.max(inBeam, 0), 1) * lamp

    const glint = 0.8 + 0.2 * Math.sin(wobble * 2.1)
    // Candlelight comes from all around, so dimmed motes glow evenly
    const lum = (dimmed ? 0.45 : 0.18 + beam * 0.65) * glint
    color.setXYZ(i, lum, dimmed ? lum * 0.75 : lum, dimmed ? lum * 0.4 : lum)
  }
  position.needsUpdate = true
  color.needsUpdate = true
}
