import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  EquirectangularReflectionMapping,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  TorusGeometry,
  Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { BufferGeometry, Material, Scene, Texture } from 'three'
import type { DerivedDimensions } from '@/types'
import { CARD_ASPECT } from '@/three/buildCard'
import { drawShape, paint } from '@/three/buildBox'
import type { BinderFinish, BinderLook, BinderMotif } from '@/data/rooms'
import { mulberry32 } from '@/three/utils'
import { POCKETS_PER_PAGE } from '@/data/binderPages'

/**
 * The binder view: an open collector's binder standing in the middle of the
 * box, a little behind the screen plane and tilted back, its two pages in a
 * shallow V (one page on a phone). Back to front each page has a padded,
 * stitched cover, a black pocket page, the cards in 3×3 pockets and the clear
 * sleeve over them; chrome D-rings on a ring plate sit along the spine and
 * pass through the pages' punched holes.
 *
 * The sleeve is two layers: a faint haze with the welded seams and pocket
 * mouths, and a gloss layer that only adds reflections (of a soft lamp, see
 * roomReflection) bent by each pocket's slight bulge, so the sheen slides
 * over the pockets when the head or mouse moves.
 *
 * Everything about the look lives in BINDER_STYLE and buildBinder(), so the
 * binder can be restyled here without touching the paging or the animation.
 * The cover, its stitching and tooled motif, and the rings are the set's own
 * (`BinderLook` in rooms.ts); restyleBinder() switches them in place.
 * Sizes are fractions of a pocket card's width, so the binder scales with
 * the box. A turning page is drawn by a separate two-sided "leaf" (see
 * BinderAnimator).
 */

export const BINDER_STYLE = {
  /** Gap between pockets, and between pockets and the page edge. */
  pocketGap: 0.07,
  /** Cover board showing round the pages. */
  coverMargin: 0.14,
  /** Gap between the two pages, where the rings sit. */
  spineGap: 0.36,
  /** Room left of a phone's single page for its rings. */
  phoneRingMargin: 0.3,
  /** Share of the box's width the binder may fill (a desktop spread, a phone page). */
  fitWidth: { spread: 0.8, page: 0.94 },
  /** Share of the height between the toolbar and the dock the binder may fill, as seen from the eye. */
  fitHeight: 0.88,
  /**
   * What the interface covers at the top and bottom of the window, in CSS
   * pixels: the toolbar's middle is free on a desktop, the dock (with its hint
   * line) sits along the bottom. The binder is fitted between them, so the
   * dock never covers the bottom row of pockets, even in a short window.
   * The bottom is at least this, more while the camera prompt shows
   * (measured from the page, see uiFrame).
   */
  uiPx: { desktop: { top: 40, bottom: 132 }, phone: { top: 116, bottom: 140 } },
  /** Distance behind the screen plane, as a share of the box depth. */
  depth: 0.3,
  /** Tilted back, top away from the viewer (radians). */
  tilt: (10 * Math.PI) / 180,
  /** Each page turned toward the viewer, making the V (radians). */
  pageAngle: (5 * Math.PI) / 180,
  /** Layer offsets toward the viewer, in centimetres. */
  coverZ: -0.25,
  cardZ: 0.06,
  sleeveZ: 0.3,
  coverThickness: 0.45,
  boardThickness: 0.08,
  /** D-rings: tube thickness per ring radius, and how far they arch out per radius. */
  ring: { tube: 0.12, depth: 0.85 },
  colors: {
    /** The black pocket page and the faint outline of each pocket on it */
    board: '#17191f',
    slot: '#2a2e39',
    emptyPocket: 0xd9dce4,
    highlight: '#ffcb05',
  },
  /** The rings' metal, per set look. */
  ringMetal: { silver: 0xe4e7ee, gold: 0xe6bd5c },
  /**
   * How each cover finish takes the light: leatherette is rough and grainy,
   * gloss is lacquered (smoother, the grain faint, the lamp reflected), metallic
   * is a foil whose reflection is tinted by the cover's colour. `shine` is the
   * reflection strength, faded by "Dim lights" like the sleeves'.
   */
  finish: {
    matte: { roughness: 0.62, metalness: 0, bump: 1.2, shine: 0 },
    gloss: { roughness: 0.24, metalness: 0, bump: 0.35, shine: 1.1 },
    metallic: { roughness: 0.34, metalness: 0.6, bump: 0.6, shine: 1.8 },
  } satisfies Record<BinderFinish, { roughness: number; metalness: number; bump: number; shine: number }>,
  /** The tooled motif in the cover's border: its size per border width, its strength (0–1). */
  motif: { size: 0.24, strength: 0.3 },
  /** Each surface's own glow, faded by "Dim lights" (see GLOW in buildBox). */
  glow: { board: 0.3 },
  /** The cover's glow, lit and dimmed: by candlelight its outline still shows round the pages. */
  coverGlow: { lit: 0.3, dimmed: 0.1 },
  /**
   * How much of the room's light the pocket cards take. The binder stands near
   * the lamps, and a full-white card under them clips (the art washes out), so
   * the cards are a little grey: lit, they come out near their print's colours,
   * like the single card's shader, which shows the print as it is.
   */
  cardAlbedo: 0.68,
  /** The pocket cards' own glow, lit and dimmed: they stay readable by candlelight, like the fan's cards. */
  cardGlow: { lit: 0.14, dimmed: 0.34, dimmedTint: 0xffc890 },
  /** Reflection strength of the sleeve gloss and the rings, lit (dimming keeps a share of it). */
  shine: { sleeve: 2.2, ring: 1.6, dimmed: 0.25 },
  /** The gloss layer's strength, which also scales the lamps' highlights on it. */
  gloss: 0.42,
} as const

