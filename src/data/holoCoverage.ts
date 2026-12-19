import type { HoloType, SetCardJson, SetDefinition } from '@/types'
import { mapHoloType, pickBestFoilEntry } from './cardCatalog'

/** The tags that change which shader a card gets; other tags (ITEM, EX_LOWER…) don't. */
const SHADER_TAGS = ['MEGA_EVOLUTION', 'SHINY', 'TERA']

export interface CoverageSample {
  setId: string
  number: string
  name: string
  /** The card's scan on the TCG Live CDN, from the set JSON. */
  image: string | null
}

/** One foil combination as the app shows it: every card with this rarity, foil and tags. */
export interface CoverageRow {
  /** `rarity|foilType|foilMask|tags[|variant]`, stable across runs; holo-effects.json is keyed on it. */
  key: string
  rarity: string
  foilType: string
  foilMask: string
  tags: string[]
  /** The foil pattern named in longFormID when it differs within one combination (Poké Ball vs Master Ball). */
  variant: string | null
  /** The shader mapHoloType picks; null means the card is skipped from the catalog. */
  shader: HoloType | null
  count: number
  sets: string[]
  samples: CoverageSample[]
}

/**
 * Pattern foils that share a combination with plain ones; longFormID tells them apart:
 * Poké Ball / Master Ball (RAINBOW + ETCHED), Cast and Cure (SUN_PILLAR + HOLO double rares).
 */
function variantOf(card: SetCardJson): string | null {
  return card.ext.tcgl.longFormID.match(/_(PokeBall|MasterBall|CastAndCure)[A-Za-z]*(_|$)/)?.[1] ?? null
}

/**
 * Group every card of every set by the foil combination its displayed variant has
 * (the one `pickBestFoilEntry` chooses, as the catalog does), with the shader it gets.
 * Rows come sorted by shader, then most cards first.
 */
export function holoCoverage(
  sets: { set: SetDefinition; cards: SetCardJson[] }[],
  samplesPerRow = 4,
): CoverageRow[] {
  const rows = new Map<string, CoverageRow>()
  const candidates = new Map<CoverageRow, CoverageSample[]>()
  for (const { set, cards } of sets) {
    const byNumber = new Map<string, SetCardJson[]>()
    for (const card of cards) {
      if (!card.foil) continue
      const num = card.collector_number.numerator
      const group = byNumber.get(num)
      if (group) group.push(card)
      else byNumber.set(num, [card])
    }
    for (const [number, group] of byNumber) {
      const best = pickBestFoilEntry(group, set.preferReverse)
      const foil = best.foil!
      const tags = SHADER_TAGS.filter((t) => best.tags?.includes(t))
      const variant = variantOf(best)
      const key = [best.rarity.designation, foil.type, foil.mask, tags.join('+'), variant]
        .filter((part) => part !== null)
        .join('|')
      let row = rows.get(key)
      if (!row) {
        row = {
          key,
          rarity: best.rarity.designation,
          foilType: foil.type,
          foilMask: foil.mask,
          tags,
          variant,
          shader: mapHoloType(best.rarity.designation, foil.type, foil.mask, best.tags),
          count: 0,
          sets: [],
          samples: [],
        }
        rows.set(key, row)
        candidates.set(row, [])
      }
      row.count++
      if (!row.sets.includes(set.id)) row.sets.push(set.id)
      candidates.get(row)!.push({
        setId: set.id,
        number,
        name: best.name,
        image: best.images?.tcgl?.jpg?.front ?? null,
      })
    }
  }
  // Spread the samples over the sets: one from each set in turn
  for (const [row, cards] of candidates) {
    const bySet = row.sets.map((id) => cards.filter((c) => c.setId === id))
    for (let i = 0; row.samples.length < samplesPerRow && i < cards.length; i++)
      for (const list of bySet)
        if (list[i] && row.samples.length < samplesPerRow) row.samples.push(list[i]!)
  }
  return [...rows.values()].sort(
    (a, b) =>
      Number(a.shader === null) - Number(b.shader === null) ||
      (a.shader ?? '').localeCompare(b.shader ?? '') ||
      b.count - a.count,
  )
}
