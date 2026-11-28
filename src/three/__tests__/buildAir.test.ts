import { describe, it, expect } from 'vitest'
import { Scene, SpotLight } from 'three'
import type { BufferAttribute } from 'three'
import { buildDust, tickDust } from '@/three/buildAir'

const dims = { screenW: 30, screenH: 20, boxD: 16, eyeDefaultZ: 60 }

/** A narrow beam straight down the middle of the box, from the front. */
function lamp() {
  const spotlight = new SpotLight(0xffffff, 3, 0, 0.2, 0)
  spotlight.position.set(0, 0, 10)
  spotlight.target.position.set(0, 0, -16)
  return spotlight
}

describe('dust', () => {
  it('keeps every mote inside the box however long it drifts', () => {
    const dust = buildDust(new Scene(), dims)
    const spotlight = lamp()
    for (let frame = 0; frame < 2000; frame++) tickDust(dust, dims, frame, 1, spotlight, false)

    const position = dust.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      expect(Math.abs(position.getX(i))).toBeLessThanOrEqual(dims.screenW / 2)
      expect(Math.abs(position.getY(i))).toBeLessThanOrEqual(dims.screenH / 2)
      expect(position.getZ(i)).toBeLessThanOrEqual(0)
      expect(position.getZ(i)).toBeGreaterThanOrEqual(-dims.boxD)
    }
  })

  it('lights a mote in the beam more than one outside it', () => {
    const dust = buildDust(new Scene(), dims)
    const position = dust.geometry.getAttribute('position') as BufferAttribute
    position.setXYZ(0, 0, 0, -8) // on the beam's axis
    position.setXYZ(1, 14, 9, -8) // far corner
    tickDust(dust, dims, 0, 0, lamp(), false)

    const color = dust.geometry.getAttribute('color')
    expect(color.getX(0)).toBeGreaterThan(color.getX(1) * 2)
  })
})