export interface BinderLayout {
  /** Pages showing: 2 (a spread) or 1 (a phone). */
  pages: 1 | 2
  cardW: number
  cardH: number
  gap: number
  pageW: number
  pageH: number
  spineGap: number
  coverMargin: number
  ringMargin: number
  /** Radius of the D-rings. */
  ringR: number
  /** Centre of the binder (the spine on desktop). */
  center: { x: number; y: number; z: number }
  tilt: number
  pageAngle: number
}

/**
 * Ring radius per unit of card width. A ring's feet stand in the page's
 * punched holes, half a pocket gap in from its spine edge: on a desktop
 * spread on both pages, on a phone on the page and on the cover's ring margin.
 */
function ringRadiusPerCw(pages: 1 | 2) {
  const s = BINDER_STYLE
  return pages === 2
    ? s.spineGap / 2 + s.pocketGap / 2
    : (0.8 * s.phoneRingMargin + s.pocketGap / 2) / 2
}

/** Shares of the window's height the interface covers at its top and bottom. */
export interface UiFrame {
  top: number
  bottom: number
}

/**
 * How far up the window the bottom stack (the dock, and the camera prompt
 * while it shows) reaches, in CSS pixels; 0 before it is laid out. A prompt
 * on its way out doesn't count.
 */
function bottomStackPx(h: number): number {
  if (typeof document === 'undefined') return 0
  const shown = document.querySelectorAll('.bottom-stack > :not(.prompt-leave-active)')
  let top = h
  for (const el of shown) top = Math.min(top, el.getBoundingClientRect().top)
  return h - top
}

/** The interface's frame in the current window. */
function uiFrame(isMobile: boolean): UiFrame {
  const px = BINDER_STYLE.uiPx[isMobile ? 'phone' : 'desktop']
  const h = typeof window === 'undefined' ? 900 : Math.max(window.innerHeight, 1)
  const bottom = Math.max(px.bottom, bottomStackPx(h))
  // Never let the interface squeeze the binder below half the window
  const k = Math.min(1, (0.5 * h) / (px.top + bottom))
  return { top: (px.top * k) / h, bottom: (bottom * k) / h }
}

/**
 * Size and place the binder so it fits the box with margin, on a laptop or a
 * phone, and shows between the toolbar and the dock (`frame`) as seen from
 * the eye at its resting place.
 */
export function binderLayout(
  dims: DerivedDimensions,
  isMobile: boolean,
  frame: UiFrame = uiFrame(isMobile),
): BinderLayout {
  const s = BINDER_STYLE
  const pages = isMobile ? 1 : 2
  // Widths and heights per unit of pocket-card width
  const pagePerCw = 3 + 4 * s.pocketGap
  const widthPerCw =
    pages === 2
      ? 2 * pagePerCw + s.spineGap + 2 * s.coverMargin
      : pagePerCw + s.phoneRingMargin + 2 * s.coverMargin
  const heightPerCw = 3 / CARD_ASPECT + 4 * s.pocketGap + 2 * s.coverMargin
  // Behind the screen plane the binder looks smaller by this much from the eye
  const seen = dims.eyeDefaultZ / (dims.eyeDefaultZ + dims.boxD * s.depth)
  // The band between the toolbar and the dock, on the screen plane
  const bandTop = dims.screenH * (0.5 - frame.top)
  const bandBottom = dims.screenH * (frame.bottom - 0.5)
  let cardW = Math.min(
    (dims.screenW * s.fitWidth[pages === 2 ? 'spread' : 'page']) / widthPerCw,
    ((bandTop - bandBottom) * s.fitHeight) / seen / heightPerCw,
  )
  // Depth either side of the centre: the rings in front and the cover behind
  // stay put; the tilt and the V add depth with the binder's size
  const ringsPerCw = ringRadiusPerCw(pages) * (s.ring.depth + s.ring.tube)
  const fixed = Math.max(ringsPerCw * cardW, -s.coverZ + s.coverThickness)
  const anglesPerCw =
    (heightPerCw / 2) * Math.sin(s.tilt) + (pages === 2 ? pagePerCw * Math.sin(s.pageAngle) : 0)
  // A shallow box flattens the tilt and the V; only one too shallow even for that shrinks the binder
  const margin = 0.3
  const room = dims.boxD / 2 - margin
  if (ringsPerCw * cardW > room) cardW = room / ringsPerCw
  const flatten = Math.min(1, Math.max(0, (room - fixed) / (anglesPerCw * cardW)))
  const reach = fixed + anglesPerCw * cardW * flatten
  const cardH = cardW / CARD_ASPECT
  const gap = cardW * s.pocketGap
  const pageW = 3 * cardW + 4 * gap
  const pageH = 3 * cardH + 4 * gap
  const z = -Math.min(Math.max(dims.boxD * s.depth, reach + margin), dims.boxD - reach - margin)
  return {
    pages,
    cardW,
    cardH,
    gap,
    pageW,
    pageH,
    spineGap: pages === 2 ? cardW * s.spineGap : 0,
    coverMargin: cardW * s.coverMargin,
    ringMargin: pages === 1 ? cardW * s.phoneRingMargin : 0,
    ringR: cardW * ringRadiusPerCw(pages),
    center: { x: 0, y: (bandTop + bandBottom) / 2 / seen, z },
    tilt: s.tilt * flatten,
    pageAngle: pages === 2 ? s.pageAngle * flatten : 0,
  }
}

