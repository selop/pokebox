/** A shape the back-wall print can be made of, drawn in the room's colours. */
export type PrintShape = 'sparkle' | 'gem' | 'bolt' | 'chevron' | 'slash' | 'flame'

/** How a binder cover takes the light: leatherette, a lacquered gloss, or a metallic foil. */
export type BinderFinish = 'matte' | 'gloss' | 'metallic'

/** A shape tooled into the binder cover's border: the room's print, or a Poké Ball for 151. */
export type BinderMotif = PrintShape | 'pokeball'

/**
 * The set's own binder. It wears the set's colours but must stand out from
 * the room's back wall behind it, so it is never the wall's colour.
 */
export interface BinderLook {
  cover: number
  /** The thread of the stitching round the cover. */
  stitch: number
  ring: 'silver' | 'gold'
  finish: BinderFinish
  motif: BinderMotif
}

/**
 * How the box is dressed for one set: the tint of the linen back wall and the
 * felt mat, and the print on the back wall. Colours are plain hex values.
 */
export interface RoomTheme {
  back: number
  mat: number
  /** Tint over the oak; leave out for natural wood. */
  wood?: number
  /** 'silhouettes' is the bundled 151 pattern image; a shape is drawn in `printColors`. */
  print: 'silhouettes' | PrintShape
  printColors?: number[]
  /** How strongly the print shows on the wall (0–1). */
  printOpacity: number
  binder: BinderLook
}

/** The 151 room, and the room of any set without one of its own. */
export const DEFAULT_ROOM: RoomTheme = {
  back: 0xf3f7ff,
  mat: 0x8fd49c,
  print: 'silhouettes',
  printOpacity: 0.3,
  // Poké Ball red on the near-white wall, white thread, a Poké Ball tooled in
  binder: { cover: 0xb8262d, stitch: 0xf4f1ea, ring: 'silver', finish: 'matte', motif: 'pokeball' },
}

/** One room per set, taken from the colours of its booster pack. */
export const ROOMS: Record<string, RoomTheme> = {
  'sv3-5_en': DEFAULT_ROOM,
  // Ascended Heroes: warm gold and teal, rising chevrons
  'me2-5_en': {
    back: 0xfff0d2,
    mat: 0x4fb6ad,
    print: 'chevron',
    printColors: [0xf2a23a, 0xe0612f, 0x2f9c95],
    printOpacity: 0.55,
    // Deep teal against the cream wall, gold thread and rings
    binder: { cover: 0x14504c, stitch: 0xf2a23a, ring: 'gold', finish: 'gloss', motif: 'chevron' },
  },
  // Prismatic Evolutions: pastel crystal
  'sv8-5_en': {
    back: 0xf1e9ff,
    mat: 0xf7b6d2,
    print: 'gem',
    printColors: [0x8fd3f4, 0xc3a6f5, 0xf7a8c8, 0x9be3c0],
    printOpacity: 0.6,
    // Dark plum foil against the pastel lilac wall, aqua thread
    binder: { cover: 0x5a2352, stitch: 0x8fd3f4, ring: 'silver', finish: 'metallic', motif: 'gem' },
  },
  // Paldean Fates: a night sky of shiny sparkles over a golden mat
  'sv4-5_en': {
    back: 0x3b4a9a,
    mat: 0xf0c24a,
    print: 'sparkle',
    printColors: [0xffd34d, 0xfff2b0, 0xffffff],
    printOpacity: 0.8,
    // Shiny gold foil against the night-sky wall, navy thread
    binder: { cover: 0xd6a12a, stitch: 0x1d2c63, ring: 'gold', finish: 'metallic', motif: 'sparkle' },
  },
  // Temporal Forces: aqua and violet, lightning
  sv5_en: {
    back: 0xd9f2ee,
    mat: 0x8468d6,
    print: 'bolt',
    printColors: [0x7a5bd1, 0x26b3a6, 0xf2c230],
    printOpacity: 0.55,
    // Deep violet against the pale aqua wall, aqua thread
    binder: { cover: 0x3d2275, stitch: 0x3fd0c2, ring: 'silver', finish: 'gloss', motif: 'bolt' },
  },
  // Destined Rivals: crimson and charcoal, slashes
  sv10_en: {
    back: 0xcf3b44,
    mat: 0x3a3b46,
    wood: 0xd9c9bb,
    print: 'slash',
    printColors: [0x1d1d24, 0xffffff],
    printOpacity: 0.7,
    // Charcoal against the crimson wall, crimson thread, gold rings
    binder: { cover: 0x26262d, stitch: 0xe0303c, ring: 'gold', finish: 'matte', motif: 'slash' },
  },
  // 30th Celebration: sky blue and trophy gold, confetti sparkles
  'me5-5_en': {
    back: 0xdff1ff,
    mat: 0xe2b04a,
    print: 'sparkle',
    printColors: [0xf2b705, 0xe8483f, 0x3b7fd9],
    printOpacity: 0.6,
    // Royal blue foil against the pale sky wall, trophy-gold thread
    binder: { cover: 0x1c3d9a, stitch: 0xf2b705, ring: 'gold', finish: 'metallic', motif: 'sparkle' },
  },
  // Mega Evolution: the pack's pink, yellow and cyan energy streaks on pale gold
  me1_en: {
    back: 0xfff3d1,
    mat: 0xc23a7e,
    print: 'slash',
    printColors: [0xec4a92, 0xf4c21f, 0x2fb3e6],
    printOpacity: 0.6,
    // Deep magenta gloss against the pale gold wall, yellow thread, gold rings
    binder: { cover: 0x7d1748, stitch: 0xf4c21f, ring: 'gold', finish: 'gloss', motif: 'slash' },
  },
  // Phantasmal Flames: Mega Charizard X's blue fire on the pack's dark violet, magenta and lime streaks
  me2_en: {
    back: 0x2e2450,
    mat: 0x7a2a6a,
    print: 'flame',
    printColors: [0x3fb6ff, 0xe0409a, 0x9be34a],
    printOpacity: 0.7,
    // Blue-flame foil against the dark violet wall, magenta thread
    binder: { cover: 0x3c9fe0, stitch: 0x2a1640, ring: 'silver', finish: 'metallic', motif: 'flame' },
  },
}

export function roomFor(setId: string): RoomTheme {
  return ROOMS[setId] ?? DEFAULT_ROOM
}
