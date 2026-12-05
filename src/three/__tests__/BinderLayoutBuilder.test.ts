import { describe, it, expect } from 'vitest'
import { Box3, Scene, Texture } from 'three'
import {
  buildBinder as build,
  disposeBinder,
  fillPage,
  pocketMeshes,
  restyleBinder,
} from '@/three/BinderLayoutBuilder'
import { DEFAULT_ROOM, roomFor } from '@/data/rooms'
import type { DerivedDimensions } from '@/types'

const buildBinder = (scene: Scene, dims: DerivedDimensions, isMobile: boolean) =>
  build(scene, dims, isMobile, DEFAULT_ROOM.binder)

const box = (screenW: number, screenH: number, boxD: number) => ({
  screenW,
  screenH,
  boxD,
  eyeDefaultZ: 60,
})

describe('buildBinder', () => {
  it.each([
    ['a laptop, as a spread', box(35.57, 24.81, 19.8), false],
    ['a wide monitor, as a spread', box(60, 24.81, 19.8), false],
    ['a phone, as one page', box(7, 15, 12), true],
    ['a phone held sideways, as one page', box(15, 7, 5.6), true],
    ['a shallow box', box(35.57, 24.81, 5), false],
  ])('fits inside the box on %s', (_name, dims, isMobile) => {
    const scene = new Scene()
    const parts = buildBinder(scene, dims, isMobile)
    expect(parts.pages).toHaveLength(isMobile ? 1 : 2)

    parts.root.updateMatrixWorld(true)
    const { min, max } = new Box3().setFromObject(parts.root)
    expect(min.x).toBeGreaterThan(-dims.screenW / 2)
    expect(max.x).toBeLessThan(dims.screenW / 2)
    expect(min.y).toBeGreaterThan(-dims.screenH / 2)
    expect(max.y).toBeLessThan(dims.screenH / 2)
    // Behind the screen plane and in front of the back wall
    expect(max.z).toBeLessThan(0)
    expect(min.z).toBeGreaterThan(-dims.boxD)
    // And big enough to read: the spread fills most of the width or height
    const fill = Math.max((max.x - min.x) / dims.screenW, (max.y - min.y) / dims.screenH)
    expect(fill).toBeGreaterThan(0.6)
  })

  it('fills pockets in reading order, leaves the rest of the last page empty, and dims with the lights', () => {
    const scene = new Scene()
    const parts = buildBinder(scene, box(35.57, 24.81, 19.8), false)
    const thumb = new Texture()
    fillPage(parts.pages[0]!, ['001', '002', '003', '004'], (id) => (id === '001' ? thumb : null))
    const shown = pocketMeshes(parts)
    expect(shown.map((m) => m.userData.cardId)).toEqual(['001', '002', '003', '004'])
    expect((shown[0]!.material as { map: Texture | null }).map).toBe(thumb)
    // Reading order: the second card is to the right of the first, the fourth below it
    expect(shown[1]!.position.x).toBeGreaterThan(shown[0]!.position.x)
    expect(shown[3]!.position.y).toBeLessThan(shown[0]!.position.y)

    expect(scene.userData.glowMaterials.length).toBeGreaterThan(0)
    disposeBinder(scene, parts)
    expect(scene.userData.glowMaterials).toHaveLength(0)
    expect(scene.userData.binder).toBeUndefined()
  })

  it('restyles in place for another set, swapping the rings, finish and cover texture', () => {
    const scene = new Scene()
    const parts = buildBinder(scene, box(35.57, 24.81, 19.8), false)
    const { cover, rings } = parts
    const oldMap = new Texture()
    cover.map = cover.emissiveMap = oldMap
    parts.textures.push(oldMap)
    let disposed = false
    oldMap.addEventListener('dispose', () => (disposed = true))
    const silver = rings.color.getHex()

    const look = roomFor('sv10_en').binder
    restyleBinder(parts, look)
    expect(parts.cover).toBe(cover)
    expect(parts.rings).toBe(rings)
    expect(disposed).toBe(true)
    expect(parts.textures).not.toContain(oldMap)
    expect(rings.color.getHex()).not.toBe(silver)
    expect(parts.look).toBe(look)
    const shine = parts.shiny.find(([m]) => m === cover)![1]

    restyleBinder(parts, roomFor('sv8-5_en').binder)
    expect(cover.metalness).toBeGreaterThan(0)
    expect(parts.shiny.find(([m]) => m === cover)![1]).toBeGreaterThan(shine)
  })
})
