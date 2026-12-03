/** A shape the back-wall print can be made of, drawn in the room's colours. */
export type PrintShape = 'sparkle' | 'gem' | 'bolt' | 'chevron' | 'slash'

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
}

/** The 151 room, and the room of any set without one of its own. */
export const DEFAULT_ROOM: RoomTheme = {
  back: 0xf3f7ff,
  mat: 0x8fd49c,
  print: 'silhouettes',
  printOpacity: 0.3,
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
  },
  // Prismatic Evolutions: pastel crystal
  'sv8-5_en': {
    back: 0xf1e9ff,
    mat: 0xf7b6d2,
    print: 'gem',
    printColors: [0x8fd3f4, 0xc3a6f5, 0xf7a8c8, 0x9be3c0],
    printOpacity: 0.6,
  },
  // Paldean Fates: a night sky of shiny sparkles over a golden mat
  'sv4-5_en': {
    back: 0x3b4a9a,
    mat: 0xf0c24a,
    print: 'sparkle',
    printColors: [0xffd34d, 0xfff2b0, 0xffffff],
    printOpacity: 0.8,
  },
  // Temporal Forces: aqua and violet, lightning
  sv5_en: {
    back: 0xd9f2ee,
    mat: 0x8468d6,
    print: 'bolt',
    printColors: [0x7a5bd1, 0x26b3a6, 0xf2c230],
    printOpacity: 0.55,
  },
  // Destined Rivals: crimson and charcoal, slashes
  sv10_en: {
    back: 0xcf3b44,
    mat: 0x3a3b46,
    wood: 0xd9c9bb,
    print: 'slash',
    printColors: [0x1d1d24, 0xffffff],
    printOpacity: 0.7,
  },
  // 30th Celebration: sky blue and trophy gold, confetti sparkles
  'me5-5_en': {
    back: 0xdff1ff,
    mat: 0xe2b04a,
    print: 'sparkle',
    printColors: [0xf2b705, 0xe8483f, 0x3b7fd9],
    printOpacity: 0.6,
  },
}

export function roomFor(setId: string): RoomTheme {
  return ROOMS[setId] ?? DEFAULT_ROOM
}
