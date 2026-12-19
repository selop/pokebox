import { shallowRef } from 'vue'
import type { CardCatalogEntry, HoloType, SetCardJson, SetDefinition } from '@/types'
import { assetUrl } from '@/utils/assetUrl'

export const SET_REGISTRY: SetDefinition[] = [
  { id: 'sv3-5_en', label: '151', jsonFile: 'sv3-5_en/sv3-5.en-US.json' },
  { id: 'me2-5_en', label: 'Ascended Heroes', jsonFile: 'me2-5_en/set.json', preferReverse: true },
  { id: 'sv8-5_en', label: 'Prismatic Evolutions', jsonFile: 'sv8-5_en/sv8-5.en-US.json' },
  { id: 'sv4-5_en', label: 'Paldean Fates', jsonFile: 'sv4-5_en/sv-4-5.en-US.json' },
  { id: 'sv5_en', label: 'Temporal Forces', jsonFile: 'sv5_en/sv5.en-US.json' },
  { id: 'sv10_en', label: 'Destined Rivals', jsonFile: 'sv10_en/set.json' },
  { id: 'me5-5_en', label: '30th Celebration', jsonFile: 'me5-5_en/set.json' },
  { id: 'me1_en', label: 'Mega Evolution', jsonFile: 'me1_en/set.json' },
  { id: 'me2_en', label: 'Phantasmal Flames', jsonFile: 'me2_en/set.json' },
]

