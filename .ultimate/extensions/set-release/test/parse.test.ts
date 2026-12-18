// Run with: bunx vitest run --dir .ultimate/extensions/set-release --config /dev/null
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  candidates,
  highlightCounts,
  keys,
  knownRarities,
  registry,
  serverProbe,
  setJson,
  shadowboxCards,
} from '../parse.ts'

const repo = join(import.meta.dirname, '../../../..')
const src = (path: string) => readFileSync(join(repo, path), 'utf8')

// The parsers read the app's sources by pattern: these break loudly when a source changes shape.
describe('parsers over the real sources', () => {
  const catalog = src('src/data/cardCatalog.ts')
  const ids = registry(catalog).map((s) => s.id)

  it('reads SET_REGISTRY', () => {
    expect(ids).toContain('sv3-5_en')
    expect(ids).toContain('me5-5_en')
    expect(registry(catalog).find((s) => s.id === 'me2-5_en')?.jsonFile).toBe('me2-5_en/set.json')
  })

  it('finds a room and pack art for every registered set', () => {
    expect(keys(src('src/data/rooms.ts'), 'export const ROOMS').sort()).toEqual([...ids].sort())
    expect(keys(src('src/data/packImages.ts'), 'export const PACK_IMAGES').sort()).toEqual([...ids].sort())
  })

  it('counts highlights and shadowbox cards', () => {
    expect(highlightCounts(src('src/data/highlights.ts'))['sv3-5_en']).toBe(3)
    expect(shadowboxCards(src('src/data/shadowbox.ts'))['sv3-5_en']).toEqual(['199'])
  })

  it('knows the rarities mapHoloType maps', () => {
    const known = knownRarities(catalog)
    expect(known.has('FUTURISTIC_RARE')).toBe(true)
    expect(known.has('SPECIAL_ILLUSTRATION_RARE')).toBe(true)
  })
})

describe('setJson', () => {
  it('counts one card per collector number with a foil', () => {
    const card = (n: string, foil: boolean, designation = 'RARE') => ({
      collector_number: { numerator: n },
      foil: foil ? {} : undefined,
      rarity: { designation },
    })
    expect(setJson([card('1', true), card('1', true), card('2', false), card('3', true, 'ULTRA_RARE')])).toEqual({
      cards: 2,
      rarities: ['RARE', 'ULTRA_RARE'],
    })
  })
})

describe('serverProbe', () => {
  it('reads the counts and the live revision', () => {
    expect(serverProbe('me5-5_en 158 158 12 0\nsv3-5_en      207      232       26        1\nREV a9f7cd82e240\n')).toEqual({
      sets: {
        'me5-5_en': { fronts: 158, masks: 158, etches: 12, shadowbox: 0 },
        'sv3-5_en': { fronts: 207, masks: 232, etches: 26, shadowbox: 1 },
      },
      revision: 'a9f7cd82e240',
    })
  })
})

describe('candidates', () => {
  it('keeps the Mega Evolution main and .5 sets', () => {
    const index = {
      'en-US': {
        me3: { name: '<i>Mega Evolution—Perfect Order</i>', num: 203, hash: 'h', path: 'v/me3.en-US.json' },
        'me5-5': { name: '<i>30th Celebration</i>', num: 158, hash: 'h', path: 'p' },
        'me5-5m': { name: '', num: 3, hash: 'h', path: 'p' },
        mebsp: { name: 'Promos', num: 118, hash: 'h', path: 'p' },
        sv9: { name: 'Journey Together', num: 333, hash: 'h', path: 'p' },
      },
    }
    expect(candidates(index).map((c) => [c.key, c.name])).toEqual([
      ['me3', 'Perfect Order'],
      ['me5-5', '30th Celebration'],
    ])
  })
})