/** One side of a page: a group turning about the spine, its 3×3 pocket cards in reading order. */
export interface BinderPage {
  group: Group
  /** Holds the layers; a mirrored side flips its z to face the back (see fillPage). */
  inner: Group
  pockets: Mesh<PlaneGeometry, MeshStandardMaterial>[]
}

/** The turning page: one board with pockets on both sides, like a real pocket page. */
export interface BinderLeaf extends BinderPage {
  /** The pockets on the page's back, filled mirrored. */
  back: BinderPage
}

export interface BinderParts {
  root: Group
  layout: BinderLayout
  /** [left, right] on desktop, [page] on a phone. */
  pages: BinderPage[]
  /** The page that turns; hidden unless a turn is running. */
  leaf: BinderLeaf
  /** Rest rotation (about Y) of each page, matching `pages`. */
  pageRotations: number[]
  /** The glow behind the highlighted pocket card; BinderAnimator moves it to the card. */
  highlight: Mesh<PlaneGeometry, MeshBasicMaterial>
  /** Pocket card materials: their glow follows the lights in BinderAnimator, not the walls'. */
  cards: MeshStandardMaterial[]
  /** The cover's material, its glow also dimmed by BinderAnimator. */
  cover: MeshStandardMaterial
  /** The rings' and ring plate's metal. */
  rings: MeshStandardMaterial
  /** The set's look the cover and rings wear. */
  look: BinderLook
  /** Materials with a reflection, and their lit strength, also dimmed by BinderAnimator. */
  shiny: [MeshStandardMaterial, number][]
  materials: Material[]
  geometries: BufferGeometry[]
  /** Textures made for this binder's size (the shared ones are cached). */
  textures: Texture[]
}

// ── Procedural textures ──

function canvas2d(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, ctx: canvas.getContext('2d') }
}

/** The page in canvas pixels: `k` pixels per card width, pockets in reading order. */
function pageGrid(k: number) {
  const s = BINDER_STYLE
  const cw = k
  const ch = k / CARD_ASPECT
  const g = k * s.pocketGap
  const w = Math.round(3 * cw + 4 * g)
  const h = Math.round(3 * ch + 4 * g)
  const pockets = Array.from({ length: POCKETS_PER_PAGE }, (_, i) => ({
    x: g + (i % 3) * (cw + g),
    y: g + Math.floor(i / 3) * (ch + g),
  }))
  return { w, h, cw, ch, g, pockets }
}

/** Where the D-rings pass through a page, as shares of the page height from its centre. */
const RING_ROWS = [-0.32, 0, 0.32]

const cached: {
  board?: CanvasTexture | null
  haze?: CanvasTexture | null
  quilt?: CanvasTexture | null
  grain?: CanvasTexture | null
  room?: CanvasTexture | null
  glow?: CanvasTexture | null
} = {}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/**
 * The black pocket page: a slightly lighter, rounded outline where each
 * pocket is, with a faint Poké Ball in it, so an empty pocket (the end of the
 * set, or a card taken out) still reads as a pocket. The punched holes for
 * the rings run down its spine edge (u = 0).
 */
function boardMap(): CanvasTexture | null {
  if (cached.board !== undefined) return cached.board
  const { w, h, cw, ch, g, pockets } = pageGrid(256)
  const { canvas, ctx } = canvas2d(w, h)
  if (!ctx) return (cached.board = null)
  const c = BINDER_STYLE.colors
  ctx.fillStyle = c.board
  ctx.fillRect(0, 0, w, h)
  for (const p of pockets) {
    roundRect(ctx, p.x, p.y, cw, ch, cw * 0.045)
    ctx.fillStyle = c.slot
    ctx.fill()
    // The Poké Ball, a faint emboss in the middle of the pocket
    const cx = p.x + cw / 2
    const cy = p.y + ch / 2
    const r = cw * 0.17
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'
    ctx.lineWidth = Math.max(1.5, cw * 0.018)
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.moveTo(cx - r, cy)
    ctx.lineTo(cx - r * 0.32, cy)
    ctx.moveTo(cx + r * 0.32, cy)
    ctx.lineTo(cx + r, cy)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.32, 0, Math.PI * 2)
    ctx.stroke()
  }
  // Punched holes on the spine edge, where the rings go through
  ctx.fillStyle = '#050507'
  for (const f of RING_ROWS) {
    ctx.beginPath()
    ctx.arc(g / 2, h / 2 - f * h, g * 0.42, 0, Math.PI * 2)
    ctx.fill()
  }
  return (cached.board = new CanvasTexture(canvas))
}

