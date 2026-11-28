import { describe, it, expect } from 'vitest'
import { buildHeroCatalog } from '@/data/heroShowcase'
import type { CardCatalogEntry, HoloType } from '@/types'

function card(id: string, holoType: HoloType): CardCatalogEntry {
  return { id, label: `#${id} Card ${id}`, front: '', mask: '', foil: '', holoType }
}

describe('buildHeroCatalog', () => {
  it('puts the curated picks first, then the showiest foils from the top of the set', () => {
    const catalog = [
      card('001', 'reverse-holo'),
      card('050', 'regular-holo'),
      card('170', 'illustration-rare'), // curated for sv3-5_en
      card('180', 'special-illustration-rare'),
      card('190', 'ultra-rare'),
      card('200', 'special-illustration-rare'),
    ]
    const picks = buildHeroCatalog('sv3-5_en', catalog)
    expect(picks.map((p) => p.originalCardId)).toEqual(['170', '200', '180', '190', '050', '001'])
    expect(picks[0]).toMatchObject({ id: 'sv3-5_en:170', setId: 'sv3-5_en' })
  })

  it('shows nine cards at most and works for a set without curated picks', () => {
    const catalog = Array.from({ length: 30 }, (_, i) =>
      card(String(i + 1).padStart(3, '0'), i < 20 ? 'reverse-holo' : 'ultra-rare'),
    )
    const picks = buildHeroCatalog('sv5_en', catalog)
    expect(picks).toHaveLength(9)
    expect(picks.every((p) => p.holoType === 'ultra-rare')).toBe(true)
    expect(picks[0]!.originalCardId).toBe('030')
  })

  it('is empty until the set has loaded', () => {
    expect(buildHeroCatalog('sv3-5_en', [])).toEqual([])
  })
})
