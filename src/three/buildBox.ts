import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  MeshBasicMaterial,
  Line,
  LineDashedMaterial,
  LinearSRGBColorSpace,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  Scene,
  SpotLight,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { LightShadow, Texture } from 'three'
import type { DerivedDimensions, LightConfig, RenderMode } from '@/types'
import { DEFAULT_ROOM, type PrintShape, type RoomTheme } from '@/data/rooms'

/**
 * The scene outputs linear values without an sRGB conversion (see the colour
 * space note in useThreeScene), and the wall texture is untagged, so its pixel
 * values pass straight through. Paint colours must do the same to look like
 * their hex value on screen.
 */
export const paint = (hex: number) => new Color().setHex(hex, LinearSRGBColorSpace)

/**
 * Photographed materials for the lining (Poly Haven scans, CC0): an oak-veneer
 * box with a linen back wall and a felt mat. The fabrics are stored in neutral
 * grey so a tint gives them any colour. `tileCm` is how much of the real
 * surface one repeat shows (scene units are centimetres).
 */
const SCANS = {
  wood: { file: 'wood', tileCm: 60, relief: 1 },
  // The linen's slubs form a loose plaid; at full relief the spotlight turns it into a quilt
  linen: { file: 'linen', tileCm: 27, relief: 0.25 },
  felt: { file: 'felt', tileCm: 28, relief: 1 },
}

type Scan = { map: Texture; normalMap: Texture | null; tileCm: number; relief: number }
export type InteriorTextures = Record<keyof typeof SCANS, Scan | null>

/** Load the lining scans. One that fails to load comes back null and its surface falls back to plain paint. */
export async function loadInteriorTextures(): Promise<InteriorTextures> {
  const loader = new TextureLoader()
  const load = (url: string) => loader.loadAsync(url).catch(() => null)
  const entries = await Promise.all(
    Object.entries(SCANS).map(async ([name, { file, tileCm, relief }]) => {
      const [map, normalMap] = await Promise.all([
        load(`img/box/${file}.webp`),
        load(`img/box/${file}-normal.webp`),
      ])
      return [name, map && { map, normalMap, tileCm, relief }] as const
    }),
  )
  return Object.fromEntries(entries) as InteriorTextures
}

/** Material maps for a surface of the given size, tiled at the scan's real scale. */
function lining(scan: Scan | null | undefined, widthCm: number, heightCm: number) {
  if (!scan) return {}
  const fit = (texture: Texture) => {
    const tiled = texture.clone()
    tiled.wrapS = tiled.wrapT = RepeatWrapping
    tiled.repeat.set(widthCm / scan.tileCm, heightCm / scan.tileCm)
    tiled.needsUpdate = true
    return tiled
  }
  const map = fit(scan.map)
  // The glow uses the same map, so it lifts the material without washing out its grain
  return {
    map,
    emissiveMap: map,
    ...(scan.normalMap
      ? { normalMap: fit(scan.normalMap), normalScale: new Vector2(scan.relief, scan.relief) }
      : {}),
  }
}

/** The materials a room theme recolours, kept on `scene.userData.room` by buildBoxShell. */
interface RoomParts {
  back: MeshStandardMaterial
  mat: MeshStandardMaterial
  wood: MeshStandardMaterial[]
  print: Mesh<PlaneGeometry, MeshStandardMaterial>
}

const PRINT_W = 1024
const PRINT_H = 640
const printCache = new Map<RoomTheme, CanvasTexture | null>()

