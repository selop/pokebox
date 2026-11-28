import { describe, it, expect } from 'vitest'
import { DirectionalLight, Scene, Vector3 } from 'three'
import { buildBoxShell } from '@/three/buildBox'

describe('buildBoxShell shadows', () => {
  it.each([
    ['a laptop', 35.57, 24.81, 19.8],
    ['a phone', 7, 15, 12],
    ['a shallow box', 35.57, 24.81, 5],
    ['a deep box', 35.57, 24.81, 49.6],
  ])('the room light shadows the whole box on %s', (_name, screenW, screenH, boxD) => {
    const scene = new Scene()
    buildBoxShell(scene, { screenW, screenH, boxD, eyeDefaultZ: 60 }, 'solid')
    const light = scene.getObjectByName('solidDir') as DirectionalLight
    expect(light.castShadow).toBe(true)

    scene.updateMatrixWorld(true)
    light.shadow.updateMatrices(light)
    const camera = light.shadow.camera

    // Every corner of the box, and a card that has come forward of the screen plane
    const points = [new Vector3(0, 0, boxD * 0.2)]
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [0, -1])
          points.push(new Vector3((x * screenW) / 2, (y * screenH) / 2, z * boxD))

    for (const point of points) {
      const seen = point.project(camera)
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y), Math.abs(seen.z))).toBeLessThanOrEqual(1)
    }
  })
})
