import { describe, it, expect } from 'vitest'
import { SpringValue } from '@/utils/SpringValue'

describe('SpringValue', () => {
  it.each([
    ['120 fps', 1 / 120],
    ['60 fps', 1 / 60],
    ['10 fps', 0.1],
    ['3 fps', 0.33],
  ])('settles on its target at %s without overshooting past it wildly', (_, dt) => {
    const spring = new SpringValue(0)
    spring.target = 1
    let peak = 0
    for (let t = 0; t < 5; t += dt) {
      spring.update(dt)
      peak = Math.max(peak, Math.abs(spring.position))
    }
    expect(spring.position).toBeCloseTo(1, 2)
    expect(peak).toBeLessThan(1.5)
  })

  it('moves exactly as before on a 60 Hz frame', () => {
    const spring = new SpringValue(0)
    spring.target = 1
    spring.update(1 / 60)
    expect(spring.velocity).toBeCloseTo(0.15)
    expect(spring.position).toBeCloseTo(0.15)
  })
})