/** One print shape, centred on the origin and about `r` in radius, filled in the current fill style. */
export function drawShape(ctx: CanvasRenderingContext2D, shape: PrintShape, r: number) {
  ctx.beginPath()
  switch (shape) {
    case 'sparkle': // four-pointed star with pinched sides
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2
        const b = a + Math.PI / 2
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
        ctx.quadraticCurveTo(0, 0, Math.cos(b) * r, Math.sin(b) * r)
      }
      break
    case 'gem':
      ctx.moveTo(0, -r)
      ctx.lineTo(r * 0.7, -r * 0.2)
      ctx.lineTo(0, r)
      ctx.lineTo(-r * 0.7, -r * 0.2)
      break
    case 'bolt':
      ctx.moveTo(r * 0.25, -r)
      ctx.lineTo(-r * 0.55, r * 0.15)
      ctx.lineTo(-r * 0.05, r * 0.15)
      ctx.lineTo(-r * 0.25, r)
      ctx.lineTo(r * 0.55, -r * 0.2)
      ctx.lineTo(r * 0.05, -r * 0.2)
      break
    case 'chevron':
      ctx.moveTo(-r, r * 0.45)
      ctx.lineTo(0, -r * 0.55)
      ctx.lineTo(r, r * 0.45)
      ctx.lineTo(r * 0.6, r * 0.75)
      ctx.lineTo(0, r * 0.05)
      ctx.lineTo(-r * 0.6, r * 0.75)
      break
    case 'flame': // a teardrop with a licking tip bent to one side
      ctx.moveTo(r * 0.15, -r)
      ctx.bezierCurveTo(r * 0.3, -r * 0.45, r * 0.75, -r * 0.2, r * 0.6, r * 0.4)
      ctx.bezierCurveTo(r * 0.5, r * 0.85, -r * 0.5, r * 0.85, -r * 0.6, r * 0.4)
      ctx.bezierCurveTo(-r * 0.7, -r * 0.05, -r * 0.25, -r * 0.3, -r * 0.2, -r * 0.6)
      ctx.bezierCurveTo(-r * 0.05, -r * 0.35, r * 0.1, -r * 0.55, r * 0.15, -r)
      break
    case 'slash':
      ctx.rotate(Math.PI / 4)
      ctx.roundRect(-r * 0.22, -r, r * 0.44, r * 2, r * 0.22)
      break
  }
  ctx.closePath()
  ctx.fill()
}

/** The back-wall print of a room that draws its own: its shape on a staggered grid, cycling through its colours. */
function printTexture(room: RoomTheme): CanvasTexture | null {
  if (room.print === 'silhouettes') return null
  if (printCache.has(room)) return printCache.get(room)!

  const canvas = document.createElement('canvas')
  canvas.width = PRINT_W
  canvas.height = PRINT_H
  const ctx = canvas.getContext('2d')
  let texture: CanvasTexture | null = null
  if (ctx) {
    const colors = room.printColors ?? [0xffffff]
    const cell = 64
    let n = 0
    // Centres start half a cell in, so no shape is cut off at the wall's edge
    for (let row = 0; (row + 0.5) * cell < PRINT_H; row++) {
      for (let col = 0; (col + 1) * cell < PRINT_W; col++) {
        ctx.save()
        // Every other row is shifted by half a cell
        ctx.translate((col + (row % 2 ? 1 : 0.5)) * cell, (row + 0.5) * cell)
        ctx.fillStyle = `#${colors[n++ % colors.length]!.toString(16).padStart(6, '0')}`
        drawShape(ctx, room.print, n % 3 === 0 ? 17 : 13)
        ctx.restore()
      }
    }
    texture = new CanvasTexture(canvas)
  }
  printCache.set(room, texture)
  return texture
}

/**
 * Dress the box for a set: tint the linen back wall, the felt mat and the wood,
 * and swap the back-wall print. Works in place, so the room can change without
 * a rebuild (it does so behind the pack-opening animation).
 */
export function applyRoom(scene: Scene, room: RoomTheme, silhouettes?: Texture | null): void {
  const parts = scene.userData.room as RoomParts | undefined
  if (!parts) return // x-ray mode has no dressed room

  parts.back.color.copy(paint(room.back))
  for (const material of [parts.mat, ...parts.wood]) {
    const tint = paint(material === parts.mat ? room.mat : (room.wood ?? 0xffffff))
    material.color.copy(tint)
    material.emissive.copy(tint)
  }

  const map = room.print === 'silhouettes' ? (silhouettes ?? null) : printTexture(room)
  const print = parts.print
  print.visible = map !== null
  print.material.map = map
  print.material.opacity = room.printOpacity
  print.material.needsUpdate = true
}

/**
 * The light rig is aimed at the cards and the back wall; side walls, floor and
 * ceiling catch little of it. Painted flat, they would look like slate, so
 * each carries part of its own colour as glow.
 */
