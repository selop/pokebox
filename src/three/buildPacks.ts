import {
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { BufferGeometry, Material, Scene, Texture } from 'three'
import type { DerivedDimensions } from '@/types'
import { paint } from '@/three/buildBox'
import { drawPokeball, roomReflection } from '@/three/BinderLayoutBuilder'
import { packTexture } from '@/three/buildProps'
import { roomFor } from '@/data/rooms'
import { PACK_IMAGES } from '@/data/packImages'

/**
 * Booster packs as things in the box: a sealed foil wrapper with a pillowed
 * body and flat, ridged crimps at both ends, the set's art printed on the
 * front and a back drawn in the set's colours. They stand on a low oak riser
 * so they show between the toolbar and the dock.
 *
 * Glare: the wrapper is printed film, so the art stays matte-ish (no metal)
 * and the foil shows only as a faint reflection of the soft room lamp, which
 * slides across the pillow as the head moves. Strong highlights would bleach
 * the art the way the binder's sleeves once did.
 */
export const PACK_STYLE = {
  /** Width over height of the pack artwork. */
  aspect: 472 / 862,
  /** The crimped ends as shares of the height (from the artwork). */
  crimp: { top: 0.088, bottom: 0.07 },
  /** How far each face bulges out at its middle, per pack width. */
  bulge: 0.11,
  /** How much the sides pull in where the body is fullest, per pack width. */
  pinch: 0.025,
  segments: { x: 40, y: 80 },
  /** Crimp ridges across the width, and their relief in the normal map. */
  ridges: 34,
  relief: 0.8,
  /** The printed film: a little gloss, no metal. */
  roughness: 0.45,
  metalness: 0.05,
  /** The foil's reflection of the room lamp, lit; "Dim lights" keeps a share of it. */
  shine: 0.35,
  /** The pack's own glow (like the binder's cards), lit and by candlelight, so the art stays readable. */
  glow: { lit: 0.32, dimmed: 0.26, dimmedTint: 0xffc890 },
  shineDimmed: 0.3,
  /** Distance behind the screen plane, as a share of the box depth. */
  depth: 0.32,
  /** Leaning back against nothing: the riser has a lip (radians). */
  lean: (6 * Math.PI) / 180,
  /** Interface frame in CSS pixels, as the binder's (see BINDER_STYLE.uiPx). */
  uiPx: { top: 40, bottom: 132 },
  /** Share of the band between toolbar and dock a pack may use. */
  fitHeight: 0.62,
  riser: { depth: 4.5, color: 0xc9a878 },
}

export interface PackMesh {
  group: Group
  front: Mesh<PlaneGeometry, MeshStandardMaterial>
  back: Mesh<PlaneGeometry, MeshStandardMaterial>
  setId: string
}

export interface PackParts {
  root: Group
  packs: PackMesh[]
  /** Materials and their lit glow / shine, dimmed by tickPacks. */
  wrappers: MeshStandardMaterial[]
  materials: Material[]
  geometries: BufferGeometry[]
  textures: Texture[]
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * One face of the wrapper: a plane whose body bulges out like a filled
 * pillow, flat at the crimps, its sides drawn in a little where it is fullest.
 */
export function pillowGeometry(w: number, h: number): PlaneGeometry {
  const s = PACK_STYLE
  const g = new PlaneGeometry(w, h, s.segments.x, s.segments.y)
  const pos = g.attributes.position!
  const { top, bottom } = s.crimp
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const u = x / w + 0.5
    const v = y / h + 0.5
    // Full across the middle, falling off toward the side seams
    const across = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.55)
    // Flat in the crimps, rising into the body over a short shoulder
    const along = smoothstep(bottom, bottom + 0.14, v) * smoothstep(1 - top, 1 - top - 0.16, v)
    pos.setZ(i, w * s.bulge * across * along)
    pos.setX(i, x * (1 - s.pinch * along * 2))
  }
  g.computeVertexNormals()
  return g
}

let ridgeMap: CanvasTexture | null | undefined

