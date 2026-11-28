import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Mesh } from 'three'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import { CARD_CATALOG } from '@/data/cardCatalog'
import { FanAnimator } from '../FanAnimator'
import type { CardSceneBuilder } from '../CardSceneBuilder'
import type { CardCatalogEntry } from '@/types'

const TILT = { rotateX: 0, rotateY: 0 }

function fanMesh(i: number): Mesh {
  const mesh = new Mesh()
  const rest = { x: i, y: 0, z: -i, rotZ: 0.1 * i, scale: 1 }
  mesh.userData = {
    fanIndex: i,
    fanRest: rest,
    fanHover: { ...rest, y: 1 },
    activationState: 'done',
  }
  mesh.position.set(rest.x, rest.y, rest.z)
  return mesh
}

describe('FanAnimator inspect', () => {
  let store: ReturnType<typeof useAppStore>
  let fan: FanAnimator
  let meshes: Mesh[]
  const now = () => performance.now() * 0.001

  beforeEach(() => {
    setActivePinia(createPinia())
    store = useAppStore()
    CARD_CATALOG.value = ['a', 'b', 'c'].map(
      (id): CardCatalogEntry => ({
        id,
        label: id,
        front: '',
        mask: '',
        foil: '',
        holoType: 'regular-holo',
      }),
    )
    fan = new FanAnimator(store, {} as CardSceneBuilder, vi.fn())
    meshes = [0, 1, 2].map(fanMesh)
  })

  it('reports the inspected card from zoom start until the return starts', () => {
    fan.startZoom(meshes[0]!, 0)
    fan.tick(meshes, now(), 0.016, TILT)
    expect(store.inspectedCardId).toBe(store.fanCardIds[0])

    fan.tick(meshes, now() + 2, 0.016, TILT)
    expect(fan.zoomedFanIndex).toBe(0)
    expect(store.currentCardId).toBe(store.fanCardIds[0])

    fan.startReturnToFan(meshes)
    fan.tick(meshes, now(), 0.016, TILT)
    expect(store.inspectedCardId).toBeNull()
    fan.tick(meshes, now() + 2, 0.016, TILT)
    expect(fan.zoomedFanIndex).toBeNull()
  })

  it('swaps the inspected card when the return and the next zoom run together', () => {
    fan.startZoom(meshes[1]!, 1)
    fan.tick(meshes, now() + 2, 0.016, TILT)

    // What prev/next does while inspecting
    fan.startReturnToFan(meshes)
    fan.startZoom(meshes[2]!, 2)
    fan.tick(meshes, now(), 0.016, TILT)
    expect(store.inspectedCardId).toBe(store.fanCardIds[2])

    fan.tick(meshes, now() + 2, 0.016, TILT)
    expect(fan.isZooming).toBe(false)
    expect(fan.zoomedFanIndex).toBe(2)
    expect(store.inspectedCardId).toBe(store.fanCardIds[2])
    // The first card is back in its place in the hand
    expect(meshes[1]!.position.x).toBeCloseTo(1)
    expect(meshes[1]!.position.z).toBeCloseTo(-1)
    expect(meshes[1]!.rotation.z).toBeCloseTo(0.1)
  })
})
