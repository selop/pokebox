import { describe, it, expect } from 'vitest'
import { Box3, Mesh, Scene, Texture } from 'three'
import { buildProps, dressProps } from '@/three/buildProps'

const box = (screenW: number, screenH: number, boxD: number) => ({
  screenW,
  screenH,
  boxD,
  eyeDefaultZ: 60,
})

describe('buildProps', () => {
  it.each([
    ['a laptop', box(35.57, 24.81, 19.8)],
    ['a phone', box(7, 15, 12)],
    ['a shallow box', box(35.57, 24.81, 5)],
  ])('keeps every prop inside the box on %s', (_name, dims) => {
    const scene = new Scene()
    buildProps(scene, dims, new Texture(), null)

    expect(scene.children).toHaveLength(5)
    for (const prop of scene.children) {
      const { min, max } = new Box3().setFromObject(prop)
      expect(min.x).toBeGreaterThan(-dims.screenW / 2)
      expect(max.x).toBeLessThan(dims.screenW / 2)
      expect(min.y).toBeGreaterThan(-dims.screenH / 2)
      expect(min.z).toBeGreaterThan(-dims.boxD)
      expect(max.z).toBeLessThan(0)
    }
  })

  it('swaps the pack with the set and hides it for a set without one', () => {
    const scene = new Scene()
    buildProps(scene, box(35.57, 24.81, 19.8), null, null)
    const pack = scene.userData.props.pack as Mesh
    expect(pack.visible).toBe(false)

    const art = new Texture()
    dressProps(scene, art, null)
    expect(pack.visible).toBe(true)
    expect(scene.userData.props.pack.material.map).toBe(art)
  })

  it('registers its materials so "Dim lights" fades them', () => {
    const scene = new Scene()
    buildProps(scene, box(35.57, 24.81, 19.8), null, null)
    expect(scene.userData.glowMaterials.length).toBeGreaterThan(0)
  })
})
