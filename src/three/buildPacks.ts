import {
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector2,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { BufferGeometry, Camera, Material, Scene, Texture } from 'three'
import type { DerivedDimensions } from '@/types'
import { paint } from '@/three/buildBox'
import { drawPokeball, roomReflection } from '@/three/BinderLayoutBuilder'
import { packTexture } from '@/three/buildProps'
import { roomFor } from '@/data/rooms'

/**
 * The set picker: every set's booster pack standing in the box on an oak
 * riser, a shallow arc of them on a desktop and one at a time on a phone.
 * Each is a sealed foil wrapper with a pillowed body and flat, ridged crimps,
 * the set's art on the front and a back drawn in the set's colours. The top
 * strip above the tear line is its own mesh, so PackAnimator can rip it off.
 *
 * Glare: the wrapper is printed film, so the art stays matte-ish (no metal)
 * and the foil shows only as a faint reflection of the soft room lamp, which
 * slides across the pillow as the head moves. Strong highlights would bleach
 * the art the way the binder's sleeves once did.
 *
 * They are pictures only: the picker's HTML buttons lie over them (see
 * BoosterPackModal and useThreeScene.syncPicker), like the in-box controls.
 */
export const PACK_STYLE = {
  /** Width over height of the pack artwork. */
  aspect: 472 / 862,
  /** The crimped ends as shares of the height (from the artwork). */
  crimp: { top: 0.088, bottom: 0.07 },
  /** The tear line, as a share of the height from the top, and how ragged it is (per pack width). */
  tear: { at: 0.1, jag: 0.012 },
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
  shineDimmed: 0.3,
  /** The pack's own glow (like the binder's cards), lit, by candlelight, and in the unlit wireframe box. */
  glow: { lit: 0.32, dimmed: 0.26, dimmedTint: 0xffc890, plain: 0.9 },
  /** Distance behind the screen plane, as a share of the box depth. */
  depth: 0.32,
  /** Leaning back a little (radians). */
  lean: (6 * Math.PI) / 180,
  /** Space from one pack to the next, per pack width: an arc on a desktop, a row to swipe on a phone. */
  step: { desktop: 1.12, phone: 1.3 },
  /** How far the arc's ends come forward and turn in. */
  arc: { forward: 0.6, turn: 0.45 },
  /** The current set's pack stands this far forward (cm). */
  current: 1.2,
  /**
   * What the interface covers at the top and bottom of the window, in CSS
   * pixels: the toolbar, and the picker's name labels and hint bar. The packs
   * stand between them.
   */
  uiPx: { desktop: { top: 64, bottom: 100 }, phone: { top: 120, bottom: 100 } },
  /** Share of the band between toolbar and hint bar the packs and their name tags may use. */
  fitHeight: 0.94,
  /** Share of the window's width a row (desktop) or one pack (phone) may use. */
  fitWidth: { desktop: 0.84, phone: 0.62 },
  riser: { depth: 4.5, color: 0xc9a878, glow: 0.25 },
  /**
   * The name tag on the riser's face under each pack, per pack height: its
   * height (two lines on the current set's, which says "Showing now") and the
   * gap under the riser's top edge.
   */
  tag: { height: 0.095, current: 1.4, gap: 0.035, px: 64 },
}

export interface PackMesh {
  setId: string
  /** Turns and moves the whole pack; its origin is the middle of the pack. */
  group: Group
  /** The top strip above the tear line, pivoting at its left end. */
  strip: Group
  /** Where the pack stands in the row, in the row's space. */
  rest: Vector3
  restTurn: number
  restTilt: number
  restRoll: number
  /** Its name tag on the riser, when one could be drawn. */
  tag?: Mesh
}

export interface PackParts {
  root: Group
  /** Holds the packs and their name tags. */
  row: Group
  packs: PackMesh[]
  /** Pack size, in cm. */
  w: number
  h: number
  /** Distance from one pack to the next. */
  step: number
  /** One at a time (phone): every pack stands in the middle and only the shown one is up; or all in an arc. */
  single: boolean
  /** Where the chosen pack opens: the middle of the band between the toolbar and the hint bar, in front of the riser. */
  centre: Vector3
  /** How much the chosen pack grows in the middle. */
  chosenScale: number
  /** The name tags on the riser, which go with it once the cards are dealt. */
  tags: Mesh[]
  /** In the wireframe box nothing is lit, so the packs carry their own light. */
  plain: boolean
  wrappers: MeshStandardMaterial[]
  materials: Material[]
  geometries: BufferGeometry[]
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The ragged tear line's height offset at `u` across the pack, per pack width. */
function jag(u: number) {
  return PACK_STYLE.tear.jag * (Math.sin(u * 61) * 0.6 + Math.sin(u * 23 + 1) * 0.4)
}

/**
 * One face of the wrapper between heights v0 and v1 (shares of the pack, 0 at
 * the bottom): it bulges out like a filled pillow, flat at the crimps, its
 * sides drawn in where it is fullest. The edge on the tear line is ragged, the
 * same on the body and the strip, so they meet. Positions are in the whole
 * pack's frame (its middle at the origin).
 */
export function pillowGeometry(w: number, h: number, v0 = 0, v1 = 1): PlaneGeometry {
  const s = PACK_STYLE
  const rows = Math.max(2, Math.round(s.segments.y * (v1 - v0)))
  const g = new PlaneGeometry(w, h * (v1 - v0), s.segments.x, rows)
  const pos = g.attributes.position!
  const uv = g.attributes.uv!
  const { top, bottom } = s.crimp
  const tearV = 1 - s.tear.at
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i)
    let v = v0 + uv.getY(i) * (v1 - v0)
    if (Math.abs(v - tearV) < 1e-6) v += (jag(u) * w) / h
    const x = (u - 0.5) * w
    // Full across the middle, falling off toward the side seams
    const across = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.55)
    // Flat in the crimps, rising into the body over a short shoulder
    const along = smoothstep(bottom, bottom + 0.14, v) * smoothstep(1 - top, 1 - top - 0.16, v)
    pos.setXYZ(i, x * (1 - s.pinch * along * 2), (v - 0.5) * h, w * s.bulge * across * along)
    uv.setY(i, v)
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
const backs = new Map<string, CanvasTexture | null>()

/**
 * The back of the set's pack, drawn once its art has loaded so it has the
 * same crimped outline: the set's binder colour, silver crimps, the glued fin
 * down the middle, a Poké Ball and the count. Drawn mirrored, as it faces the
 * back. Cached per set, like the art.
 */
function packBack(setId: string, art: Texture): CanvasTexture | null {
  if (backs.has(setId)) return backs.get(setId)!
  const w = 236
  const h = 431
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    backs.set(setId, null)
    return null
  }
  const tex = new CanvasTexture(canvas)
  backs.set(setId, tex)
  const look = roomFor(setId).binder
  const draw = () => {
    const image = art.image as CanvasImageSource
    ctx.save()
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(image, 0, 0, w, h)
    ctx.restore()
    // Keep the outline, paint everything inside it
    ctx.globalCompositeOperation = 'source-in'
    const body = ctx.createLinearGradient(0, 0, w, 0)
    const light = new Color(look.cover).lerp(new Color(0xffffff), 0.18)
    body.addColorStop(0, hex(look.cover))
    body.addColorStop(0.5, hex(light.getHex()))
    body.addColorStop(1, hex(look.cover))
    ctx.fillStyle = body
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'source-atop'
    const { top, bottom } = PACK_STYLE.crimp
    ctx.fillStyle = '#c4c8d0'
    ctx.fillRect(0, 0, w, h * top)
    ctx.fillRect(0, h * (1 - bottom), w, h * bottom)
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    ctx.fillRect(w / 2 - 9, 0, 18, h)
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.fillRect(w / 2 - 9, 0, 3, h)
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
    tex.needsUpdate = true
  }
  // TextureLoader fills the image in once it has loaded; give up after a few seconds (it failed)
  let frames = 0
  const wait = () => {
    if (art.image) draw()
    else if (++frames < 600) requestAnimationFrame(wait)
  }
  wait()
  return tex
}

