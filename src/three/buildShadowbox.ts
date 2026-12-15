import {
  CanvasTexture,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  RGBADepthPacking,
  Shape,
} from 'three'
import type { BufferGeometry, Material, Scene, Texture } from 'three'
import type { ShadowboxLayer } from '@/data/shadowbox'
import { CARD_ASPECT } from '@/three/buildCard'
import { paint } from '@/three/buildBox'

/**
 * The look of a shadowbox card: the art cut into layers standing one behind
 * the other in a deep frame of stacked card edges, like the paper-cut
 * shadowboxes collectors build from real cards. Restyle it here.
 */
export const SHADOWBOX_STYLE = {
  /** How deep the stack is, as a share of the card's height (a real one is about 1.5 cm on 8.8). */
  depth: 0.16,
  /** Keep this much (cm) between the back plate and the box's back wall. */
  backClearance: 1,
  /** The printed frame stands this far (cm) in front of the stacked edges. */
  frameLift: 0.04,
  /** Card corner radius, as a share of the card's width. */
  corner: 0.05,
  /** The stacked edges: one card's thickness (cm at this scale) and their colours. */
  edge: { sheet: 0.09, colors: [0xc9c6bd, 0xb4b1a8, 0xd6d3ca], roughness: 0.8, glow: 0.35 },
  /**
   * Lit layers (the back plate and the cut scenery): their own colour as a
   * glow keeps them as bright as the printed card; the lamps add shading and
   * the layers in front lay soft shadows on them.
   */
  art: { albedo: 0.45, glow: 0.8, roughness: 0.85 },
  /** Below this alpha a layer casts no shadow. */
  shadowAlpha: 0.5,
  /** Opening and closing: the stack grows back from the printed frame (s). */
  openSeconds: 0.6,
} as const

/**
 * How far the shadowbox is open, 0 (flat: every layer pressed against the
 * printed frame) to 1 (full depth). Scaling the root's depth moves the layers
 * and stretches the stacked edges together; the layers are flat, so nothing
 * distorts. Kept a hair above 0 so the matrices stay invertible.
 */
export function setShadowboxOpen(root: Mesh, t: number): void {
  root.scale.z = Math.max(0.001, t)
  root.userData.open = t
}

/** The subject (the Pokémon) layer, which depth of field focuses on. */
export function shadowboxSubject(root: Mesh): Mesh | undefined {
  return root.children.find((c) => c.userData.shadowboxLayer === 'subject') as Mesh | undefined
}

export interface ShadowboxTextures {
  /** One per layer, back to front, straight alpha. */
  layers: Texture[]
  frame: Texture
}

/**
 * Builds a layer with the card's own holo shader and its whole-card mask and
 * etch foil, so each pixel shines as it does on the card: the frame's print
 * with the holo, an SIR's subject (black in the mask) with its etch.
 */
export type HoloLayerFactory = (texture: Texture) => Mesh

/**
 * The shadowbox as one rigid object: the stacked-edge block is the root (it
 * is what the scene tilts and floats), the layers are its children. Its front,
 * the printed frame, lies at z = 0 in the root's space; the back plate `depth`
 * behind it.
 */
