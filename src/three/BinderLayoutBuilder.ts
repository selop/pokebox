import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  TorusGeometry,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { BufferGeometry, Material, Scene, Texture } from 'three'
import type { DerivedDimensions } from '@/types'
import { CARD_ASPECT } from '@/three/buildCard'
import { paint } from '@/three/buildBox'
import { POCKETS_PER_PAGE } from '@/data/binderPages'

/**
 * The binder view: an open card binder standing in the middle of the box,
 * a little behind the screen plane and tilted back, its two pages in a
 * shallow V (one page on a phone). Back to front each page has a dark cover
 * board, a page backing board, the cards in 3×3 pockets and a clear sleeve;
 * rings sit along the spine.
 *
 * Everything about the look lives in BINDER_STYLE and buildBinder(), so the
 * binder can be restyled here without touching the paging or the animation.
 * Sizes are fractions of a pocket card's width, so the binder scales with
 * the box. A turning page is drawn by a separate "leaf" (see BinderAnimator).
 */

export const BINDER_STYLE = {
  /** Gap between pockets, and between pockets and the page edge. */
  pocketGap: 0.07,
  /** Cover board showing round the pages. */
  coverMargin: 0.12,
  /** Gap between the two pages, where the rings sit. */
  spineGap: 0.36,
  /** Room left of a phone's single page for its rings. */
  phoneRingMargin: 0.3,
  /** Share of the box's width and height the binder may fill. */
  fitWidth: 0.86,
  fitHeight: 0.76,
  /** Lift above centre, so the dock along the bottom covers less of it. */
  liftY: 0.03,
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
  coverThickness: 0.35,
  boardThickness: 0.08,
  colors: {
    cover: 0x1b2a5c,
    board: 0x2b2f3a,
    emptyPocket: 0xd9dce4,
    ring: 0xc9ccd4,
  },
  /** Each surface's own glow, faded by "Dim lights" (see GLOW in buildBox). */
  glow: { cover: 0.25, board: 0.25, card: 0.55 },
  sleeve: { opacity: 0.16, roughness: 0.12 },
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
  /** Centre of the binder (the spine on desktop). */
  center: { x: number; y: number; z: number }
  tilt: number
  pageAngle: number
}

/** Size and place the binder so it fits the box with margin, on a laptop or a phone. */
export function binderLayout(dims: DerivedDimensions, isMobile: boolean): BinderLayout {
  const s = BINDER_STYLE
  const pages = isMobile ? 1 : 2
  // Widths and heights per unit of pocket-card width
  const pagePerCw = 3 + 4 * s.pocketGap
  const widthPerCw =
    pages === 2
      ? 2 * pagePerCw + s.spineGap + 2 * s.coverMargin
      : pagePerCw + s.phoneRingMargin + 2 * s.coverMargin
  const heightPerCw = 3 / CARD_ASPECT + 4 * s.pocketGap + 2 * s.coverMargin
  let cardW = Math.min(
    (dims.screenW * s.fitWidth) / widthPerCw,
    (dims.screenH * s.fitHeight) / heightPerCw,
  )
  // Depth either side of the centre: the rings in front and the cover behind
  // stay put; the tilt and the V add depth with the binder's size
  const ringsPerCw = (pages === 2 ? s.spineGap : s.phoneRingMargin) * 0.45 * 1.12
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
    center: { x: 0, y: dims.screenH * s.liftY, z },
    tilt: s.tilt * flatten,
    pageAngle: pages === 2 ? s.pageAngle * flatten : 0,
  }
}

/** One page: a group turning about the spine, its 3×3 pocket cards in reading order. */
export interface BinderPage {
  group: Group
  /** Holds the layers; the leaf flips its z to show its back (see BinderAnimator). */
  inner: Group
  pockets: Mesh<PlaneGeometry, MeshStandardMaterial>[]
}

export interface BinderParts {
  root: Group
  layout: BinderLayout
  /** [left, right] on desktop, [page] on a phone. */
  pages: BinderPage[]
  /** The page that turns; hidden unless a turn is running. */
  leaf: BinderPage
  /** Rest rotation (about Y) of each page, matching `pages`. */
  pageRotations: number[]
  materials: Material[]
  geometries: BufferGeometry[]
}