/** Shares of the window's height the interface covers at the top and the bottom. */
function uiFrame(single: boolean) {
  const px = PACK_STYLE.uiPx[single ? 'phone' : 'desktop']
  const h = typeof window === 'undefined' ? 900 : Math.max(window.innerHeight, 1)
  const k = Math.min(1, (0.5 * h) / (px.top + px.bottom))
  return { top: (px.top * k) / h, bottom: (px.bottom * k) / h }
}

/** One tier of the riser and the packs standing on it, in reading order. */
export interface PackTier {
  /** Indexes of its packs. */
  ids: number[]
  /** Height of its top, where the packs stand. */
  top: number
  /** Middle of its top, front to back, and its depth. */
  z: number
  depth: number
}

/**
 * How big the packs are and where they stand, so they fill the band between
 * the toolbar and the hint bar as seen from the eye at rest, centred in it,
 * and fit the box. On a desktop the packs stand in one arc, or in two on a
 * stepped riser when that makes them bigger (a tall window); one at a time
 * they are sized from the height as well as the width.
 */
export function packLayout(dims: DerivedDimensions, count: number, single: boolean) {
  const s = PACK_STYLE
  const frame = uiFrame(single)
  const margin = 0.3
  // The packs' own depth (lean and pillow) and how far the arc and the current pack come forward;
  // a shallow box flattens the arc, like the binder's V. Sized from the box first, so roughly.
  const roughH = dims.screenH * 0.6
  const thick = roughH * Math.sin(s.lean) + 2 * roughH * s.aspect * s.bulge
  const forward = s.arc.forward + s.current
  const flatten = Math.min(1, Math.max(0, (dims.boxD - 2 * margin - thick) / forward))
  const z = -Math.min(
    Math.max(dims.boxD * s.depth, margin + forward * flatten + thick / 2),
    dims.boxD - margin - thick / 2,
  )
  // A tier is deep enough for a pack leaning back and coming forward, but never out of the box's front
  const depth = Math.max(s.riser.depth, thick + forward * flatten + 0.6)
  // Behind the screen plane things look smaller by this much from the eye
  const seen = (at: number) => dims.eyeDefaultZ / (dims.eyeDefaultZ - at)
  const bandTop = dims.screenH * (0.5 - frame.top)
  const bandBottom = dims.screenH * (frame.bottom - 0.5)
  const mid = (bandTop + bandBottom) / 2
  const half = ((bandTop - bandBottom) / 2) * s.fitHeight
  // Per pack height: under a tier's top its name tag, above it the pack and room to lift on hover
  const below = s.tag.gap + s.tag.height * s.tag.current + 0.02
  const above = 1 + 0.06

  const plan = (rows: 1 | 2) => {
    const sF = seen(z)
    const sB = seen(z - (rows - 1) * depth)
    // The stack from the lowest tag (a under the foot) to the top of the highest pack (b over it), per pack height
    const a = below
    const b = rows === 1 ? above : 2 * above + below
    // Centred in the band the stack spans K + h * L on the screen; it may span the band
    const K = (2 * mid * (sB - sF)) / (sB + sF)
    const L = b * sB + a * sF - ((b * sB - a * sF) * (sB - sF)) / (sB + sF)
    const byHeight = (2 * half - K) / L
    const perRow = single ? 1 : Math.ceil(count / rows)
    const across = single ? 1 : perRow * s.step.desktop
    const room = Math.min(
      (dims.screenW * s.fitWidth[single ? 'phone' : 'desktop']) / sF,
      dims.screenW - 2 * margin,
    )
    const byWidth = room / across / s.aspect
    const h = Math.min(byHeight, byWidth, (dims.screenH - 2 * margin) / (a + b))
    // Centred in the band, kept inside the box
    const c = (2 * mid - b * h * sB + a * h * sF) / (sB + sF)
    const foot = Math.min(
      Math.max(c, -dims.screenH / 2 + margin + a * h),
      dims.screenH / 2 - margin - b * h,
    )
    return { rows, h, foot, perRow }
  }
  const one = plan(1)
  // Two rows only when the back tier fits the box, and only when the packs come out clearly bigger
  const two = !single && count > 3 && z - 1.5 * depth > -dims.boxD + margin ? plan(2) : null
  const pick = two && two.h > one.h * 1.1 ? two : one

  const h = pick.h
  const w = h * s.aspect
  const tiers: PackTier[] = []
  for (let r = 0; r < pick.rows; r++) {
    // The back tier (first in reading order) stands one pack and a tag higher
    const back = pick.rows - 1 - r
    const ids: number[] = []
    for (let i = r * pick.perRow; i < Math.min(count, (r + 1) * pick.perRow); i++) ids.push(i)
    if (single) ids.splice(0, ids.length, ...Array.from({ length: count }, (_, i) => i))
    tiers.push({ ids, top: pick.foot + back * h * (above + below), z: z - back * depth, depth })
  }
  // The riser's front face, just ahead of its packs; the chosen pack comes out in front of it to open
  const front = Math.min(z + forward * flatten + thick / 2 + 0.3, -0.1)
  // ...but behind the glass, even grown and shaking
  const chosenZ = Math.min(front + thick + 0.4, -thick * 0.7 - 0.3)
  const near = seen(chosenZ)
  return {
    w,
    h,
    z,
    tiers,
    step: w * s.step[single ? 'phone' : 'desktop'],
    flatten,
    depth,
    thick,
    front,
    /** Where the chosen pack opens: the middle of the band, in front of the riser. */
    centre: new Vector3(0, mid / near, chosenZ),
    /** It grows there, as far as the band allows and never into the walls (with room to shake). */
    chosenScale: Math.max(
      1,
      Math.min(1.35, (2 * half * 0.85) / near / h, (dims.screenW - 2 * margin) / (w * 1.15)),
    ),
  }
}

