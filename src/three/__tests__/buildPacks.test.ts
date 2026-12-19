import { describe, it, expect, vi } from 'vitest'
import { Box3, Scene } from 'three'
import { buildPackRow, disposePacks, packLayout } from '@/three/buildPacks'
import { PackAnimator, OPEN_TIMES } from '@/three/PackAnimator'
import { SET_REGISTRY } from '@/data/cardCatalog'

const box = (screenW: number, screenH: number, boxD: number) => ({
  screenW,
  screenH,
  boxD,
  eyeDefaultZ: 60,
})

const ids = SET_REGISTRY.map((s) => s.id)
const build = (scene: Scene, dims: ReturnType<typeof box>, single: boolean) =>
  buildPackRow(scene, dims, ids, { single, plain: false, currentSetId: ids[0]! })

describe('buildPackRow', () => {
  it.each([
    ['a laptop', box(35.57, 24.81, 19.8)],
    ['a wide monitor', box(60, 24.81, 19.8)],
    ['a shallow box', box(35.57, 24.81, 5)],
    ['a tall window', box(32.4, 24.81, 19.8)],
  ])('stands every set’s pack inside the box on %s', (_name, dims) => {
    const scene = new Scene()
    const parts = build(scene, dims, false)
    expect(parts.packs.map((p) => p.setId)).toEqual(ids)

    parts.root.updateMatrixWorld(true)
    for (const pack of parts.packs) {
      const { min, max } = new Box3().setFromObject(pack.group)
      expect(min.x).toBeGreaterThan(-dims.screenW / 2)
      expect(max.x).toBeLessThan(dims.screenW / 2)
      expect(min.y).toBeGreaterThan(-dims.screenH / 2)
      expect(max.y).toBeLessThan(dims.screenH / 2)
      expect(min.z).toBeGreaterThan(-dims.boxD)
      expect(max.z).toBeLessThan(0)
    }
  })

  it.each([
    ['a laptop', box(35.57, 24.81, 19.8)],
    ['a wide monitor', box(60, 24.81, 19.8)],
    ['a tall window', box(32.4, 24.81, 19.8)],
  ])('makes the packs big on %s: packs and name tags fill most of the height', (_name, dims) => {
    const layout = packLayout(dims, ids.length, false)
    const lowest = Math.min(...layout.tiers.map((t) => t.top))
    const highest = Math.max(...layout.tiers.map((t) => t.top))
    const span = highest + layout.h - (lowest - layout.h * 0.15)
    // Nine sets in one arc on an ultrawide still clear 45% of the height
    expect(span).toBeGreaterThan(dims.screenH * 0.45)
    // Every set has its place, once
    expect(layout.tiers.flatMap((t) => t.ids).sort()).toEqual(ids.map((_, i) => i))
  })

  it('stands the packs on two tiers on a tall window, the first row at the back and higher', () => {
    const layout = packLayout(box(32.4, 24.81, 19.8), ids.length, false)
    expect(layout.tiers).toHaveLength(2)
    expect(layout.tiers[0]!.top).toBeGreaterThan(layout.tiers[1]!.top)
    expect(layout.tiers[0]!.z).toBeLessThan(layout.tiers[1]!.z)
    // One row on a wide monitor
    expect(packLayout(box(60, 24.81, 19.8), ids.length, false).tiers).toHaveLength(1)
  })

  it('prints a name tag under every pack, on the riser, and hides them once a pack is chosen', () => {
    // jsdom draws nothing: a 2D context that only measures text is enough to print the tags
    const ctx = new Proxy(
      {},
      { get: (_t, key) => (key === 'measureText' ? () => ({ width: 50 }) : () => {}) },
    )
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(((type: string) => (type === '2d' ? ctx : null)) as never)
    const parts = build(new Scene(), box(35.57, 24.81, 19.8), false)
    getContext.mockRestore()
    expect(parts.tags).toHaveLength(ids.length)
    const animator = new PackAnimator(vi.fn(), vi.fn())
    animator.attach(parts)
    animator.choose(ids[1]!, 0, false)
    expect(parts.tags.every((t) => !t.visible)).toBe(true)
  })

  it('shows one pack at a time on a phone, in the middle and a good share of its height', () => {
    const parts = build(new Scene(), box(7, 15, 12), true)
    expect(parts.packs.every((p) => p.rest.x === 0)).toBe(true)
    expect(parts.packs.filter((p) => p.group.visible).map((p) => p.setId)).toEqual([ids[0]])
    expect(parts.h).toBeGreaterThan(15 * 0.4)
  })

  // A phone at 390×844 (the default screen height, the phone's aspect) and a narrow desktop window
  it.each([
    ['a phone', box(24.81 * (390 / 844), 24.81, 19.8)],
    ['a narrow window', box(24.81 * (700 / 900), 24.81, 19.8)],
  ])(
    'keeps the one-at-a-time packs inside the walls on %s while browsing and opening',
    (_name, dims) => {
      const parts = build(new Scene(), dims, true)
      const animator = new PackAnimator(vi.fn(), vi.fn())
      animator.attach(parts)
      const inside = () => {
        parts.root.updateMatrixWorld(true)
        for (const object of [...parts.packs.map((p) => p.group), ...parts.root.children]) {
          if (!object.visible || object === parts.row) continue
          const { min, max } = new Box3().setFromObject(object)
          expect(min.x).toBeGreaterThan(-dims.screenW / 2)
          expect(max.x).toBeLessThan(dims.screenW / 2)
          expect(max.y).toBeLessThan(dims.screenH / 2)
          expect(max.z).toBeLessThan(0)
        }
      }
      let t = 0
      const run = (centre: number, seconds: number) => {
        for (const end = t + seconds; t < end; t += 1 / 60) {
          animator.tick(t, 1 / 60, new Set(), centre)
          inside()
        }
      }
      // Browse to the next pack and the one after, then open it: lift, shake, tear and drop
      run(0, 0.2)
      run(1, 0.8)
      run(2, 0.8)
      expect(parts.packs.filter((p) => p.group.visible).map((p) => p.setId)).toEqual([ids[2]])
      animator.choose(ids[2]!, t, false)
      run(2, OPEN_TIMES.lift + OPEN_TIMES.shake + OPEN_TIMES.tear + 0.1)
      animator.spend(t)
      run(2, OPEN_TIMES.drop)
    },
  )

  it('stands the current set’s pack forward of its neighbours in its row', () => {
    const parts = buildPackRow(new Scene(), box(60, 24.81, 19.8), ids, {
      single: false,
      plain: false,
      currentSetId: ids[3]!,
    })
    const z = parts.packs.map((p) => p.rest.z)
    expect(z[3]!).toBeGreaterThan(z[2]!)
    expect(z[3]!).toBeGreaterThan(z[4]!)
  })

  it('fades its riser with "Dim lights", and takes it out of that list when disposed', () => {
    const scene = new Scene()
    const parts = build(scene, box(35.57, 24.81, 19.8), false)
    expect(scene.userData.glowMaterials).toHaveLength(1)
    disposePacks(scene, parts)
    expect(scene.userData.glowMaterials).toHaveLength(0)
    expect(scene.children).not.toContain(parts.root)
  })
})