export function buildShadowbox(
  cardH: number,
  depth: number,
  window: [number, number, number, number],
  layers: ShadowboxLayer[],
  textures: ShadowboxTextures,
  frame: ShadowboxLayer,
  holoLayer: HoloLayerFactory,
): Mesh {
  const s = SHADOWBOX_STYLE
  const cardW = cardH * CARD_ASPECT
  const materials: Material[] = []
  const geometries: BufferGeometry[] = []
  // The lit layers' glow fades with the lamps ("Dim lights"), like the walls'
  const glows: [MeshStandardMaterial, number][] = []

  const edgeMap = stackedEdges()
  edgeMap.repeat.set(1, 1 / (s.edge.sheet * s.edge.colors.length))
  const edgeMat = new MeshStandardMaterial({
    color: paint(0xffffff),
    map: edgeMap,
    emissiveMap: edgeMap,
    emissive: paint(0xffffff),
    emissiveIntensity: s.edge.glow,
    roughness: s.edge.roughness,
    // Fades with the layers when the card changes
    transparent: true,
  })
  const edgeGeo = frameBlock(cardW, cardH, window, depth)
  materials.push(edgeMat)
  glows.push([edgeMat, s.edge.glow])
  geometries.push(edgeGeo)
  const root = new Mesh(edgeGeo, edgeMat)
  root.castShadow = root.receiveShadow = true

  const plane = new PlaneGeometry(cardW, cardH)
  geometries.push(plane)
  const place = (mesh: Mesh, layer: ShadowboxLayer, texture: Texture) => {
    // The cut-outs throw their own shapes, not rectangles
    mesh.customDepthMaterial = new MeshDepthMaterial({
      depthPacking: RGBADepthPacking,
      map: texture,
      alphaTest: s.shadowAlpha,
    })
    materials.push(mesh.customDepthMaterial)
    mesh.position.z = layer === frame ? s.frameLift : -depth * (1 - layer.z)
    mesh.castShadow = true
    mesh.userData.shadowboxLayer = layer.name
    root.add(mesh)
  }

  layers.forEach((layer, i) => {
    const texture = textures.layers[i]!
    if (layer.foil !== 'none') {
      const mesh = holoLayer(texture)
      mesh.geometry.dispose()
      mesh.geometry = plane
      materials.push(mesh.material as Material)
      place(mesh, layer, texture)
      return
    }
    const art = new MeshStandardMaterial({
      map: texture,
      emissiveMap: texture,
      color: paint(0xffffff).multiplyScalar(s.art.albedo),
      emissive: paint(0xffffff),
      emissiveIntensity: s.art.glow,
      roughness: s.art.roughness,
      transparent: true,
      alphaTest: 0.02,
      side: DoubleSide,
    })
    materials.push(art)
    glows.push([art, s.art.glow])
    const mesh = new Mesh(plane, art)
    mesh.receiveShadow = true
    place(mesh, layer, texture)
  })

  // The window's inner walls are lined with the art's own edge, stretched
  // back to the plate, so a layer's cut edge meets a wall of the same colour
  // from the side, not the white stack
  const liner = new MeshStandardMaterial({
    map: textures.layers[0],
    emissiveMap: textures.layers[0],
    color: paint(0xffffff).multiplyScalar(s.art.albedo),
    emissive: paint(0xffffff),
    emissiveIntensity: s.art.glow,
    roughness: s.art.roughness,
    transparent: true,
  })
  materials.push(liner)
  glows.push([liner, s.art.glow])
  for (const wall of windowLiners(cardW, cardH, window, depth)) {
    geometries.push(wall.geometry)
    wall.material = liner
    wall.receiveShadow = true
    wall.userData.shadowboxLiner = true
    root.add(wall)
  }

  const front = holoLayer(textures.frame)
  front.geometry.dispose()
  front.geometry = plane
  materials.push(front.material as Material)
  place(front, frame, textures.frame)

  root.userData.shadowbox = true
  root.userData.open = 1
  root.userData.glowMaterials = glows
  root.userData.dispose = (scene?: Scene) => {
    const all = scene?.userData.glowMaterials as [MeshStandardMaterial, number][] | undefined
    if (scene && all) scene.userData.glowMaterials = all.filter(([m]) => !glows.some(([g]) => g === m))
    for (const m of materials) m.dispose()
    for (const g of geometries) g.dispose()
    edgeMap.dispose()
  }
  return root
}

/**
 * Four planes lining the art window's inner walls, from the printed frame back
 * to the plate. Each samples a sliver of the back plate along the window's
 * edge, so the wall carries the art's edge colours at every height.
 */