const GLOW = { side: 0.45, floor: 0.35, ceiling: 0.55 }

/**
 * Soft shadows (the renderer blurs its shadow maps, see useThreeScene). A small
 * map blurred a few texels wide is both what makes them soft and what keeps
 * them cheap: at this size five texels are over half a centimetre on the wall,
 * and the blur's cost grows with the map's area times its samples.
 */
function soften(shadow: LightShadow) {
  shadow.mapSize.set(512, 512)
  shadow.radius = 5
  shadow.blurSamples = 8
  shadow.bias = -0.001
}

/** Sealed veneer: a little sheen under the spotlight. */
const WOOD_ROUGHNESS = 0.6

export function buildBoxShell(
  scene: Scene,
  dims: DerivedDimensions,
  renderMode: RenderMode,
  wallTexture?: Texture | null,
  lights?: LightConfig,
  scans?: InteriorTextures | null,
  room: RoomTheme = DEFAULT_ROOM,
): void {
  // Set again below in solid mode; x-ray mode has neither
  scene.userData.room = undefined
  scene.userData.glowMaterials = undefined

  const { screenW, screenH, boxD } = dims
  const hw = screenW / 2
  const hh = screenH / 2

  const isSolid = renderMode === 'solid'

  if (isSolid) {
    // ── Dashed edge lines for solid/museum mode ──
    const edgeMat = new LineDashedMaterial({
      color: 0x2a3a5a,
      dashSize: 0.015,
      gapSize: 0.01,
      transparent: false,
      opacity: 1.0,
    })

    const c = {
      fbl: new Vector3(-hw, -hh, 0),
      fbr: new Vector3(hw, -hh, 0),
      ftr: new Vector3(hw, hh, 0),
      ftl: new Vector3(-hw, hh, 0),
      bbl: new Vector3(-hw, -hh, -boxD),
      bbr: new Vector3(hw, -hh, -boxD),
      btr: new Vector3(hw, hh, -boxD),
      btl: new Vector3(-hw, hh, -boxD),
    }

    const edges: [Vector3, Vector3][] = [
      [c.bbl, c.bbr],
      [c.bbr, c.btr],
      [c.btr, c.btl],
      [c.btl, c.bbl],
      [c.fbl, c.bbl],
      [c.fbr, c.bbr],
      [c.ftr, c.btr],
      [c.ftl, c.btl],
      [c.fbl, c.fbr],
      [c.fbr, c.ftr],
      [c.ftr, c.ftl],
      [c.ftl, c.fbl],
    ]

    edges.forEach(([start, end]) => {
      const geo = new BufferGeometry().setFromPoints([start, end])
      const line = new Line(geo, edgeMat.clone())
      line.computeLineDistances()
      scene.add(line)
    })
  } else {
    // ── Orange grid with glow for xray mode ──
    const res = new Vector2(window.innerWidth, window.innerHeight)

    // Core line material (bright border)
    const borderMat = new LineMaterial({
      color: 0xee8855,
      linewidth: 2.5,
      resolution: res,
    })
    // Core line material (dimmer interior)
    const innerMat = new LineMaterial({
      color: 0xcc7744,
      linewidth: 1.5,
      resolution: res,
      transparent: true,
      opacity: 0.85,
    })
    // Glow layer (wider, soft, transparent)
    const glowBorderMat = new LineMaterial({
      color: 0xff9944,
      linewidth: 7,
      resolution: res,
      transparent: true,
      opacity: 0.15,
    })
    const glowInnerMat = new LineMaterial({
      color: 0xff8833,
      linewidth: 5,
      resolution: res,
      transparent: true,
      opacity: 0.08,
    })

    function addFatLine(start: Vector3, end: Vector3, isBorder: boolean) {
      const positions = [start.x, start.y, start.z, end.x, end.y, end.z]

      // Glow layer (rendered first, behind)
      const glowGeo = new LineGeometry()
      glowGeo.setPositions(positions)
      scene.add(new Line2(glowGeo, isBorder ? glowBorderMat : glowInnerMat))

      // Core line
      const coreGeo = new LineGeometry()
      coreGeo.setPositions(positions)
      scene.add(new Line2(coreGeo, isBorder ? borderMat : innerMat))
    }

    function drawGrid(
      origin: Vector3,
      uDir: Vector3,
      vDir: Vector3,
      uLen: number,
      vLen: number,
      uDivs: number,
      vDivs: number,
    ) {
      const u = uDir.clone().normalize()
      const v = vDir.clone().normalize()

      for (let i = 0; i <= vDivs; i++) {
        const f = i / vDivs
        const isBorder = i === 0 || i === vDivs
        const start = origin.clone().add(v.clone().multiplyScalar(f * vLen))
        const end = start.clone().add(u.clone().multiplyScalar(uLen))
        addFatLine(start, end, isBorder)
      }

      for (let j = 0; j <= uDivs; j++) {
        const f = j / uDivs
        const isBorder = j === 0 || j === uDivs
        const start = origin.clone().add(u.clone().multiplyScalar(f * uLen))
        const end = start.clone().add(v.clone().multiplyScalar(vLen))
        addFatLine(start, end, isBorder)
      }
    }

    const gridDensity = 10
    // Small inward offset to prevent z-fighting with wall meshes
    const e = 0.001
    const gridSurfaces = [
      {
        origin: [-hw, -hh, -boxD + e],
        uDir: [1, 0, 0],
        vDir: [0, 1, 0],
        uLen: screenW,
        vLen: screenH,
      }, // back wall
      { origin: [-hw, -hh + e, 0], uDir: [1, 0, 0], vDir: [0, 0, -1], uLen: screenW, vLen: boxD }, // floor
      { origin: [-hw, hh - e, 0], uDir: [1, 0, 0], vDir: [0, 0, -1], uLen: screenW, vLen: boxD }, // ceiling
      { origin: [-hw + e, -hh, 0], uDir: [0, 0, -1], vDir: [0, 1, 0], uLen: boxD, vLen: screenH }, // left wall
      { origin: [hw - e, -hh, -boxD], uDir: [0, 0, 1], vDir: [0, 1, 0], uLen: boxD, vLen: screenH }, // right wall
    ]

    gridSurfaces.forEach(({ origin, uDir, vDir, uLen, vLen }) => {
      drawGrid(
        new Vector3(...origin),
        new Vector3(...uDir),
        new Vector3(...vDir),
        uLen,
        vLen,
        gridDensity,
        gridDensity,
      )
    })

    // Orange front frame (with glow)
    const framePts = [
      new Vector3(-hw, -hh, 0),
      new Vector3(hw, -hh, 0),
      new Vector3(hw, hh, 0),
      new Vector3(-hw, hh, 0),
    ]
    for (let i = 0; i < framePts.length; i++) {
      addFatLine(framePts[i]!, framePts[(i + 1) % framePts.length]!, true)
    }
  }

  // ── Wall surfaces ──
  // In xray mode, push wall surfaces back in the depth buffer so grid lines
  // always win — prevents z-fighting flicker with off-axis camera updates
  const polyOffset = !isSolid
  const backWallMat = new MeshStandardMaterial({
    ...(wallTexture && !isSolid ? { map: wallTexture } : {}),
    ...(isSolid ? lining(scans?.linen, screenW, screenH) : {}),
    color: isSolid || wallTexture ? 0xffffff : 0x112244,
    emissive: isSolid ? 0x334455 : 0x000000,
    emissiveIntensity: isSolid ? 0.3 : 0,
    roughness: 0.9,
    transparent: !isSolid,
    opacity: isSolid ? 1.0 : 0.06,
    polygonOffset: polyOffset,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })

  const sideWallMat = new MeshStandardMaterial({
    ...(wallTexture && !isSolid ? { map: wallTexture } : {}),
    ...(isSolid ? lining(scans?.wood, boxD, screenH) : {}),
    color: isSolid || wallTexture ? 0xffffff : 0x112244,
    emissive: isSolid ? 0xffffff : 0x000000,
    emissiveIntensity: isSolid ? GLOW.side : 0,
    roughness: isSolid ? WOOD_ROUGHNESS : 1,
    transparent: !isSolid,
    opacity: isSolid ? 1.0 : 0.06,
    polygonOffset: polyOffset,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })

  const floorMat = new MeshStandardMaterial({
    ...(wallTexture && !isSolid ? { map: wallTexture } : {}),
    ...(isSolid ? lining(scans?.wood, screenW, boxD) : {}),
    color: isSolid || wallTexture ? 0xffffff : 0x112244,
    emissive: isSolid ? 0xffffff : 0x000000,
    emissiveIntensity: isSolid ? GLOW.floor : 0,
    roughness: isSolid ? WOOD_ROUGHNESS : 0.95,
    transparent: !isSolid,
    opacity: isSolid ? 1.0 : 0.15,
    polygonOffset: polyOffset,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })

  const ceilingMat = new MeshStandardMaterial({
    ...(wallTexture && !isSolid ? { map: wallTexture } : {}),
    ...(isSolid ? lining(scans?.wood, screenW, boxD) : {}),
    color: isSolid || wallTexture ? 0xffffff : 0x112244,
    emissive: isSolid ? 0xffffff : 0x000000,
    emissiveIntensity: isSolid ? GLOW.ceiling : 0,
    roughness: 0.9,
    transparent: true,
    opacity: isSolid ? 0.85 : 0.04,
    polygonOffset: polyOffset,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })

  const surfaces: Array<{
    geometry: [number, number]
    material: MeshStandardMaterial
    rotation: { axis: 'x' | 'y' | 'z'; angle: number } | null
    position: [number, number, number]
  }> = [
    // floor
    {
      geometry: [screenW, boxD],
      material: floorMat,
      rotation: { axis: 'x', angle: -Math.PI / 2 },
      position: [0, -hh, -boxD / 2],
    },
    // back wall
    {
      geometry: [screenW, screenH],
      material: backWallMat,
      rotation: null,
      position: [0, 0, -boxD],
    },
    // ceiling
    {
      geometry: [screenW, boxD],
      material: ceilingMat,
      rotation: { axis: 'x', angle: Math.PI / 2 },
      position: [0, hh, -boxD / 2],
    },
    // left wall
    {
      geometry: [boxD, screenH],
      material: sideWallMat,
      rotation: { axis: 'y', angle: Math.PI / 2 },
      position: [-hw, 0, -boxD / 2],
    },
    // right wall
    {
      geometry: [boxD, screenH],
      material: sideWallMat,
      rotation: { axis: 'y', angle: -Math.PI / 2 },
      position: [hw, 0, -boxD / 2],
    },
  ]

  surfaces.forEach(({ geometry, material, rotation, position }) => {
    const mesh = new Mesh(new PlaneGeometry(geometry[0], geometry[1]), material)
    if (rotation) {
      mesh.rotation[rotation.axis] = rotation.angle
    }
    mesh.position.set(position[0], position[1], position[2])
    mesh.receiveShadow = true
    scene.add(mesh)
  })

  if (isSolid) {
    // The set's print over the back wall's fabric; applyRoom gives it its texture
    const print = new Mesh(
      new PlaneGeometry(screenW, screenH),
      new MeshStandardMaterial({ transparent: true, roughness: 0.9, depthWrite: false }),
    )
    print.position.set(0, 0, -boxD + 0.02)
    print.receiveShadow = true
    scene.add(print)

    // A mat on the floor, leaving a darker border along the walls
    const mat = new Mesh(
      new PlaneGeometry(screenW * 0.86, boxD * 0.8),
      new MeshStandardMaterial({
        ...lining(scans?.felt, screenW * 0.86, boxD * 0.8),
        emissiveIntensity: GLOW.floor,
        roughness: 1,
      }),
    )
    mat.rotation.x = -Math.PI / 2
    mat.position.set(0, -hh + 0.02, -boxD / 2)
    mat.receiveShadow = true
    scene.add(mat)

    // "Dim lights" fades these glows out along with the lamps (see useThreeScene.animate)
    scene.userData.room = {
      back: backWallMat,
      mat: mat.material,
      wood: [sideWallMat, floorMat, ceilingMat],
      print,
    } satisfies RoomParts
    applyRoom(scene, room, wallTexture)

    scene.userData.glowMaterials = [
      [sideWallMat, GLOW.side],
      [floorMat, GLOW.floor],
      [mat.material, GLOW.floor],
      [ceilingMat, GLOW.ceiling],
    ]

    const ambientI = lights?.ambientIntensity ?? 0.4
    const dirI = lights?.directionalIntensity ?? 2.4
    const backI = lights?.backlightIntensity ?? 1.6

    const ambient = new AmbientLight(0xffffff, ambientI)
    ambient.name = 'solidAmbient'
    scene.add(ambient)

    const dirLight = new DirectionalLight(0xffffff, dirI)
    dirLight.name = 'solidDir'
    dirLight.position.set(0, hh * 0.8, boxD * 0.5)
    // The room light comes from the front and above, so each card and prop
    // throws its shadow straight back: onto the mat and up the back wall behind
    // it. That is what places them in the box. Kept light, the walls stay bright.
    dirLight.castShadow = true
    soften(dirLight.shadow)
    dirLight.shadow.intensity = 0.6
    // Its shadow camera is a box around the light; make it hold the whole room,
    // in front of the screen plane too (cards in the fan come forward of it)
    const reach = Math.hypot(hw, hh, boxD)
    Object.assign(dirLight.shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: -reach,
      far: reach * 2,
    })
    dirLight.shadow.camera.updateProjectionMatrix()
    scene.add(dirLight)

    const backLight = new PointLight(0xdde8ff, backI, boxD * 2)
    backLight.name = 'solidBack'
    backLight.position.set(0, 0, -boxD * 0.7)
    scene.add(backLight)

    // Candle objects + lights along the bottom of the back wall
    const candleSpacing = [-0.6, -0.3, 0, 0.3, 0.6]
    const candleH = hh * 0.08
    const candleR = hh * 0.012
    const candleMat = new MeshStandardMaterial({
      color: 0xf5f0e0,
      emissive: 0x222018,
      emissiveIntensity: 0.2,
      roughness: 0.8,
    })
    for (let i = 0; i < candleSpacing.length; i++) {
      const cx = hw * candleSpacing[i]!
      const cy = -hh + candleH / 2
      const cz = -boxD * 0.85

      // Candle body
      const body = new Mesh(new CylinderGeometry(candleR, candleR, candleH, 8), candleMat)
      body.position.set(cx, cy, cz)
      body.receiveShadow = true
      scene.add(body)

      // Flame (cone, transparent — faded in/out with candle light)
      const flameH = candleH * 0.5
      const flameR = candleR * 0.6
      const flame = new Mesh(
        new ConeGeometry(flameR, flameH, 6),
        new MeshBasicMaterial({
          color: 0xffcc44,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      )
      flame.name = `candleFlame${i}`
      flame.position.set(cx, -hh + candleH + flameH / 2, cz)
      scene.add(flame)

      // Point light (off by default, animated in dim mode)
      const light = new PointLight(0xffaa44, 0, boxD * 0.6, 0)
      light.name = `candle${i}`
      light.position.set(cx, -hh + candleH + flameH * 0.4, cz)
      scene.add(light)
    }
  } else {
    scene.add(new AmbientLight(0xffffff, 0.05))
  }

  // Fixed spotlight casting shadows onto the walls
  const spotX = lights?.spotlightX ?? 0.8
  const spotY = lights?.spotlightY ?? 0.9
  const spotAngle = lights?.spotlightAngle ?? 48
  const spotPenumbra = lights?.spotlightPenumbra ?? 1.0
  const spotI = lights?.spotlightIntensity ?? 0.6
  const spotlight = new SpotLight(0xffffff, spotI, 0, (spotAngle * Math.PI) / 180, spotPenumbra, 0)
  spotlight.name = 'headSpotlight'
  spotlight.castShadow = true
  soften(spotlight.shadow)
  spotlight.shadow.camera.near = 5
  spotlight.shadow.camera.far = dims.eyeDefaultZ + boxD
  spotlight.position.set(hw * spotX, hh * spotY, boxD * 0.1)
  spotlight.target.position.set(-hw * spotX * 0.4, -hh * spotY * 0.2, -boxD * 0.6)
  scene.add(spotlight)
  scene.add(spotlight.target)
}