describe('PackAnimator', () => {
  const run = (animator: PackAnimator, from: number, to: number) => {
    for (let t = from; t <= to; t += 1 / 60) animator.tick(t, 1 / 60, new Set(), 0)
  }

  it('lifts, shakes and tears the pack, then reports it open', () => {
    const opened = vi.fn()
    const animator = new PackAnimator(opened, vi.fn())
    const parts = build(new Scene(), box(35.57, 24.81, 19.8), false)
    animator.attach(parts)
    expect(animator.choose(ids[2]!, 0, false)).toBe(true)
    // A second choice while one opens is ignored
    expect(animator.choose(ids[3]!, 0, false)).toBe(false)

    run(animator, 0, OPEN_TIMES.lift + OPEN_TIMES.shake)
    expect(opened).not.toHaveBeenCalled()
    run(
      animator,
      OPEN_TIMES.lift + OPEN_TIMES.shake,
      OPEN_TIMES.lift + OPEN_TIMES.shake + OPEN_TIMES.tear + 0.05,
    )
    expect(opened).toHaveBeenCalledOnce()
    expect(parts.packs[2]!.strip.visible).toBe(false)
    expect(animator.mouth()).not.toBeNull()
  })

  it('only lifts the pack under reduced motion: no tear', () => {
    const opened = vi.fn()
    const animator = new PackAnimator(opened, vi.fn())
    const parts = build(new Scene(), box(35.57, 24.81, 19.8), false)
    animator.attach(parts)
    animator.choose(ids[0]!, 0, true)
    run(animator, 0, 0.3)
    expect(opened).toHaveBeenCalledOnce()
    expect(parts.packs[0]!.strip.visible).toBe(true)
  })

  it('drops the spent pack and hands the parts back to be freed', () => {
    const spent = vi.fn()
    const animator = new PackAnimator(vi.fn(), spent)
    const parts = build(new Scene(), box(35.57, 24.81, 19.8), false)
    animator.attach(parts)
    animator.choose(ids[0]!, 0, true)
    run(animator, 0, 0.3)
    expect(animator.spend(0.3)).toBe(parts)
    expect(parts.packs[1]!.group.visible).toBe(false)
    run(animator, 0.3, 0.3 + OPEN_TIMES.drop + 0.05)
    expect(spent).toHaveBeenCalledWith(parts)
    expect(animator.isOpening).toBe(false)
  })
})
