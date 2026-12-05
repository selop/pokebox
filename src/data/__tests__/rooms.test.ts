import { describe, it, expect } from 'vitest'
import { DEFAULT_ROOM, ROOMS, roomFor } from '@/data/rooms'
import { SET_REGISTRY } from '@/data/cardCatalog'

/** WCAG relative luminance of a hex colour. */
function luminance(hex: number) {
  const [r, g, b] = [16, 8, 0].map((shift) => {
    const c = ((hex >> shift) & 0xff) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

describe('rooms', () => {
  it('has a room for every set, and no two sets share one', () => {
    const rooms = SET_REGISTRY.map((set) => ROOMS[set.id])
    expect(rooms.every(Boolean)).toBe(true)
    expect(new Set(rooms).size).toBe(SET_REGISTRY.length)
  })

  it('gives a set without a room the default one', () => {
    expect(roomFor('a-set-added-later')).toBe(DEFAULT_ROOM)
  })

  it('gives every drawn print colours to draw with', () => {
    for (const room of Object.values(ROOMS)) {
      if (room.print !== 'silhouettes') expect(room.printColors?.length).toBeGreaterThan(0)
    }
  })

  it('gives every set its own binder look, distinct from the default and from its wall', () => {
    const others = SET_REGISTRY.filter((set) => set.id !== 'sv3-5_en').map((set) => ROOMS[set.id]!.binder)
    for (const look of others) {
      expect(look).toBeDefined()
      expect(look).not.toEqual(DEFAULT_ROOM.binder)
    }
    const all = SET_REGISTRY.map((set) => ROOMS[set.id]!.binder)
    expect(new Set(all.map((l) => JSON.stringify(l))).size).toBe(SET_REGISTRY.length)
    // It stands in front of its own back wall: too close in lightness and it vanishes into it
    for (const set of SET_REGISTRY) {
      const room = ROOMS[set.id]!
      const [a, b] = [luminance(room.binder.cover), luminance(room.back)].sort((x, y) => y - x)
      expect((a! + 0.05) / (b! + 0.05), set.id).toBeGreaterThan(2.5)
    }
  })
})
