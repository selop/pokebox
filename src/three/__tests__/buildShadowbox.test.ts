import { describe, it, expect } from 'vitest'
import { Box3, Vector3, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, Texture } from 'three'
import { buildShadowbox, setShadowboxOpen, shadowboxDepth, shadowboxSubject } from '@/three/buildShadowbox'
import { layersFor, type ShadowboxManifest } from '@/data/shadowbox'
import { DEFAULT_CARD } from '@/data/defaults'

const manifest: ShadowboxManifest = {
  set: 'sv3-5_en',
  card: '199',
  window: [0.045, 0.045, 0.955, 0.845],
  layers: [
    { src: 'L0.webp', name: 'back', z: 0, foil: 'none' },
    { src: 'L1.webp', name: 'mesas', z: 0.3, foil: 'none' },
    { src: 'L2.webp', name: 'canyon', z: 0.55, foil: 'none' },
    { src: 'L3.webp', name: 'subject', z: 0.8, foil: 'etch' },
  ],
  frame: { src: 'frame.webp', z: 1, foil: 'holo' },
}

const holo = (tex: Texture) => new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: tex }))

/** The single view's card in a box: the shadowbox stands where the flat card would. */
function build(screenH: number, boxD: number, isMobile = false) {
  const cardH = screenH * 0.85
  const frontZ = -(DEFAULT_CARD.z / 100) * boxD
  const layers = layersFor(manifest, isMobile)
  const box = buildShadowbox(
    cardH,
    shadowboxDepth(cardH, frontZ, boxD),
    manifest.window,
    layers,
    { layers: layers.map(() => new Texture()), frame: new Texture() },
    manifest.frame,
    holo,
  )
  box.position.z = frontZ
  const scene = new Scene()
  scene.add(box)
  return { scene, box, layers }
}

describe('buildShadowbox', () => {
  it.each([
    ['a laptop', 24.81, 19.8],
    ['a phone', 15, 12],
    ['a shallow box', 24.81, 5],
  ])('stays inside the box on %s', (_name, screenH, boxD) => {
    const { scene } = build(screenH, boxD)
    const { min, max } = new Box3().setFromObject(scene)
    expect(min.z).toBeGreaterThan(-boxD)
    expect(max.z).toBeLessThan(0)
    expect(max.y - min.y).toBeLessThanOrEqual(screenH)
  })

  it('stands the layers back to front behind the printed frame, every one casting a shadow', () => {
    const { box } = build(24.81, 19.8)
    const planes = box.children.filter((c) => !c.userData.shadowboxLiner)
    const zs = planes.map((c) => c.position.z)
    expect(planes.map((c) => c.userData.shadowboxLayer)).toEqual([
      'back',
      'mesas',
      'canyon',
      'subject',
      undefined,
    ])
    expect([...zs].sort((a, b) => a - b)).toEqual(zs)
    expect(zs[0]).toBeLessThan(-3)
    for (const c of planes) expect(c.castShadow).toBe(true)
    // The window's four walls are lined with the art's edge
    expect(box.children.filter((c) => c.userData.shadowboxLiner)).toHaveLength(4)
  })

  it('keeps the back plate and the subject on phones', () => {
    expect(layersFor(manifest, true).map((l) => l.name)).toEqual(['back', 'subject'])
    expect(layersFor(manifest, false)).toHaveLength(4)
  })

  it('opens out of the flat card: closed, every layer lies at the printed frame', () => {
    const { box } = build(24.81, 19.8)
    const depth = () => new Box3().setFromObject(box).getSize(new Vector3()).z
    const open = depth()
    setShadowboxOpen(box, 0)
    expect(depth()).toBeLessThan(0.1)
    setShadowboxOpen(box, 1)
    expect(depth()).toBeCloseTo(open)
    expect(shadowboxSubject(box)?.userData.shadowboxLayer).toBe('subject')
  })
})