function film(parts: PackParts, map: Texture | null) {
  const s = PACK_STYLE
  const m = new MeshStandardMaterial({
    map,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: parts.plain ? s.glow.plain : s.glow.lit,
    alphaTest: 0.5,
    roughness: s.roughness,
    metalness: s.metalness,
    envMap: roomReflection(),
    envMapIntensity: parts.plain ? 0 : s.shine,
    normalMap: crimpNormals(),
    normalScale: new Vector2(1, 1),
  })
  parts.materials.push(m)
  parts.wrappers.push(m)
  return m
}

/** Front and back of one stretch of the wrapper. */
function faces(parts: PackParts, geometry: PlaneGeometry, front: Material, back: Material) {
  parts.geometries.push(geometry)
  const meshes = [new Mesh(geometry, front), new Mesh(geometry, back)]
  meshes[1]!.rotation.y = Math.PI
  for (const mesh of meshes) mesh.castShadow = mesh.receiveShadow = true
  return meshes
}

/** A pack for the set: front with its art, back drawn in its colours, the strip above the tear line apart. */
function buildPack(
  parts: PackParts,
  setId: string,
): Omit<PackMesh, 'rest' | 'restTurn' | 'restTilt' | 'restRoll'> | null {
  const art = packTexture(setId)
  if (!art) return null
  const { w, h } = parts
  const tearV = 1 - PACK_STYLE.tear.at
  const front = film(parts, art)
  const back = film(parts, packBack(setId, art))

  const group = new Group()
  group.add(...faces(parts, pillowGeometry(w, h, 0, tearV), front, back))
  // The strip pivots at the left end of the tear line, so it peels from the right
  const strip = new Group()
  strip.position.set(-w / 2, (tearV - 0.5) * h, 0)
  const stripFaces = faces(parts, pillowGeometry(w, h, tearV, 1), front, back)
  for (const mesh of stripFaces) mesh.position.set(w / 2, -(tearV - 0.5) * h, 0)
  strip.add(...stripFaces)
  group.add(strip)
  return { setId, group, strip }
}