/**
 * The sleeve's own look, white on clear: a faint haze, the welded seams
 * between the pockets, each pocket's mouth along its top with a thumb notch,
 * and the reinforced rims of the punched holes.
 */
function hazeMap(): CanvasTexture | null {
  if (cached.haze !== undefined) return cached.haze
  const { w, h, cw, ch, g, pockets } = pageGrid(256)
  const { canvas, ctx } = canvas2d(w, h)
  if (!ctx) return (cached.haze = null)
  ctx.fillStyle = 'rgba(255,255,255,0.02)'
  ctx.fillRect(0, 0, w, h)
  // Welds: the frosted strips between pockets, with a crisp line down the middle
  ctx.fillStyle = 'rgba(255,255,255,0.16)'
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(i * (cw + g), 0, g, h)
    ctx.fillRect(0, i * (ch + g), w, g)
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    const x = i * (cw + g) + g / 2
    ctx.moveTo(x, 0)
    ctx.lineTo(x, h)
  }
  ctx.stroke()
  // Pocket mouths: a bright edge just under the top weld, dipping into a thumb notch
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = 2
  for (const p of pockets) {
    const y = p.y + 2
    const r = cw * 0.11
    const cx = p.x + cw / 2
    ctx.beginPath()
    ctx.moveTo(p.x, y)
    ctx.lineTo(cx - r, y)
    ctx.arc(cx, y, r, Math.PI, 0, true)
    ctx.lineTo(p.x + cw, y)
    ctx.stroke()
  }
  // Rims of the punched holes
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'
  ctx.lineWidth = 2
  for (const f of RING_ROWS) {
    ctx.beginPath()
    ctx.arc(g / 2, h / 2 - f * h, g * 0.42, 0, Math.PI * 2)
    ctx.stroke()
  }
  return (cached.haze = new CanvasTexture(canvas))
}

/**
 * A normal map of the sleeve: each pocket bulges a little over its card and
 * dips into the welds, so the gloss breaks up pocket by pocket.
 */
function quiltMap(): CanvasTexture | null {
  if (cached.quilt !== undefined) return cached.quilt
  const { w, h, cw, ch, pockets } = pageGrid(96)
  const { canvas, ctx } = canvas2d(w, h)
  if (!ctx) return (cached.quilt = null)
  const edge = cw * 0.22
  const height = new Float32Array(w * h)
  for (const p of pockets) {
    for (let y = Math.floor(p.y); y < Math.ceil(p.y + ch) && y < h; y++) {
      for (let x = Math.floor(p.x); x < Math.ceil(p.x + cw) && x < w; x++) {
        const d = Math.min(x - p.x, p.x + cw - x, y - p.y, p.y + ch - y)
        const t = Math.min(1, Math.max(0, d / edge))
        height[y * w + x] = t * t * (3 - 2 * t)
      }
    }
  }
  const img = ctx.createImageData(w, h)
  const at = (x: number, y: number) =>
    height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]!
  const k = 2.2
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Canvas rows run down, texture v runs up
      const nx = -(at(x + 1, y) - at(x - 1, y)) * k
      const ny = (at(x, y + 1) - at(x, y - 1)) * k
      const len = Math.hypot(nx, ny, 1)
      const o = (y * w + x) * 4
      img.data[o] = (nx / len) * 127.5 + 127.5
      img.data[o + 1] = (ny / len) * 127.5 + 127.5
      img.data[o + 2] = (1 / len) * 127.5 + 127.5
      img.data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return (cached.quilt = new CanvasTexture(canvas))
}

/** Fine pebble grain for the leatherette, as a tiling bump map. */
function grainMap(): CanvasTexture | null {
  if (cached.grain !== undefined) return cached.grain
  const size = 128
  const { canvas, ctx } = canvas2d(size, size)
  if (!ctx) return (cached.grain = null)
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, size, size)
  const rand = mulberry32(7)
  for (let i = 0; i < 900; i++) {
    const v = Math.floor(90 + rand() * 120)
    ctx.fillStyle = `rgb(${v},${v},${v})`
    ctx.beginPath()
    // Drawn three times so the pebbles wrap across the tile's edges
    const x = rand() * size
    const y = rand() * size
    const r = 1 + rand() * 2.2
    for (const [dx, dy] of [[0, 0], [-size, 0], [0, -size], [-size, -size]] as const) {
      ctx.moveTo(x + dx + r, y + dy)
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2)
    }
    ctx.fill()
  }
  const tex = new CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = RepeatWrapping
  return (cached.grain = tex)
}

/**
 * What the sleeves and rings reflect: a dim room with a soft lamp above and
 * behind the viewer (where the box's light comes from) and a fainter window
 * to one side. On the equirectangular map, the direction toward the viewer
 * (+z) is at u = 0.75 and up is toward the top.
 */
