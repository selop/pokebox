import {
  BoxGeometry,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  TextureLoader,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { MeshStandardMaterialParameters, Scene, Texture } from 'three'
import type { DerivedDimensions } from '@/types'
import { CARD_ASPECT } from '@/three/buildCard'
import { paint } from '@/three/buildBox'
import { PACK_IMAGES } from '@/data/packImages'

/**
 * Things standing in the box at different depths, so moving your head has
 * something to slide past: the set's booster pack leaning in the back corner,
 * a face-down deck half-way in, two dice near the front. The cards only use
 * the front third of the box; these fill the rest.
 */

/** Like the walls, props are outside the light rig's aim and carry part of their own colour (see GLOW in buildBox). */
const PROP_GLOW = 0.35

/** Width over height of the pack artwork. */
const PACK_ASPECT = 472 / 862

const DECK_TOP_BLANK = 0x2a66c8 // until the card back has loaded

/** The materials dressProps re-textures, kept on `scene.userData.props` by buildProps. */
export interface PropParts {
  pack: Mesh<PlaneGeometry, MeshStandardMaterial>
  deckTop: MeshStandardMaterial
  /** The deck and the dice, hidden behind the set picker with the pack. */
  others: Mesh[]
}

const packTextures = new Map<string, Texture>()

/** The set's pack art as a texture (it fills in once loaded), or null for a set without one. */
export function packTexture(setId: string): Texture | null {
  const url = PACK_IMAGES[setId]
  if (!url) return null
  if (!packTextures.has(setId)) packTextures.set(setId, new TextureLoader().load(url))
  return packTextures.get(setId)!
}

// Which cells of a 3×3 grid carry a pip, for the face values 1 to 6
const PIPS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
let dieFaces: (CanvasTexture | null)[] | undefined

/** Navy pips on white, one texture per face value; the die's colour tints them. */
function dieFaceTextures() {
  dieFaces ??= PIPS.map((cells) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 64, 64)
    ctx.fillStyle = '#1b2a5c'
    for (const cell of cells) {
      ctx.beginPath()
      ctx.arc(16 + (cell % 3) * 16, 16 + Math.floor(cell / 3) * 16, 6, 0, Math.PI * 2)
      ctx.fill()
    }
    return new CanvasTexture(canvas)
  })
  return dieFaces
}

function setMap(material: MeshStandardMaterial, map: Texture | null) {
  material.map = material.emissiveMap = map
  material.needsUpdate = true
}

/** Give the pack and the deck their textures, in place (the pack changes with the set, the card back loads late). */
export function dressProps(scene: Scene, pack: Texture | null, cardBack: Texture | null): void {
  const parts = scene.userData.props as PropParts | undefined
  if (!parts) return

  parts.pack.visible = pack !== null
  setMap(parts.pack.material, pack)

  const tint = paint(cardBack ? 0xffffff : DECK_TOP_BLANK)
  parts.deckTop.color.copy(tint)
  parts.deckTop.emissive.copy(tint)
  setMap(parts.deckTop, cardBack)
}

export function buildProps(
  scene: Scene,
  dims: DerivedDimensions,
  pack: Texture | null,
  cardBack: Texture | null,
): void {
  const { screenW, screenH, boxD } = dims
  const hw = screenW / 2
  const floorY = -screenH / 2 + 0.02 // on the mat
  // Props are sized from the box's smallest side, so they fit a phone and a shallow box too
  const unit = Math.min(screenH, screenW * 0.7, boxD * 1.6)

  const glows = (scene.userData.glowMaterials ??= []) as [MeshStandardMaterial, number][]
  const material = (hex: number, params: MeshStandardMaterialParameters = {}) => {
    const made = new MeshStandardMaterial({
      color: paint(hex),
      emissive: paint(hex),
      emissiveIntensity: PROP_GLOW,
      roughness: 0.6,
      ...params,
    })
    made.emissiveMap = made.map
    glows.push([made, PROP_GLOW]) // "Dim lights" fades these with the walls'
    return made
  }
  const others: Mesh[] = []
  const place = (mesh: Mesh) => {
    others.push(mesh)
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }

  // ── Far: the pack, its foot on the floor and its top against the back wall, turned to the room ──
  const packH = unit * 0.4
  const packW = packH * PACK_ASPECT
  const lean = 0.14
  const turn = 0.3
  const packMesh = place(
    new Mesh(
      new PlaneGeometry(packW, packH),
      // alphaTest cuts the crimped silhouette out of the artwork, for the shadow too
      material(0xffffff, { alphaTest: 0.5, side: DoubleSide, roughness: 0.4 }),
    ),
  ) as PropParts['pack']
  packMesh.rotation.order = 'YXZ'
  packMesh.rotation.set(-lean, turn, 0)
  packMesh.position.set(
    -hw + packW * 0.62,
    floorY + (packH / 2) * Math.cos(lean),
    -boxD + (packH / 2) * Math.sin(lean) + (packW / 2) * Math.sin(turn) + 0.1,
  )

  // ── Middle: a face-down deck with its top card askew ──
  const cardH = unit * 0.3
  const cardW = cardH * CARD_ASPECT
  const deckH = unit * 0.05
  const paper = material(0xf4f1ea)
  const deckTop = material(DECK_TOP_BLANK)
  const deck = place(
    new Mesh(new BoxGeometry(cardW, deckH, cardH), [paper, paper, deckTop, paper, paper, paper]),
  )
  deck.position.set(hw * 0.7, floorY + deckH / 2, -boxD * 0.62)
  deck.rotation.y = -0.25
  const topCard = place(new Mesh(new PlaneGeometry(cardW, cardH), deckTop))
  topCard.rotation.order = 'YXZ'
  topCard.rotation.set(-Math.PI / 2, deck.rotation.y + 0.3, 0)
  topCard.position.set(deck.position.x, floorY + deckH + 0.03, deck.position.z)

  // ── Near: two dice ──
  const faces = dieFaceTextures()
  const size = unit * 0.05
  const dice = [
    { hex: 0xffffff, x: -hw * 0.74, z: -boxD * 0.24, spin: 0.5 },
    { hex: 0xffcb05, x: -hw * 0.62, z: -boxD * 0.3, spin: -0.3 },
  ]
  for (const { hex, x, z, spin } of dice) {
    // Box faces come in the order +x −x +y −y +z −z; opposite faces add up to seven
    const die = place(
      new Mesh(
        new RoundedBoxGeometry(size, size, size, 3, size * 0.15),
        [1, 6, 2, 5, 3, 4].map((value) =>
          material(hex, { map: faces[value - 1] ?? null, roughness: 0.35 }),
        ),
      ),
    )
    die.position.set(x, floorY + size / 2, z)
    die.rotation.y = spin
  }

  others.splice(others.indexOf(packMesh), 1)
  scene.userData.props = { pack: packMesh, deckTop, others } satisfies PropParts
  dressProps(scene, pack, cardBack)
}