let sleeveTexture: CanvasTexture | null = null

/** Faint pocket seams and a soft sheen on the clear sleeve. */
function sleeveMap(): CanvasTexture | null {
  if (sleeveTexture) return sleeveTexture
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const sheen = ctx.createLinearGradient(0, 0, 256, 256)
  sheen.addColorStop(0, 'rgba(255,255,255,0.55)')
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.15)')
  sheen.addColorStop(1, 'rgba(255,255,255,0.4)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 2
  for (let i = 1; i < 3; i++) {
    const p = (i * 256) / 3
    ctx.beginPath()
    ctx.moveTo(p, 0)
    ctx.lineTo(p, 256)
    ctx.moveTo(0, p)
    ctx.lineTo(256, p)
    ctx.stroke()
  }
  sleeveTexture = new CanvasTexture(canvas)
  return sleeveTexture
}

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
): BinderParts {
  const s = BINDER_STYLE
  const layout = binderLayout(dims, isMobile)
  const { cardW, cardH, pageW, pageH, coverMargin, spineGap } = layout
  const materials: Material[] = []
  const geometries: BufferGeometry[] = []
  const glows = (scene.userData.glowMaterials ??= []) as [MeshStandardMaterial, number][]

  const surface = (hex: number, glow: number, roughness = 0.7) => {
    const m = new MeshStandardMaterial({
      color: paint(hex),
      emissive: paint(hex),
      emissiveIntensity: glow,
      roughness,
    })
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

  const coverMat = surface(s.colors.cover, s.glow.cover, 0.55)
  const boardMat = surface(s.colors.board, s.glow.board, 0.85)
  const sleeveMat = new MeshStandardMaterial({
    color: 0xffffff,
    map: sleeveMap(),
    transparent: true,
    opacity: s.sleeve.opacity,
    roughness: s.sleeve.roughness,
    metalness: 0,
    depthWrite: false,
  })
  materials.push(sleeveMat)

  const cardGeo = geo(new PlaneGeometry(cardW, cardH))
  const boardGeo = geo(new BoxGeometry(pageW, pageH, s.boardThickness))
  const sleeveGeo = geo(new PlaneGeometry(pageW, pageH))
  const coverW = pageW + coverMargin + (layout.pages === 2 ? spineGap / 2 : layout.ringMargin)
  const coverGeo = geo(
    new RoundedBoxGeometry(coverW, pageH + 2 * coverMargin, s.coverThickness, 2, coverMargin * 0.4),
  )

  /**
   * A page group pivoting at x = 0 (the spine, or a phone page's ring edge),
   * its page spanning [x0, x0 + pageW]. The cover reaches to the pivot.
   */
  const makePage = (x0: number, withCover: boolean): BinderPage => {
    const group = new Group()
    const inner = new Group()
    group.add(inner)
    if (withCover) {
      const cover = shade(new Mesh(coverGeo, coverMat))
      const outward = x0 >= 0 ? 1 : -1
      cover.position.set((outward * coverW) / 2, 0, s.coverZ - s.coverThickness / 2)
      inner.add(cover)
    }
    const board = shade(new Mesh(boardGeo, boardMat))
    board.position.set(x0 + pageW / 2, 0, -s.boardThickness / 2)
    inner.add(board)
    const pockets: BinderPage['pockets'] = []
    for (let i = 0; i < POCKETS_PER_PAGE; i++) {
      const material = new MeshStandardMaterial({
        color: paint(s.colors.emptyPocket),
        emissive: paint(0xffffff),
        emissiveIntensity: s.glow.card,
        roughness: 0.6,
      })
      materials.push(material)
      glows.push([material, s.glow.card])
      const pocket = shade(new Mesh(cardGeo, material)) as BinderPage['pockets'][number]
      pocket.position.set(pocketX(layout, x0, i % 3), pocketY(layout, Math.floor(i / 3)), s.cardZ)
      pocket.userData.pocketIndex = i
      pocket.userData.cardId = null
      pocket.visible = false
      inner.add(pocket)
      pockets.push(pocket)
    }
    const sleeve = new Mesh(sleeveGeo, sleeveMat)
    sleeve.position.set(x0 + pageW / 2, 0, s.sleeveZ)
    sleeve.renderOrder = 10
    inner.add(sleeve)
    return { group, inner, pockets }
  }

  const root = new Group()
  root.name = 'binder'
  root.position.set(layout.center.x, layout.center.y, layout.center.z)
  root.rotation.x = -layout.tilt

  const pages: BinderPage[] = []
  const pageRotations: number[] = []
  let leaf: BinderPage
  if (layout.pages === 2) {
    const left = makePage(-(spineGap / 2 + pageW), true)
    const right = makePage(spineGap / 2, true)
    left.group.rotation.y = layout.pageAngle
    right.group.rotation.y = -layout.pageAngle
    pages.push(left, right)
    pageRotations.push(layout.pageAngle, -layout.pageAngle)
    leaf = makePage(spineGap / 2, false)
  } else {
    // A phone's page pivots at its ring edge, left of the page
    const pivotX = -(pageW + layout.ringMargin) / 2
    const page = makePage(layout.ringMargin, true)
    page.group.position.x = pivotX
    pages.push(page)
    pageRotations.push(0)
    leaf = makePage(layout.ringMargin, false)
    leaf.group.position.x = pivotX
  }
  for (const page of pages) root.add(page.group)
  // The leaf sits a hair in front of the page it copies, so they don't flicker
  leaf.group.position.z = 0.02
  leaf.group.visible = false
  root.add(leaf.group)

  // Rings along the spine (a phone's along its page's left edge), arching toward the viewer
  const ringMat = new MeshStandardMaterial({
    color: paint(s.colors.ring),
    metalness: 0.9,
    roughness: 0.3,
  })
  materials.push(ringMat)
  const ringR = Math.max(spineGap, layout.ringMargin) * 0.45
  const ringGeo = geo(new TorusGeometry(ringR, ringR * 0.12, 8, 24, Math.PI))
  const ringX = layout.pages === 2 ? 0 : -(pageW + layout.ringMargin) / 2 + layout.ringMargin / 2
  for (const f of [-0.32, 0, 0.32]) {
    const ring = shade(new Mesh(ringGeo, ringMat))
    // The half-torus lies in the XZ plane, its arch in front of the pages
    ring.rotation.x = Math.PI / 2
    ring.position.set(ringX, f * pageH, 0)
    root.add(ring)
  }

  scene.add(root)
  const parts: BinderParts = { root, layout, pages, leaf, pageRotations, materials, geometries }
  scene.userData.binder = parts
  return parts
}

/**
 * Put cards in a page's pockets: `ids` in reading order (null or missing =
 * empty pocket). `mirrored` lays them out for the back of the turning leaf,
 * columns reversed and each card flipped, so after the leaf's half turn they
 * read like the page it lands on.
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
    const id = ids[mirrored ? i - col + (2 - col) : i] ?? null
    pocket.scale.x = mirrored ? -1 : 1
    pocket.userData.cardId = id
    pocket.visible = id !== null
    const map = id ? thumb(id) : null
    const m = pocket.material
    if (m.map !== map) {
      m.map = m.emissiveMap = map
      m.color.copy(paint(map ? 0xffffff : BINDER_STYLE.colors.emptyPocket))
      m.needsUpdate = true
    }
  }
}

/** Remove the binder and free its geometry and materials (the thumbnails belong to the loader). */
export function disposeBinder(scene: Scene, parts: BinderParts): void {
  scene.remove(parts.root)
  const glows = scene.userData.glowMaterials as [MeshStandardMaterial, number][] | undefined
  if (glows) {
    scene.userData.glowMaterials = glows.filter(([m]) => !parts.materials.includes(m))
  }
  for (const m of parts.materials) m.dispose()
  for (const g of parts.geometries) g.dispose()
  if (scene.userData.binder === parts) scene.userData.binder = undefined
}

/** Every pocket mesh showing a card, for raycasting. */
export function pocketMeshes(parts: BinderParts): Mesh[] {
  return parts.pages.flatMap((p) => p.pockets.filter((m) => m.visible))
}