const tagCanvases = new Map<string, CanvasTexture>()
const TAG_FONT = '"M PLUS Rounded 1c", system-ui, sans-serif'

/**
 * A set's name tag, printed on card and pinned to the riser under its pack:
 * the name, and on the current set's tag "Showing now" with a yellow dot, in
 * the interface's font and colours. Redrawn once the font has loaded. Cached
 * per set and state, so a rebuild reuses it.
 */
function tagTexture(label: string, current: boolean): CanvasTexture | null {
  const key = `${label}|${current}`
  const cached = tagCanvases.get(key)
  if (cached) return cached
  const px = PACK_STYLE.tag.px
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const name = `800 ${Math.round(px * 0.44)}px ${TAG_FONT}`
  const now = `700 ${Math.round(px * 0.34)}px ${TAG_FONT}`
  const draw = () => {
    ctx.font = name
    const nameW = ctx.measureText(label).width
    ctx.font = now
    const nowW = current ? ctx.measureText('Showing now').width + px * 0.3 : 0
    canvas.width = Math.ceil(Math.max(nameW, nowW) + px * 0.7)
    canvas.height = Math.round(px * (current ? PACK_STYLE.tag.current : 1))
    const r = px * 0.2
    const line = Math.max(2, px * 0.05)
    ctx.beginPath()
    ctx.roundRect(line / 2, line / 2, canvas.width - line, canvas.height - line, r)
    ctx.fillStyle = current ? '#fff3b8' : '#ffffff'
    ctx.fill()
    ctx.lineWidth = line
    ctx.strokeStyle = '#1b2a5c'
    ctx.stroke()
    ctx.fillStyle = '#1b2a5c'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = name
    const cx = canvas.width / 2
    ctx.fillText(label, cx, current ? px * 0.48 : px * 0.53)
    if (!current) return
    ctx.font = now
    const y = px * 1.0
    const dot = px * 0.08
    const textX = cx + dot * 1.6
    ctx.fillStyle = '#56628f'
    ctx.fillText('Showing now', textX, y)
    const left = textX - ctx.measureText('Showing now').width / 2 - dot * 2
    ctx.beginPath()
    ctx.arc(left, y, dot, 0, Math.PI * 2)
    ctx.fillStyle = '#ffcb05'
    ctx.fill()
    ctx.lineWidth = Math.max(1, px * 0.025)
    ctx.strokeStyle = '#1b2a5c'
    ctx.stroke()
  }
  draw()
  const tex = new CanvasTexture(canvas)
  tex.anisotropy = 4
  tagCanvases.set(key, tex)
  // The interface's font may still be loading: draw again with it, at the same width share
  document.fonts?.load(name).then(() => {
    draw()
    tex.needsUpdate = true
  })
  return tex
}

