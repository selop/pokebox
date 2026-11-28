import { describe, it, expect } from 'vitest'
import { pickHighlights } from '@/data/highlights'
import type { CardCatalogEntry, HoloType } from '@/types'

function card(id: string, holoType: HoloType): CardCatalogEntry {
  return { id, label: `#${id} Card ${id}`, front: '', mask: '', foil: '', holoType }
}

describe('pickHighlights', () => {
  it('puts the hand-picked cards first, then the showiest foils from the top of the set', () => {
    const catalog = [
      card('001', 'reverse-holo'),
      card('050', 'regular-holo'),
      card('170', 'illustration-rare'), // hand-picked for sv3-5_en
      card('180', 'special-illustration-rare'),
      card('190', 'ultra-rare'),
      card('200', 'special-illustration-rare'),
    ]
    const picks = pickHighlights('sv3-5_en', catalog)
    expect(picks.map((p) => p.id)).toEqual(['170', '200', '180', '190', '050', '001'])
  })

  it('holds nine cards at most and works for a set without hand-picked cards', () => {
    const catalog = Array.from({ length: 30 }, (_, i) =>
      card(String(i + 1).padStart(3, '0'), i < 20 ? 'reverse-holo' : 'ultra-rare'),
    )
    const picks = pickHighlights('sv5_en', catalog)
    expect(picks).toHaveLength(9)
    expect(picks.every((p) => p.holoType === 'ultra-rare')).toBe(true)
    expect(picks[0]!.id).toBe('030')
  })

  it('is empty until the set has loaded', () => {
    expect(pickHighlights('sv3-5_en', [])).toEqual([])
  })
})
