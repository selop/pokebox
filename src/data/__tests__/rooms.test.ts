import { describe, it, expect } from 'vitest'
import { DEFAULT_ROOM, ROOMS, roomFor } from '@/data/rooms'
import { SET_REGISTRY } from '@/data/cardCatalog'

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
})