/**
 * Every set's pack, in the given order, standing on an oak riser with its
 * name tag pinned to the riser under it: a shallow arc on a desktop (two
 * tiers on a tall window, so the packs can be bigger), a row on a phone that
 * PackAnimator slides to bring one to the middle. The current set's pack
 * stands a little forward.
 */
export function buildPackRow(
  scene: Scene,
  dims: DerivedDimensions,
  setIds: string[],
  options: {
    single: boolean
    plain: boolean
    currentSetId: string
    labels?: Record<string, string>
  },
): PackParts {
  const s = PACK_STYLE
  const ids = setIds.filter((id) => packTexture(id))
  const n = ids.length
  const layout = packLayout(dims, n, options.single)
  const root = new Group()
  const row = new Group()
  root.add(row)
  const parts: PackParts = {
    root,
    row,
    packs: [],
    w: layout.w,
    h: layout.h,
    step: layout.step,
    single: options.single,
    centre: layout.centre,
    chosenScale: layout.chosenScale,
    tags: [],
    plain: options.plain,
    wrappers: [],
    materials: [],
    geometries: [],
  }

  // The box's own oak scan, when it has one, so the riser reads as a plinth of the same wood
  const oak = (scene.userData.room as { wood?: MeshStandardMaterial[] } | undefined)?.wood?.[1]
  const riserMat = new MeshStandardMaterial({
    color: oak?.map ? oak.color.clone() : paint(s.riser.color),
    emissive: oak?.map ? oak.color.clone() : paint(s.riser.color),
    emissiveIntensity: options.plain ? s.glow.plain : s.riser.glow,
    roughness: 0.7,
    map: oak?.map ?? null,
    emissiveMap: oak?.map ?? null,
    normalMap: oak?.normalMap ?? null,
  })
  parts.materials.push(riserMat)
  if (!options.plain) {
    const glows = (scene.userData.glowMaterials ??= []) as [MeshStandardMaterial, number][]
    glows.push([riserMat, s.riser.glow])
  }

  const floorY = -dims.screenH / 2
  for (const tier of layout.tiers) {
    const count = tier.ids.length
    // An oak riser under the tier, from the floor to where its packs stand; its front just ahead of them
    const front = layout.front - (layout.z - tier.z)
    const riserH = tier.top - floorY
    // Inside the walls: on a phone the riser spans the box, in an arc it is as wide as its packs
    const riserW = Math.min(
      options.single ? dims.screenW : layout.step * count + layout.w * 0.4,
      dims.screenW - 0.6,
    )
    const riserGeo = new RoundedBoxGeometry(riserW, riserH, layout.depth, 3, 0.3)
    parts.geometries.push(riserGeo)
    const riser = new Mesh(riserGeo, riserMat)
    riser.position.set(0, floorY + riserH / 2, front - layout.depth / 2)
    riser.castShadow = riser.receiveShadow = true
    root.add(riser)

    tier.ids.forEach((index, i) => {
      const setId = ids[index]!
      const made = buildPack(parts, setId)
      if (!made) return
      // -0.5 at the left end of the arc, 0.5 at the right
      const t = options.single || count < 2 ? 0 : i / (count - 1) - 0.5
      // One at a time they all stand in the middle, the hidden ones down in the riser (PackAnimator)
      const x = options.single ? 0 : t * layout.step * (count - 1)
      const current = setId === options.currentSetId
      const forward = (s.arc.forward * 4 * t * t + (current ? s.current : 0)) * layout.flatten
      const jitter = Math.sin(index * 12.9898) * 0.5
      const pack: PackMesh = {
        ...made,
        rest: new Vector3(x, tier.top + (layout.h / 2) * Math.cos(s.lean), tier.z + forward),
        restTurn: -t * s.arc.turn + (options.single ? 0 : jitter * 0.12),
        restTilt: -s.lean - jitter * 0.04,
        restRoll: options.single ? 0 : jitter * 0.03,
      }
      pack.group.rotation.order = 'YXZ'
      pack.group.position.copy(pack.rest)
      pack.group.rotation.set(pack.restTilt, pack.restTurn, pack.restRoll)
      row.add(pack.group)
      parts.packs.push(pack)
      // One at a time, only the current set's pack is up to begin with (PackAnimator takes over)
      if (options.single) pack.group.visible = current

      // Its name tag on the riser's face, printed, so it moves with the box exactly
      const map = tagTexture(options.labels?.[setId] ?? setId, current)
      if (!map) return
      const image = map.image as HTMLCanvasElement
      const tagH = layout.h * s.tag.height * (current ? s.tag.current : 1)
      const tagW = Math.min(tagH * (image.width / image.height), layout.step * 0.94)
      const tagGeo = new PlaneGeometry(tagW, tagH)
      const tagMat = new MeshStandardMaterial({
        map,
        emissive: 0xffffff,
        emissiveMap: map,
        emissiveIntensity: options.plain ? s.glow.plain : s.glow.lit,
        roughness: 0.8,
        // The canvas is clear round the tag's rounded corners
        alphaTest: 0.5,
      })
      parts.geometries.push(tagGeo)
      parts.materials.push(tagMat)
      parts.wrappers.push(tagMat)
      const tag = new Mesh(tagGeo, tagMat)
      tag.position.set(x, tier.top - layout.h * s.tag.gap - tagH / 2, front + 0.02)
      tag.receiveShadow = true
      row.add(tag)
      parts.tags.push(tag)
      pack.tag = tag
      if (options.single) tag.visible = current
    })
  }
  scene.add(root)
  return parts
}