function windowLiners(
  cardW: number,
  cardH: number,
  [l, t, r, b]: [number, number, number, number],
  depth: number,
): Mesh[] {
  const sliver = 0.006
  // A hair inside the stack's own walls, so the two don't fight
  const inset = 0.01
  const x0 = -cardW / 2 + l * cardW + inset
  const x1 = -cardW / 2 + r * cardW - inset
  const y0 = cardH / 2 - t * cardH - inset
  const y1 = cardH / 2 - b * cardH + inset
  const v0 = 1 - t
  const v1 = 1 - b
  // PlaneGeometry's vertices: top-left, top-right, bottom-left, bottom-right
  const wall = (w: number, h: number, uv: number[]) => {
    const g = new PlaneGeometry(w, h)
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    return new Mesh(g)
  }
  // Side walls: local x runs along the depth (rotated about y), local y up
  const left = wall(depth, y0 - y1, [l + sliver, v0, l, v0, l + sliver, v1, l, v1])
  left.rotation.y = Math.PI / 2
  left.position.set(x0, (y0 + y1) / 2, -depth / 2)
  const right = wall(depth, y0 - y1, [r, v0, r - sliver, v0, r, v1, r - sliver, v1])
  right.rotation.y = -Math.PI / 2
  right.position.set(x1, (y0 + y1) / 2, -depth / 2)
  // Top and bottom: local x across, local y along the depth (rotated about x)
  const top = wall(x1 - x0, depth, [l, v0, r, v0, l, v0 - sliver, r, v0 - sliver])
  top.rotation.x = Math.PI / 2
  top.position.set((x0 + x1) / 2, y0, -depth / 2)
  const bottom = wall(x1 - x0, depth, [l, v1 + sliver, r, v1 + sliver, l, v1, r, v1])
  bottom.rotation.x = -Math.PI / 2
  bottom.position.set((x0 + x1) / 2, y1, -depth / 2)
  return [left, right, top, bottom]
}

/**
 * How deep a shadowbox can be with its front at `frontZ` (cm, negative into
 * the box): the style's share of the card, less where the box is shallow.
 */
export function shadowboxDepth(cardH: number, frontZ: number, boxD: number): number {
  const room = boxD + frontZ - SHADOWBOX_STYLE.backClearance
  return Math.max(0, Math.min(cardH * SHADOWBOX_STYLE.depth, room))
}

/**
 * The block of stacked card edges: the card's rounded outline with the art
 * window cut out, `depth` deep, its front face at z = 0. The outside is the
 * stack's side, the window's inside the cut edges of every layer.
 */
function frameBlock(
  cardW: number,
  cardH: number,
  [l, t, r, b]: [number, number, number, number],
  depth: number,
): ExtrudeGeometry {
  const outline = roundedRect(-cardW / 2, -cardH / 2, cardW, cardH, cardW * SHADOWBOX_STYLE.corner)
  const hole = roundedRect(
    -cardW / 2 + l * cardW,
    cardH / 2 - b * cardH,
    (r - l) * cardW,
    (b - t) * cardH,
    cardW * 0.012,
  )
  outline.holes.push(hole)
  const geo = new ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 6 })
  // Extruded towards +z: move it behind the front
  geo.translate(0, 0, -depth)
  // Side walls get (along the wall, z) as UVs in cm: the stripes run round the stack
  return geo
}

function roundedRect(x: number, y: number, w: number, h: number, r: number): Shape {
  const s = new Shape()
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

/** Card after card seen edge-on: bands of slightly different greys with a dark seam between. */
function stackedEdges(): CanvasTexture {
  const colors = SHADOWBOX_STYLE.edge.colors
  const band = 16
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = band * colors.length
  const ctx = canvas.getContext('2d')
  colors.forEach((c, i) => {
    if (!ctx) return
    ctx.fillStyle = `#${c.toString(16).padStart(6, '0')}`
    ctx.fillRect(0, i * band, 4, band)
    ctx.fillStyle = 'rgba(40,36,30,0.45)'
    ctx.fillRect(0, i * band, 4, 2)
  })
  const tex = new CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = RepeatWrapping
  return tex
}
