import type { CardCatalogEntry, HoloType } from '@/types'

export interface HeroCard {
  setId: string
  cardId: string
}

export interface HeroCardEntry extends CardCatalogEntry {
  setId: string
  originalCardId: string
}

export const HERO_SHOWCASE: HeroCard[] = [
  { setId: 'sv3-5_en', cardId: '170' },
  { setId: 'sv3-5_en', cardId: '188' },
  { setId: 'sv3-5_en', cardId: '199' },
  { setId: 'sv8-5_en', cardId: '018' },
  { setId: 'sv8-5_en', cardId: '153' },
  { setId: 'sv8-5_en', cardId: '161' },
  { setId: 'sv4-5_en', cardId: '232' },
  { setId: 'sv4-5_en', cardId: '234' },
  { setId: 'sv10_en', cardId: '225' },
]

export function heroCompoundId(setId: string, cardId: string): string {
  return `${setId}:${cardId}`
}

/** How many cards the carousel shows. */
const CAROUSEL_COUNT = 9

/** Showiest foils first; anything not listed ranks last. */
const FOIL_RANK: HoloType[] = [
  'special-illustration-rare',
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
 * The carousel's cards for one set: the curated picks for that set first, then
 * the set's showiest foils (highest card numbers first, where the secret rares
 * sit) until there are nine. Ids are compound (`setId:cardId`).
 */
export function buildHeroCatalog(setId: string, catalog: CardCatalogEntry[]): HeroCardEntry[] {
  const rank = (c: CardCatalogEntry) => {
    const r = FOIL_RANK.indexOf(c.holoType)
    return r < 0 ? FOIL_RANK.length : r
  }
  const curated = HERO_SHOWCASE.filter((h) => h.setId === setId)
    .map((h) => catalog.find((c) => c.id === h.cardId))
    .filter((c): c is CardCatalogEntry => !!c)
  const rest = catalog
    .filter((c) => !curated.includes(c))
    .sort((a, b) => rank(a) - rank(b) || b.id.localeCompare(a.id))

  return [...curated, ...rest].slice(0, CAROUSEL_COUNT).map((entry) => ({
    ...entry,
    id: heroCompoundId(setId, entry.id),
    setId,
    originalCardId: entry.id,
  }))
}