export function roomReflection(): CanvasTexture | null {
  if (cached.room !== undefined) return cached.room
  const w = 256
  const h = 128
  const { canvas, ctx } = canvas2d(w, h)
  if (!ctx) return (cached.room = null)
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#16161b')
  sky.addColorStop(0.5, '#08080a')
  sky.addColorStop(1, '#000000')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  const softbox = (u: number, v: number, rw: number, rh: number, alpha: number) => {
    ctx.save()
    ctx.filter = 'blur(2px)'
    ctx.fillStyle = `rgba(255,250,240,${alpha})`
    roundRect(ctx, u * w - (rw * w) / 2, (1 - v) * h - (rh * h) / 2, rw * w, rh * h, 4)
    ctx.fill()
    ctx.restore()
  }
  softbox(0.79, 0.68, 0.06, 0.09, 0.9)
  softbox(0.66, 0.6, 0.025, 0.16, 0.4)
  const tex = new CanvasTexture(canvas)
  tex.mapping = EquirectangularReflectionMapping
  return (cached.room = tex)
}

/** The highlight glow's canvas: a card-sized rim with room round it for the blur. */
const GLOW = { w: 160, h: Math.round(160 / CARD_ASPECT), pad: 22 }

/** A soft yellow glow round a card, for the highlight. */
function glowMap(): CanvasTexture | null {
  if (cached.glow !== undefined) return cached.glow
  const { w, h, pad } = GLOW
  const { canvas, ctx } = canvas2d(w + 2 * pad, h + 2 * pad)
  if (!ctx) return (cached.glow = null)
  ctx.shadowColor = BINDER_STYLE.colors.highlight
  ctx.shadowBlur = 16
  ctx.strokeStyle = BINDER_STYLE.colors.highlight
  ctx.lineWidth = 6
  for (let i = 0; i < 2; i++) {
    roundRect(ctx, pad, pad, w, h, 9)
    ctx.stroke()
  }
  return (cached.glow = new CanvasTexture(canvas))
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`

/** A Poké Ball's outline, centred on the origin, `r` in radius: the 151 binder's motif. */
export function drawPokeball(ctx: CanvasRenderingContext2D, r: number) {
  ctx.lineWidth = r * 0.2
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2)
  ctx.moveTo(-r * 0.9, 0)
  ctx.lineTo(-r * 0.32, 0)
  ctx.moveTo(r * 0.32, 0)
  ctx.lineTo(r * 0.9, 0)
  ctx.moveTo(r * 0.28, 0)
  ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2)
  ctx.stroke()
}

/** One motif tooled into the leather: a dark impression with a light lip below it. */
function toolMotif(ctx: CanvasRenderingContext2D, motif: BinderMotif, x: number, y: number, r: number) {
  const a = BINDER_STYLE.motif.strength
  const lip = Math.max(1, r * 0.12)
  for (const [dy, color] of [
    [lip, `rgba(255,255,255,${a * 0.7})`],
    [0, `rgba(0,0,0,${a * 1.6})`],
  ] as const) {
    ctx.save()
    ctx.translate(x, y + dy)
    ctx.fillStyle = ctx.strokeStyle = color
    if (motif === 'pokeball') drawPokeball(ctx, r)
    else drawShape(ctx, motif, r)
    ctx.restore()
  }
}

/**
 * The cover's face in the set's look: its colour, darker toward the edges,
 * its motif tooled in a row round the border, and contrast stitching inset
 * round the edge. `w` × `h` cm, `margin` cm of it showing round the pages.
 */
function coverMap(w: number, h: number, margin: number, look: BinderLook): CanvasTexture | null {
  const pxPerCm = 1024 / Math.max(w, h)
  const W = Math.round(w * pxPerCm)
  const H = Math.round(h * pxPerCm)
  const { canvas, ctx } = canvas2d(W, H)
  if (!ctx) return null
  ctx.fillStyle = hex(look.cover)
  ctx.fillRect(0, 0, W, H)
  const shade = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75)
  shade.addColorStop(0, 'rgba(255,255,255,0.05)')
  shade.addColorStop(1, 'rgba(0,0,0,0.3)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)
  const m = margin * pxPerCm
  const inset = m * 0.2
  // The motif runs round the border between the stitching and the pages
  const band = m * 0.6
  const r = m * BINDER_STYLE.motif.size
  const step = r * 3.4
  const row = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const n = Math.max(1, Math.floor(len / step))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      toolMotif(ctx, look.motif, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r)
    }
  }
  row(band, band, W - band, band)
  row(band, H - band, W - band, H - band)
  row(band, band + step, band, H - band - step)
  row(W - band, band + step, W - band, H - band - step)
  const dash = 0.22 * pxPerCm
  ctx.setLineDash([dash, dash * 0.6])
  ctx.lineCap = 'round'
  // A shadow line under the thread sinks it into the padding
  ctx.lineWidth = Math.max(2, 0.07 * pxPerCm)
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'
  roundRect(ctx, inset, inset + 1.5, W - 2 * inset, H - 2 * inset, inset * 0.8)
  ctx.stroke()
  ctx.strokeStyle = hex(look.stitch)
  roundRect(ctx, inset, inset, W - 2 * inset, H - 2 * inset, inset * 0.8)
  ctx.stroke()
  return new CanvasTexture(canvas)
}

/** The cover's size: the page plus its border, reaching to the spine (or a phone's ring margin). */
function coverSize(layout: BinderLayout) {
  return {
    w: layout.pageW + layout.coverMargin + (layout.pages === 2 ? layout.spineGap / 2 : layout.ringMargin),
    h: layout.pageH + 2 * layout.coverMargin,
  }
}

/** Dress the cover and rings in a look: its colour, stitching, motif, finish and ring metal. */
function dressCover(
  cover: MeshStandardMaterial,
  rings: MeshStandardMaterial,
  layout: BinderLayout,
  look: BinderLook,
): CanvasTexture | null {
  const { w, h } = coverSize(layout)
  const tex = coverMap(w, h, layout.coverMargin, look)
  // Without a canvas the cover is plainly painted
  const tint = tex ? 0xffffff : look.cover
  cover.color.copy(paint(tint))
  cover.emissive.copy(paint(tint))
  cover.map = cover.emissiveMap = tex
  const f = BINDER_STYLE.finish[look.finish]
  cover.roughness = f.roughness
  cover.metalness = f.metalness
  cover.bumpScale = f.bump
  rings.color.copy(paint(BINDER_STYLE.ringMetal[look.ring]))
  cover.needsUpdate = true
  return tex
}

/**
 * Restyle a built binder for another set, in place: the cover's colour,
 * stitching, motif and finish, and the rings' metal. The old cover texture is
 * disposed. The pages, sleeves and pockets are the same in every set.
 */
export function restyleBinder(parts: BinderParts, look: BinderLook): void {
  if (parts.look === look) return
  parts.look = look
  const old = parts.cover.map
  const tex = dressCover(parts.cover, parts.rings, parts.layout, look)
  parts.textures = parts.textures.filter((t) => t !== old)
  if (old) old.dispose()
  if (tex) parts.textures.push(tex)
  const shine = parts.shiny.find(([m]) => m === parts.cover)
  // The reflection's lit strength; BinderAnimator eases the material toward it
  if (shine) shine[1] = BINDER_STYLE.finish[look.finish].shine
}

// ── Layout helpers ──

/** The x of a pocket's centre on a page whose near edge is at x0. */
function pocketX(layout: BinderLayout, x0: number, col: number) {
  return x0 + layout.gap + layout.cardW / 2 + col * (layout.cardW + layout.gap)
}

function pocketY(layout: BinderLayout, row: number) {
  return layout.pageH / 2 - layout.gap - layout.cardH / 2 - row * (layout.cardH + layout.gap)
}

export function buildBinder(
  scene: Scene,
  dims: DerivedDimensions,
  isMobile: boolean,
  look: BinderLook,
): BinderParts {
  const s = BINDER_STYLE
  const layout = binderLayout(dims, isMobile)
  const { cardW, cardH, pageW, pageH, coverMargin, spineGap, gap, ringR } = layout
  const materials: Material[] = []
  const geometries: BufferGeometry[] = []
  const textures: Texture[] = []
  const cards: MeshStandardMaterial[] = []
  const shiny: [MeshStandardMaterial, number][] = []
  const glows = (scene.userData.glowMaterials ??= []) as [MeshStandardMaterial, number][]

  const glowing = (m: MeshStandardMaterial, glow: number) => {
    m.emissive.setHex(0xffffff)
    m.emissiveMap = m.map
    m.emissiveIntensity = glow
    materials.push(m)
    glows.push([m, glow])
    return m
  }
  const geo = <G extends BufferGeometry>(g: G) => {
    geometries.push(g)
    return g
  }
  const shade = (mesh: Mesh, cast = true) => {
    mesh.castShadow = cast
    mesh.receiveShadow = true
    return mesh
  }
  const room = roomReflection()

  // Cover: padded, stitched, in the set's look (see dressCover)
  const { w: coverW, h: coverH } = coverSize(layout)
  const grain = grainMap()
  // Not one of the room's glows: BinderAnimator keeps a little of it by candlelight
  const coverMat = new MeshStandardMaterial({
    emissiveIntensity: s.coverGlow.lit,
    bumpMap: grain,
    envMap: room,
    envMapIntensity: s.finish[look.finish].shine,
  })
  materials.push(coverMat)
  shiny.push([coverMat, s.finish[look.finish].shine])
  // Chrome or gold D-rings, dressed with the cover
  const ringMat = new MeshStandardMaterial({
    metalness: 1,
    roughness: 0.22,
    envMap: room,
    envMapIntensity: s.shine.ring,
  })
  materials.push(ringMat)
  shiny.push([ringMat, s.shine.ring])
  const coverTex = dressCover(coverMat, ringMat, layout, look)
  if (coverTex) textures.push(coverTex)
  if (grain) {
    // About one grain tile per 1.5 cm; the shared texture's repeat suits any cover of this layout
    grain.repeat.set(coverW / 1.5, coverH / 1.5)
  }
  const boardMat = glowing(
    new MeshStandardMaterial({ map: boardMap(), roughness: 0.8 }),
    s.glow.board,
  )
  const hazeMat = new MeshStandardMaterial({
    map: hazeMap(),
    transparent: true,
    roughness: 0.35,
    depthWrite: false,
  })
  glowing(hazeMat, 0.08)
  const glossMat = new MeshStandardMaterial({
    color: 0x000000,
    roughness: 0.14,
    metalness: 0,
    envMap: room,
    envMapIntensity: s.shine.sleeve,
    normalMap: quiltMap(),
    normalScale: new Vector2(0.6, 0.6),
    transparent: true,
    opacity: s.gloss,
    blending: AdditiveBlending,
    depthWrite: false,
  })
  materials.push(glossMat)
  shiny.push([glossMat, s.shine.sleeve])

  const cardGeo = geo(new PlaneGeometry(cardW, cardH))
  const boardGeo = geo(new BoxGeometry(pageW, pageH, s.boardThickness))
  const sleeveGeo = geo(new PlaneGeometry(pageW, pageH))
  const coverGeo = geo(
    new RoundedBoxGeometry(coverW, coverH, s.coverThickness, 3, Math.min(coverMargin * 0.45, s.coverThickness / 2)),
  )

  /**
   * One side of a page whose spine edge is at x0: its pocket cards and the
   * sleeve over them. `spineAtRight` turns the sleeve's punched edge round.
   */
  const makeSide = (x0: number, spineAtRight: boolean): Omit<BinderPage, 'group'> => {
    const inner = new Group()
    const pockets: BinderPage['pockets'] = []
    for (let i = 0; i < POCKETS_PER_PAGE; i++) {
      const material = new MeshStandardMaterial({
        color: paint(s.colors.emptyPocket).multiplyScalar(s.cardAlbedo),
        emissive: paint(0xffffff),
        emissiveIntensity: s.cardGlow.lit,
        roughness: 0.6,
        // The thumbnails' rounded corners show the pocket behind
        alphaTest: 0.5,
      })
      materials.push(material)
      cards.push(material)
      const pocket = shade(new Mesh(cardGeo, material)) as BinderPage['pockets'][number]
      pocket.position.set(pocketX(layout, x0, i % 3), pocketY(layout, Math.floor(i / 3)), s.cardZ)
      pocket.userData.home = { x: pocket.position.x, y: pocket.position.y, gap }
      pocket.userData.restY = pocket.position.y
      pocket.userData.pocketIndex = i
      pocket.userData.cardId = null
      pocket.visible = false
      inner.add(pocket)
      pockets.push(pocket)
    }
    const haze = new Mesh(sleeveGeo, hazeMat)
    const gloss = new Mesh(sleeveGeo, glossMat)
    haze.position.set(x0 + pageW / 2, 0, s.sleeveZ)
    gloss.position.set(x0 + pageW / 2, 0, s.sleeveZ + 0.005)
    haze.renderOrder = 10
    gloss.renderOrder = 11
    if (spineAtRight) haze.scale.x = gloss.scale.x = -1
    inner.add(haze, gloss)
    return { inner, pockets }
  }

  /**
   * A page group pivoting at x = 0 (the spine, or a phone page's ring edge),
   * its page spanning [x0, x0 + pageW]. The cover reaches to the pivot.
   */
  const makePage = (x0: number, withCover: boolean): BinderPage => {
    const group = new Group()
    const spineAtRight = x0 < 0
    const side = makeSide(x0, spineAtRight)
    group.add(side.inner)
    if (withCover) {
      const cover = shade(new Mesh(coverGeo, coverMat))
      const outward = x0 >= 0 ? 1 : -1
      cover.position.set((outward * coverW) / 2, 0, s.coverZ - s.coverThickness / 2)
      side.inner.add(cover)
    }
    const board = shade(new Mesh(boardGeo, boardMat))
    board.position.set(x0 + pageW / 2, 0, -s.boardThickness / 2)
    // The punched edge goes to the spine on either side
    if (spineAtRight) board.scale.x = -1
    side.inner.add(board)
    return { group, ...side }
  }

  const root = new Group()
  root.name = 'binder'
  root.position.set(layout.center.x, layout.center.y, layout.center.z)
  root.rotation.x = -layout.tilt

  const pages: BinderPage[] = []
  const pageRotations: number[] = []
  let leafX0: number
  if (layout.pages === 2) {
    const left = makePage(-(spineGap / 2 + pageW), true)
    const right = makePage(spineGap / 2, true)
    left.group.rotation.y = layout.pageAngle
    right.group.rotation.y = -layout.pageAngle
    pages.push(left, right)
    pageRotations.push(layout.pageAngle, -layout.pageAngle)
    leafX0 = spineGap / 2
  } else {
    // A phone's page pivots at its ring edge, left of the page
    const page = makePage(layout.ringMargin, true)
    page.group.position.x = -(pageW + layout.ringMargin) / 2
    pages.push(page)
    pageRotations.push(0)
    leafX0 = layout.ringMargin
  }
  for (const page of pages) root.add(page.group)

  // The leaf: one board, pockets and sleeve on both sides; its back side is
  // the front's mirror, turned round by fillPage
  const leafFront = makePage(leafX0, false)
  const leafBack = makeSide(leafX0, false)
  leafFront.group.add(leafBack.inner)
  const leaf: BinderLeaf = { ...leafFront, back: { group: leafFront.group, ...leafBack } }
  // Behind the board: fillPage mirrors it, its layers land on the board's back
  leafBack.inner.position.z = -s.boardThickness
  leafBack.inner.scale.z = -1
  leaf.group.position.x = layout.pages === 2 ? 0 : pages[0]!.group.position.x
  // The leaf sits a hair in front of the page it copies, so they don't flicker
  leaf.group.position.z = 0.02
  leaf.group.visible = false
  root.add(leaf.group)

  // D-rings on a ring plate along the spine (a phone's along its page's left
  // edge), their feet in the pages' punched holes
  const ringGeo = geo(new TorusGeometry(ringR, ringR * s.ring.tube, 12, 32, Math.PI))
  const ringX =
    layout.pages === 2
      ? 0
      : pages[0]!.group.position.x + layout.ringMargin + gap / 2 - ringR
  for (const f of RING_ROWS) {
    const ring = shade(new Mesh(ringGeo, ringMat))
    // The half-torus lies in the XZ plane, its arch in front of the pages
    ring.rotation.x = Math.PI / 2
    ring.scale.y = s.ring.depth
    ring.position.set(ringX, f * pageH, 0)
    root.add(ring)
  }
  const plateW = ringR * 1.1
  const plateGeo = geo(
    new RoundedBoxGeometry(plateW, pageH * 0.9, 0.22, 2, Math.min(plateW * 0.3, 0.1)),
  )
  const plate = shade(new Mesh(plateGeo, ringMat), false)
  // Between the cover and the pages
  plate.position.set(ringX, 0, -0.1 - 0.11)
  root.add(plate)

  // The highlight's glow; BinderAnimator parents it to the highlighted pocket
  const highlight = new Mesh(
    geo(
      new PlaneGeometry(
        cardW * (1 + (2 * GLOW.pad) / GLOW.w),
        cardH * (1 + (2 * GLOW.pad) / GLOW.h),
      ),
    ),
    new MeshBasicMaterial({
      map: glowMap(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  )
  materials.push(highlight.material)
  highlight.position.z = -0.02
  highlight.visible = false

  scene.add(root)
  const parts: BinderParts = {
    root,
    layout,
    pages,
    leaf,
    pageRotations,
    highlight,
    cards,
    cover: coverMat,
    rings: ringMat,
    look,
    shiny,
    materials,
    geometries,
    textures,
  }
  scene.userData.binder = parts
  return parts
}

/** Cards sit a little unevenly in their pockets, each pocket the same way on every page. */
const SETTLE = (() => {
  const rand = mulberry32(151)
  return Array.from({ length: POCKETS_PER_PAGE }, () => ({
    rot: (rand() - 0.5) * 0.014,
    dx: (rand() - 0.5) * 0.3,
    dy: -rand() * 0.3,
  }))
})()

/**
 * Put cards in a page's pockets: `ids` in reading order (null or missing =
 * empty pocket). `mirrored` lays them out for the back of the turning leaf,
 * columns reversed and each card flipped, so after the leaf's half turn they
 * read like the page it lands on (settled the same way in their pockets too).
 */
export function fillPage(
  page: BinderPage,
  ids: readonly (string | null | undefined)[],
  thumb: (id: string) => Texture | null,
  mirrored = false,
): void {
  page.inner.scale.z = mirrored ? -1 : 1
  for (const pocket of page.pockets) {
    const i = pocket.userData.pocketIndex as number
    const col = i % 3
    const shown = mirrored ? i - col + (2 - col) : i
    const id = ids[shown] ?? null
    pocket.scale.x = mirrored ? -1 : 1
    const home = pocket.userData.home as { x: number; y: number; gap: number } | undefined
    if (home) {
      const { rot, dx, dy } = SETTLE[shown]!
      const flip = mirrored ? -1 : 1
      pocket.position.x = home.x + dx * home.gap * flip
      pocket.position.y = pocket.userData.restY = home.y + dy * home.gap
      pocket.rotation.z = rot * flip
    }
    pocket.userData.cardId = id
    pocket.visible = id !== null
    showThumb(pocket, thumb)
  }
}

/**
 * Give each pocket of `page` its card's thumbnail as it is now, keeping its
 * card and place: for thumbnails that arrive while a page is turning.
 */
export function retexturePage(page: BinderPage, thumb: (id: string) => Texture | null): void {
  for (const pocket of page.pockets) showThumb(pocket, thumb)
}

function showThumb(pocket: BinderPage['pockets'][number], thumb: (id: string) => Texture | null): void {
  const id = pocket.userData.cardId as string | null
  const map = id ? thumb(id) : null
  const m = pocket.material
  if (m.map === map) return
  m.map = m.emissiveMap = map
  m.color.copy(paint(map ? 0xffffff : BINDER_STYLE.colors.emptyPocket)).multiplyScalar(BINDER_STYLE.cardAlbedo)
  m.needsUpdate = true
}

/** Remove the binder and free its geometry and materials (the thumbnails belong to the loader). */
export function disposeBinder(scene: Scene, parts: BinderParts): void {
  scene.remove(parts.root)
  parts.highlight.removeFromParent()
  const glows = scene.userData.glowMaterials as [MeshStandardMaterial, number][] | undefined
  if (glows) {
    scene.userData.glowMaterials = glows.filter(([m]) => !parts.materials.includes(m))
  }
  for (const m of parts.materials) m.dispose()
  for (const g of parts.geometries) g.dispose()
  for (const t of parts.textures) t.dispose()
  if (scene.userData.binder === parts) scene.userData.binder = undefined
}

/** Every pocket mesh showing a card, for raycasting. */
export function pocketMeshes(parts: BinderParts): Mesh[] {
  return parts.pages.flatMap((p) => p.pockets.filter((m) => m.visible))
}
