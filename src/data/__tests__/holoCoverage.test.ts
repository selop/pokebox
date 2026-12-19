import { describe, expect, it } from 'vitest'
import { holoCoverage } from '../holoCoverage'
import type { SetCardJson } from '@/types'

const card = (
  number: string,
  rarity: string,
  foil: [string, string] | null,
  tags: string[] = [],
  pattern = 'std',
): SetCardJson => ({
  name: `Card ${number}`,
  collector_number: { numerator: number, numeric: Number(number) },
  rarity: { designation: rarity },
  ...(foil ? { foil: { type: foil[0], mask: foil[1] } } : {}),
  tags,
  ext: { tcgl: { longFormID: `Card_sv1_${Number(number)}_${pattern}_X` } },
  images: { tcgl: { jpg: { front: `https://cdn/${number}.jpg` } } },
})

const set = (id: string, preferReverse = false) => ({ id, label: id, jsonFile: '', preferReverse })

describe('holoCoverage', () => {
  it('groups the displayed variant of each card by combination, with its shader', () => {
    const rows = holoCoverage([
      {
        set: set('a'),
        cards: [
          // Plain and reverse variants of one rare: the plain holo is what the app shows
          card('001', 'RARE', ['SV_HOLO', 'HOLO']),
          card('001', 'RARE', ['FLAT_SILVER', 'REVERSE']),
          card('002', 'RARE', ['SV_HOLO', 'HOLO']),
          card('003', 'HYPER_RARE', ['SV_ULTRA', 'ETCHED'], ['TERA', 'ITEM']),
          // No foil at all: not in the catalog
          card('004', 'COMMON', null),
        ],
      },
    ])
    expect(rows.map((r) => [r.key, r.shader, r.count])).toEqual([
      ['HYPER_RARE|SV_ULTRA|ETCHED|TERA', 'gold-hyper-rare', 1],
      ['RARE|SV_HOLO|HOLO|', 'regular-holo', 2],
    ])
    expect(rows[1]!.samples[0]).toEqual({
      setId: 'a',
      number: '001',
      name: 'Card 001',
      image: 'https://cdn/001.jpg',
    })
  })

  it('tells Poké Ball and Master Ball pattern foils apart and spreads samples over sets', () => {
    const ball = (n: string, pattern: string) =>
      card(n, 'COMMON', ['RAINBOW', 'ETCHED'], [], `${pattern}_${pattern}Common`)
    const rows = holoCoverage(
      [
        {
          set: set('a'),
          cards: [ball('001', 'PokeBall'), ball('002', 'PokeBall'), ball('003', 'MasterBall')],
        },
        { set: set('b'), cards: [ball('001', 'PokeBall')] },
      ],
      2,
    )
    const poke = rows.find((r) => r.variant === 'PokeBall')!
    expect(poke.key).toBe('COMMON|RAINBOW|ETCHED||PokeBall')
    expect(poke.count).toBe(3)
    expect(poke.sets).toEqual(['a', 'b'])
    expect(poke.samples.map((s) => `${s.setId}#${s.number}`)).toEqual(['a#001', 'b#001'])
    expect(rows.find((r) => r.variant === 'MasterBall')!.count).toBe(1)
  })

  it('tells the Cast and Cure pattern double rares apart from plain ones', () => {
    const rows = holoCoverage([
      {
        set: set('a'),
        cards: [
          card('001', 'DOUBLE_RARE', ['SUN_PILLAR', 'HOLO']),
          card('002', 'DOUBLE_RARE', ['SUN_PILLAR', 'HOLO'], [], 'std_DoubleRare_SunPillar_Holo_CastAndCure_SouthernCross'),
        ],
      },
    ])
    expect(rows.map((r) => [r.key, r.shader])).toEqual([
      ['DOUBLE_RARE|SUN_PILLAR|HOLO|', 'double-rare'],
      ['DOUBLE_RARE|SUN_PILLAR|HOLO||CastAndCure', 'double-rare'],
    ])
  })

  it('keeps combinations mapHoloType skips, with no shader, last', () => {
    const rows = holoCoverage([
      {
        set: set('a'),
        cards: [
          card('001', 'PROMO', ['SV_HOLO', 'HOLO']),
          card('002', 'RARE', ['SV_HOLO', 'HOLO']),
        ],
      },
    ])
    expect(rows.at(-1)).toMatchObject({ rarity: 'PROMO', shader: null, count: 1 })
  })
})
