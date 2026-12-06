import { describe, it, expect, beforeEach } from 'vitest'
import { Scene, Texture } from 'three'
import { BinderAnimator } from '@/three/BinderAnimator'
import { buildBinder } from '@/three/BinderLayoutBuilder'
import { CARD_CATALOG } from '@/data/cardCatalog'
import { DEFAULT_ROOM } from '@/data/rooms'
import { prefersReducedMotion } from '@/utils/reducedMotion'
import type { CardCatalogEntry } from '@/types'

const ids = Array.from({ length: 40 }, (_, i) => String(i + 1).padStart(3, '0'))

function setup(isMobile: boolean) {
  const scene = new Scene()
  const dims = { screenW: isMobile ? 7 : 35.57, screenH: isMobile ? 15 : 24.81, boxD: 19.8, eyeDefaultZ: 60 }
  const parts = buildBinder(scene, dims, isMobile, DEFAULT_ROOM.binder)
  const thumbs = new Map<string, Texture>()
  const store = { binderPage: 0, isMobile, dimensions: dims } as never
  const loader = { getThumb: (id: string) => thumbs.get(id) ?? null } as never
  const animator = new BinderAnimator(store, () => scene, () => loader, {} as never, () => {})
  animator.refresh()
  return { parts, thumbs, animator }
}

describe('BinderAnimator', () => {
  beforeEach(() => {
    prefersReducedMotion.value = false
    CARD_CATALOG.value = ids.map((id) => ({ id }) as CardCatalogEntry)
  })

  it.each([
    ['a spread', false],
    ['a phone page', true],
  ])('shows thumbnails that arrive mid turn on %s', (_name, isMobile) => {
    const { parts, thumbs, animator } = setup(isMobile)
    expect(animator.turn(1)).toBe(true)
    expect(animator.isTurning).toBe(true)

    // Every pocket showing a card during the turn, on the pages and both sides of the leaf
    const pockets = [...parts.pages, parts.leaf, parts.leaf.back].flatMap((p) => p.pockets)
    const showing = pockets.filter((p) => p.visible && p.userData.cardId)
    expect(showing.length).toBeGreaterThan(0)
    expect(showing.every((p) => p.material.map === null)).toBe(true)

    // The thumbnails arrive while the leaf is still swinging
    for (const p of showing) thumbs.set(p.userData.cardId as string, new Texture())
    animator.refresh()
    expect(animator.isTurning).toBe(true)
    for (const p of showing) expect(p.material.map).toBe(thumbs.get(p.userData.cardId as string))
  })
})
