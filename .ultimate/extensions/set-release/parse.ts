/** Pure parsers over the repo's sources, the set JSON and the server's counts. No I/O, so tests run them on strings. */

export type Registered = { id: string; label: string; jsonFile: string }

/** The block of source that starts at `marker` and ends at the first line closing it at column 0. */
function block(source: string, marker: string): string {
  const start = source.indexOf(marker)
  if (start < 0) return ''
  const end = source.slice(start).search(/\n[\]}]/)
  return end < 0 ? source.slice(start) : source.slice(start, start + end)
}

/** `SET_REGISTRY` in src/data/cardCatalog.ts. */
export function registry(cardCatalog: string): Registered[] {
  const text = block(cardCatalog, 'export const SET_REGISTRY')
  return [...text.matchAll(/\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*jsonFile:\s*'([^']+)'/g)].map(
    ([, id, label, jsonFile]) => ({ id: id!, label: label!, jsonFile: jsonFile! }),
  )
}

/** Set ids keyed at the top level of an object literal (`ROOMS`, `PACK_IMAGES`). */
export function keys(source: string, marker: string): string[] {
  const text = block(source, marker)
  return [...text.matchAll(/^ {2}'?([\w-]+_en)'?:/gm)].map(([, id]) => id!)
}

/** Hand-picked highlights per set id, from `HIGHLIGHT_PICKS`. */
export function highlightCounts(highlights: string): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const [, id] of block(highlights, 'export const HIGHLIGHT_PICKS').matchAll(/setId:\s*'([^']+)'/g))
    counts[id!] = (counts[id!] ?? 0) + 1
  return counts
}

/** Shadowbox cards per set id, from `SHADOWBOX_CARDS` (`'set:card'`). */
export function shadowboxCards(shadowbox: string): Record<string, string[]> {
  const cards: Record<string, string[]> = {}
  const line = shadowbox.match(/SHADOWBOX_CARDS\s*=\s*new Set\(\[([^\]]*)\]/)?.[1] ?? ''
  for (const [, id, card] of line.matchAll(/'([\w-]+_en):(\w+)'/g)) (cards[id!] ??= []).push(card!)
  return cards
}

/** Every rarity designation `mapHoloType` names; a set using another one needs a mapping and a test. */
export function knownRarities(cardCatalog: string): Set<string> {
  const text = block(cardCatalog, 'export function mapHoloType')
  return new Set([...text.matchAll(/'([A-Z][A-Z_]+)'/g)].map(([, name]) => name!))
}

type CardJson = { collector_number?: { numerator?: string }; foil?: unknown; rarity?: { designation?: string } }

/** What the catalog builds from a set JSON: one card per collector number with a foil, and the rarities it uses. */
export function setJson(cards: CardJson[]): { cards: number; rarities: string[] } {
  const foil = cards.filter((card) => card.foil)
  return {
    cards: new Set(foil.map((card) => card.collector_number?.numerator)).size,
    rarities: [...new Set(foil.map((card) => card.rarity?.designation).filter((d): d is string => !!d))].sort(),
  }
}

export type Counts = { fronts: number; masks: number; etches: number; shadowbox: number }

/** The ssh probe's output: `<setId> <fronts> <masks> <etches> <shadowbox>` lines, then `REV <sha>`. */
export function serverProbe(stdout: string): { sets: Record<string, Counts>; revision?: string } {
  const sets: Record<string, Counts> = {}
  let revision: string | undefined
  for (const line of stdout.split('\n')) {
    const rev = line.match(/^REV\s+([0-9a-f]{7,40})/)
    if (rev) revision = rev[1]
    const row = line.match(/^([\w-]+_en)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$/)
    if (row)
      sets[row[1]!] = { fronts: +row[2]!, masks: +row[3]!, etches: +row[4]!, shadowbox: +row[5]! }
  }
  return { sets, revision }
}

export type Candidate = { key: string; name: string; cards: number; hash: string; path: string }

/** The Mega Evolution series and later from malie's export index (`me1`, `me2`, … `me7`; not promos or sub-sets). */
export function candidates(index: unknown): Candidate[] {
  const sets = (index as { 'en-US'?: Record<string, { name?: string; num?: number; hash?: string; path?: string }> })[
    'en-US'
  ]
  return Object.entries(sets ?? {})
    .filter(([key]) => /^me\d+(-5)?$/.test(key))
    .map(([key, set]) => ({
      key,
      name: (set.name ?? '').replace(/<[^>]+>/g, '').replace(/^Mega Evolution—/, ''),
      cards: set.num ?? 0,
      hash: set.hash ?? '',
      path: set.path ?? '',
    }))
}