/** Card name without the "#NNN " prefix that `label` carries. */
export function cardName(card: { label: string }): string {
  return card.label.replace(/^#\S+ /, '')
}

/** Reactive catalog — updated on set switch. */
export const CARD_CATALOG = shallowRef<CardCatalogEntry[]>([])

/** Cache fetched JSON per set to avoid re-fetching. */
const jsonCache = new Map<string, Promise<SetCardJson[]>>()

export function mapHoloType(
  designation: string,
  foilType?: string,
  foilMask?: string,
  tags?: string[],
): HoloType | null {
  // Master-ball holo: RAINBOW foil with ETCHED mask (common/uncommon masterball variants)
  if (foilType === 'RAINBOW' && foilMask === 'ETCHED') return 'master-ball'

  // Flat silver reverse holo: FLAT_SILVER foil with REVERSE mask
  if (foilType === 'FLAT_SILVER' && foilMask === 'REVERSE') return 'flatsilver-reverse'

  // 30th Celebration: every card is holo, commons included (art-window holo)
  if (designation === 'COMMON' && foilType === 'RAINBOW' && foilMask === 'HOLO') return 'regular-holo'

  switch (designation) {
    case 'PIKACHU_RARE':
      return 'regular-holo'
    case 'SHINY_RARE':
      return 'shiny-rare'
    case 'SHINY_ULTRA_RARE':
      return 'ultra-rare'
    case 'SPECIAL_ILLUSTRATION_RARE':
      if (tags?.includes('TERA') && tags?.includes('SHINY')) {
        return 'tera-shiny-rare'
      }
      if (tags?.includes('TERA')) {
        return 'tera-rainbow-rare'
      }
      return 'special-illustration-rare'
    case 'MEGA_ATTACK_RARE':
      return 'tera-rainbow-rare'
    case 'MEGA_HYPER_RARE':
      if (foilType === 'ULTRA_GOLD_RAINBOW') return 'gold-foil'
      return 'special-illustration-rare'
    case 'FUTURISTIC_RARE':
      return 'special-illustration-rare'
    case 'ULTRA_RARE':
      return 'ultra-rare'
    case 'DOUBLE_RARE':
      if (tags?.includes('TERA')) return 'tera-rainbow-rare'
      if (tags?.includes('MEGA_EVOLUTION')) return 'tera-rainbow-rare'
      if (foilType === 'SUN_PILLAR') return 'double-rare'
      if (foilType === 'SV_ULTRA' && foilMask === 'ETCHED') return 'rainbow-rare'

    case 'ILLUSTRATION_RARE':
      return 'illustration-rare'
    case 'HYPER_RARE':
      if (foilType?.startsWith('SV_ULTRA') && foilMask === 'ETCHED') return 'gold-hyper-rare'
      return 'special-illustration-rare'
    case 'ACE_SPEC_RARE':
      return 'ultra-rare'
    case 'RARE':
      if (foilType === 'SV_HOLO') return 'regular-holo'
      return null
    default:
      return null
  }
}

/**
 * Extract the file variant prefix from a card's longFormID.
 * longFormID format: "Name_set_num_PREFIX_Rarity_FoilType_FoilMask"
 * e.g. "Ivysaur_sv3-5_2_ph_Uncommon_FlatSilver_Reverse" → "ph"
 */
export function extractPrefix(longFormID: string): string {
  // Split and find the prefix token (4th underscore-delimited segment after set code)
  // Format: Name_setCode_cardNum_prefix_...
  // But name can contain underscores, so parse from the set code forward
  const setMatch = longFormID.match(/_([\w][\w-]*)_(\d+)_([a-z][a-z0-9]*)_/)
  return setMatch ? setMatch[3]! : 'std'
}

/**
 * Pick the best foil entry for a card from its foil-only JSON entries.
 * Priority: RAINBOW > non-FLAT_SILVER > FLAT_SILVER.
 * When preferReverse is true: RAINBOW > FLAT_SILVER+REVERSE > non-FLAT_SILVER > FLAT_SILVER.
 */
export function pickBestFoilEntry(entries: SetCardJson[], preferReverse = false): SetCardJson {
  return (
    entries.find((e) => e.foil!.type === 'RAINBOW') ||
    (preferReverse && entries.find((e) => e.foil!.type === 'FLAT_SILVER' && e.foil!.mask === 'REVERSE')) ||
    entries.find((e) => e.foil!.type !== 'FLAT_SILVER') ||
    entries[0]!
  )
}

export async function loadSetCatalog(setId: string): Promise<CardCatalogEntry[]> {
  const setDef = SET_REGISTRY.find((s) => s.id === setId)
  if (!setDef) throw new Error(`Unknown set: ${setId}`)

  // Fetch JSON (cached)
  // The promise is cached, not the result, so callers that ask while the
  // download is still running share it instead of fetching the file again
  let request = jsonCache.get(setId)
  if (!request) {
    request = fetch(assetUrl(setDef.jsonFile)).then((resp) => resp.json() as Promise<SetCardJson[]>)
    jsonCache.set(setId, request)
    // A failed download is not remembered, so the next call tries again
    request.catch(() => jsonCache.delete(setId))
  }
  const allCards = await request

  // Only consider entries that have a foil attribute (skip non-holo variants)
  const foilCards = allCards.filter((c) => !!c.foil)

  // Group foil entries by card number
  const byNumber = new Map<string, SetCardJson[]>()
  for (const card of foilCards) {
    const num = card.collector_number.numerator
    const group = byNumber.get(num)
    if (group) group.push(card)
    else byNumber.set(num, [card])
  }

  // Build catalog entries
  const sortedNumbers = [...byNumber.keys()].sort()

  const entries = sortedNumbers
    .map((cardNum) => {
      const group = byNumber.get(cardNum)!
      const best = pickBestFoilEntry(group, setDef.preferReverse)
      const name = best.name
      const designation = best.rarity.designation
      const foilType = best.foil!.type
      const foilMask = best.foil!.mask
      const isEtched = foilMask === 'ETCHED' || foilMask === 'COLD_FOIL_ETCHED'
      const holoType = mapHoloType(designation, foilType, foilMask, best.tags)

      // Skip cards with unmapped foil/rarity combinations
      if (!holoType) return null

      // Get the file variant prefix from the JSON metadata, then map to actual files.
      // When preferReverse selected a FLAT_SILVER+REVERSE entry, asset files may only
      // exist under the non-FLAT_SILVER sibling's prefix (temporary workaround until
      // the asset pipeline generates per-variant masks).
      let jsonPrefix = extractPrefix(best.ext.tcgl.longFormID)
      if (setDef.preferReverse && foilType === 'FLAT_SILVER' && foilMask === 'REVERSE') {
        const stdSibling = group.find((e) => e.foil!.type !== 'FLAT_SILVER')
        if (stdSibling) jsonPrefix = extractPrefix(stdSibling.ext.tcgl.longFormID)
      }
      // Map JSON prefix to file prefix (sph files were deleted, use mph instead)
      const maskPrefix = jsonPrefix === 'sph' ? 'mph' : jsonPrefix
      const label = `#${cardNum} ${name}`

      // Build texture paths (prefixed with asset base URL for CDN support)
      const front = assetUrl(`${setId}/fronts/${cardNum}_front_2x.webp`)
      const mask = assetUrl(`${setId}/holo-masks/${setId}_${cardNum}_${maskPrefix}.foil_up.webp`)

      // Etch foil (only for etched types)
      const foil = isEtched
        ? assetUrl(`${setId}/etch-foils/${setId}_${cardNum}_${maskPrefix}.etch_up.webp`)
        : ''

      const entry: CardCatalogEntry = { id: cardNum, label, front, mask, foil, holoType }

      // Add iridescent textures for special-illustration-rare and ultra-rare cards
      if (
        holoType === 'special-illustration-rare' ||
        holoType === 'ultra-rare' ||
        holoType === 'rainbow-rare'
      ) {
        entry.iri7 = 'img/151/iri-7.webp'
        entry.iri8 = 'img/151/iri-8.webp'
        entry.iri9 = 'img/151/iri-9.webp'
      }

      return entry
    })
    .filter((entry): entry is CardCatalogEntry => entry !== null)

  return entries
}
