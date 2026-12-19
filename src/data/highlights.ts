import type { CardCatalogEntry, HoloType } from '@/types'

/** Hand-picked highlights per set; they come first. */
export const HIGHLIGHT_PICKS: { setId: string; cardId: string }[] = [
  { setId: 'sv3-5_en', cardId: '170' },
  { setId: 'sv3-5_en', cardId: '188' },
  { setId: 'sv3-5_en', cardId: '199' },
  { setId: 'sv8-5_en', cardId: '018' },
  { setId: 'sv8-5_en', cardId: '153' },
  { setId: 'sv8-5_en', cardId: '161' },
  { setId: 'sv4-5_en', cardId: '232' },
  { setId: 'sv4-5_en', cardId: '234' },
  { setId: 'sv10_en', cardId: '225' },
  { setId: 'me1_en', cardId: '188' },
  { setId: 'me1_en', cardId: '187' },
  { setId: 'me1_en', cardId: '179' },
  { setId: 'me1_en', cardId: '178' },
  { setId: 'me1_en', cardId: '184' },
  { setId: 'me1_en', cardId: '180' },
  { setId: 'me1_en', cardId: '177' },
  { setId: 'me1_en', cardId: '181' },
  { setId: 'me1_en', cardId: '182' },
  { setId: 'me2_en', cardId: '130' },
  { setId: 'me2_en', cardId: '125' },
  { setId: 'me2_en', cardId: '129' },
  { setId: 'me2_en', cardId: '126' },
  { setId: 'me2_en', cardId: '128' },
  { setId: 'me2_en', cardId: '127' },
  { setId: 'me2_en', cardId: '109' },
  { setId: 'me2_en', cardId: '013' },
  { setId: 'me2_en', cardId: '056' },
]

/** How many cards a set's highlights hold. */
const HIGHLIGHT_COUNT = 9

/** Showiest foils first; anything not listed ranks last. */
const FOIL_RANK: HoloType[] = [
  'special-illustration-rare',
  'gold-foil',
  'gold-hyper-rare',
  'tera-shiny-rare',
  'tera-rainbow-rare',
  'ultra-rare',
  'rainbow-rare',
  'shiny-rare',
  'illustration-rare',
  'double-rare',
  'master-ball',
]

/**
 * A set's highlights, which the slideshow plays by default: the hand-picked
 * cards for that set first, then its showiest foils (highest card numbers
 * first, where the secret rares sit) until there are nine.
 */
export function pickHighlights(setId: string, catalog: CardCatalogEntry[]): CardCatalogEntry[] {
  const rank = (c: CardCatalogEntry) => {
    const r = FOIL_RANK.indexOf(c.holoType)
    return r < 0 ? FOIL_RANK.length : r
  }
  const picked = HIGHLIGHT_PICKS.filter((h) => h.setId === setId)
    .map((h) => catalog.find((c) => c.id === h.cardId))
    .filter((c): c is CardCatalogEntry => !!c)
  const rest = catalog
    .filter((c) => !picked.includes(c))
    .sort((a, b) => rank(a) - rank(b) || b.id.localeCompare(a.id))

  return [...picked, ...rest].slice(0, HIGHLIGHT_COUNT)
}