/** Tangent-space normals: vertical ridges across both crimps, faint creases in the film. */
function crimpNormals(): CanvasTexture | null {
  if (ridgeMap !== undefined) return ridgeMap
  const w = 256
  const h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return (ridgeMap = null)
  const img = ctx.createImageData(w, h)
  const { top, bottom } = PACK_STYLE.crimp
  const k = PACK_STYLE.relief
  for (let y = 0; y < h; y++) {
    const v = 1 - y / h
    const inCrimp = v > 1 - top || v < bottom ? 1 : 0
    for (let x = 0; x < w; x++) {
      const phase = (x / w) * PACK_STYLE.ridges * Math.PI * 2
      // A faint diagonal crease or two across the body
      const crease = 0.06 * Math.sin((x * 0.8 + y * 0.45) / 9) * Math.sin(y / 40)
      const nx = inCrimp * k * Math.sin(phase) + (1 - inCrimp) * crease
      const i = (y * w + x) * 4
      img.data[i] = 128 + nx * 127
      img.data[i + 1] = 128
      img.data[i + 2] = 255
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return (ridgeMap = new CanvasTexture(canvas))
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`

/**
 * The back of the set's pack, drawn once its art has loaded so it has the
 * same crimped outline: the set's binder colour, silver crimps, the glued fin
 * down the middle and a Poké Ball. Drawn mirrored, since it faces the back.
 */
function packBack(setId: string, art: Texture): CanvasTexture | null {
  const w = 236
  const h = 431
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const tex = new CanvasTexture(canvas)
  const look = roomFor(setId).binder
  const draw = () => {
    const image = art.image as CanvasImageSource | undefined
    if (!image) return
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(image, 0, 0, w, h)
    ctx.restore()
    // Keep the outline, paint everything inside it
    ctx.globalCompositeOperation = 'source-in'
    const body = ctx.createLinearGradient(0, 0, w, 0)
    const base = new Color(look.cover)
    const light = base.clone().lerp(new Color(0xffffff), 0.18)
    body.addColorStop(0, hex(base.getHex()))
    body.addColorStop(0.5, hex(light.getHex()))
    body.addColorStop(1, hex(base.getHex()))
    ctx.fillStyle = body
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'source-atop'
    // Silver crimps
    const { top, bottom } = PACK_STYLE.crimp
    ctx.fillStyle = '#c4c8d0'
    ctx.fillRect(0, 0, w, h * top)
    ctx.fillRect(0, h * (1 - bottom), w, h * bottom)
    // The glued fin down the middle
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    ctx.fillRect(w / 2 - 9, 0, 18, h)
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.fillRect(w / 2 - 9, 0, 3, h)
    // A Poké Ball in the thread colour, and the count
    ctx.save()
    ctx.translate(w / 2, h * 0.42)
    ctx.strokeStyle = hex(look.stitch)
    ctx.globalAlpha = 0.85
    drawPokeball(ctx, w * 0.22)
    ctx.restore()
    ctx.fillStyle = hex(look.stitch)
    ctx.font = `800 ${Math.round(w * 0.075)}px "M PLUS Rounded 1c", sans-serif`
    ctx.textAlign = 'center'
    ctx.fillText('10 CARDS', w / 2, h * 0.68)
    ctx.globalCompositeOperation = 'source-over'
    tex.needsUpdate = true
  }
  if (art.image) draw()
  else art.addEventListener('update' as never, draw)
  // TextureLoader fills the image in later; poll once it lands
  const wait = () => (art.image ? draw() : requestAnimationFrame(wait))
  if (!art.image) requestAnimationFrame(wait)
  return tex
}

/** Shares of the window's height the interface covers at the top and the bottom. */
function uiFrame() {
  const px = PACK_STYLE.uiPx
  const h = typeof window === 'undefined' ? 900 : Math.max(window.innerHeight, 1)
  const k = Math.min(1, (0.5 * h) / (px.top + px.bottom))
  return { top: (px.top * k) / h, bottom: (px.bottom * k) / h }
}

/** Size of a pack, and where the riser's top is, so the row of packs fits the box and the band between toolbar and dock. */
export function packLayout(dims: DerivedDimensions, count: number) {
  const s = PACK_STYLE
  const frame = uiFrame()
  const z = -dims.boxD * s.depth
  const seen = dims.eyeDefaultZ / (dims.eyeDefaultZ - z)
  const bandTop = dims.screenH * (0.5 - frame.top)
  const bandBottom = dims.screenH * (frame.bottom - 0.5)
  const byHeight = ((bandTop - bandBottom) * s.fitHeight) / seen
  const byWidth = (dims.screenW * 0.68) / seen / (count * 1.12) / s.aspect
  const h = Math.min(byHeight, byWidth)
  return { w: h * s.aspect, h, z, riserTop: bandBottom / seen + 0.4 }
}

/** A pack for the set: front with its art, back drawn in its colours. */
function buildPack(parts: PackParts, setId: string, w: number, h: number): PackMesh | null {
  const art = packTexture(setId)
  if (!art) return null
  const s = PACK_STYLE
  const geometry = pillowGeometry(w, h)
  parts.geometries.push(geometry)
  const normalMap = crimpNormals()
  const film = (map: Texture | null) => {
    const m = new MeshStandardMaterial({
      map,
      emissive: 0xffffff,
      emissiveMap: map,
      emissiveIntensity: s.glow.lit,
      alphaTest: 0.5,
      roughness: s.roughness,
      metalness: s.metalness,
      envMap: roomReflection(),
      envMapIntensity: s.shine,
      normalMap,
      normalScale: new Vector2(1, 1),
    })
    parts.materials.push(m)
    parts.wrappers.push(m)
    return m
  }
  const backTex = packBack(setId, art)
  if (backTex) parts.textures.push(backTex)
  const front = new Mesh(geometry, film(art))
  const back = new Mesh(geometry, film(backTex))
  back.rotation.y = Math.PI
  const group = new Group()
  for (const mesh of [front, back]) {
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return { group, front, back, setId }
}

/** Every set's pack, in registry order, standing in a shallow arc on an oak riser. */
export function buildPackRow(scene: Scene, dims: DerivedDimensions, setIds: string[]): PackParts {
  const s = PACK_STYLE
  const ids = setIds.filter((id) => PACK_IMAGES[id])
  const { w, h, z, riserTop } = packLayout(dims, ids.length)
  const root = new Group()
  const parts: PackParts = {
    root,
    packs: [],
    wrappers: [],
    materials: [],
    geometries: [],
    textures: [],
  }

  // An oak riser under the row, its top where the packs stand, just above the dock
  const step = w * 1.12
  const rowW = step * ids.length + w * 0.4
  const floorY = -dims.screenH / 2
  const riserH = riserTop - floorY
  const riserGeo = new RoundedBoxGeometry(rowW, riserH, s.riser.depth, 3, 0.3)
  const riserMat = new MeshStandardMaterial({
    color: paint(s.riser.color),
    emissive: paint(s.riser.color),
    emissiveIntensity: 0.25,
    roughness: 0.7,
  })
  parts.geometries.push(riserGeo)
  parts.materials.push(riserMat)
  const riser = new Mesh(riserGeo, riserMat)
  riser.position.set(0, floorY + riserH / 2, z)
  riser.castShadow = riser.receiveShadow = true
  root.add(riser)
  const glows = (scene.userData.glowMaterials ??= []) as [MeshStandardMaterial, number][]
  glows.push([riserMat, 0.25])

  ids.forEach((setId, i) => {
    const pack = buildPack(parts, setId, w, h)
    if (!pack) return
    const t = ids.length > 1 ? i / (ids.length - 1) - 0.5 : 0
    // A shallow arc: the ends come forward and turn in a little
    const x = t * step * (ids.length - 1)
    const forward = (1 - Math.pow(2 * t, 2)) * -0.6 + 0.6
    pack.group.rotation.order = 'YXZ'
    const jitter = Math.sin(i * 12.9898) * 0.5
    pack.group.rotation.set(-s.lean - jitter * 0.04, -t * 0.45 + jitter * 0.12, jitter * 0.03)
    pack.group.position.set(
      x,
      riserTop + (h / 2) * Math.cos(s.lean),
      z + forward + (h / 2) * Math.sin(s.lean),
    )
    root.add(pack.group)
    parts.packs.push(pack)
  })
  scene.add(root)
  return parts
}

const CANDLELIGHT = new Color(PACK_STYLE.glow.dimmedTint)
const WHITE = new Color(0xffffff)

/** Follow "Dim lights": the packs keep enough glow to stay readable by candlelight. */
export function tickPacks(parts: PackParts, dimmed: boolean, dt: number): void {
  const s = PACK_STYLE
  const k = 1 - Math.pow(0.15, dt)
  const tint = dimmed ? CANDLELIGHT : WHITE
  for (const m of parts.wrappers) {
    m.emissiveIntensity += ((dimmed ? s.glow.dimmed : s.glow.lit) - m.emissiveIntensity) * k
    m.emissive.lerp(tint, k)
    m.envMapIntensity += (s.shine * (dimmed ? s.shineDimmed : 1) - m.envMapIntensity) * k
  }
}

export function disposePacks(scene: Scene, parts: PackParts): void {
  scene.remove(parts.root)
  for (const m of parts.materials) m.dispose()
  for (const g of parts.geometries) g.dispose()
  for (const t of parts.textures) t.dispose()
}