const CANDLELIGHT = new Color(PACK_STYLE.glow.dimmedTint)
const WHITE = new Color(0xffffff)

/** Follow "Dim lights": the packs keep enough glow to stay readable by candlelight. */
export function tickPackLights(parts: PackParts, dimmed: boolean, dt: number): void {
  if (parts.plain) return
  const s = PACK_STYLE
  const k = 1 - Math.pow(0.15, dt)
  const tint = dimmed ? CANDLELIGHT : WHITE
  for (const m of parts.wrappers) {
    m.emissiveIntensity += ((dimmed ? s.glow.dimmed : s.glow.lit) - m.emissiveIntensity) * k
    m.emissive.lerp(tint, k)
    m.envMapIntensity += (s.shine * (dimmed ? s.shineDimmed : 1) - m.envMapIntensity) * k
  }
}

/** A pack's outline on the screen, in CSS pixels (its corners at rest, ignoring the pillow). */
export function packScreenRect(
  parts: PackParts,
  pack: PackMesh,
  camera: Camera,
  viewport: { width: number; height: number },
) {
  const { w, h } = parts
  pack.group.updateWorldMatrix(true, false)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const corner = new Vector3()
  for (const x of [-w / 2, w / 2]) {
    for (const y of [-h / 2, h / 2]) {
      corner.set(x, y, 0).applyMatrix4(pack.group.matrixWorld).project(camera)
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

/** Take the picker out of the scene and free what was made for it (the art and backs are cached and stay). */
export function disposePacks(scene: Scene, parts: PackParts): void {
  scene.remove(parts.root)
  const glows = scene.userData.glowMaterials as [MeshStandardMaterial, number][] | undefined
  if (glows) scene.userData.glowMaterials = glows.filter(([m]) => !parts.materials.includes(m))
  for (const m of parts.materials) m.dispose()
  for (const g of parts.geometries) g.dispose()
}
