import { assetUrl } from '@/utils/assetUrl'

/**
 * Cards that have shadowbox layers (`setId:cardId`), made offline by
 * scripts/shadowbox/split.py into public/<setId>/shadowbox/<NNN>/.
 */
export const SHADOWBOX_CARDS = new Set(['sv3-5_en:199', 'sv4-5_en:232'])

export type ShadowboxFoil = 'none' | 'etch' | 'holo'

export interface ShadowboxLayer {
  src: string
  name: string
  /** Depth from the back plate (0) to the printed frame (1). */
  z: number
  foil: ShadowboxFoil
}

/** manifest.json, as split.py writes it. */
export interface ShadowboxManifest {
  set: string
  card: string
  /** The art window inside the printed border: [left, top, right, bottom], card fractions. */
  window: [number, number, number, number]
  /** Back to front; the last art layer is the subject. */
  layers: ShadowboxLayer[]
  frame: ShadowboxLayer
}

export function hasShadowbox(setId: string, cardId: string): boolean {
  return SHADOWBOX_CARDS.has(`${setId}:${cardId}`)
}

export function shadowboxUrl(setId: string, cardId: string, file: string): string {
  return assetUrl(`${setId}/shadowbox/${cardId}/${file}`)
}

/**
 * The layers a device shows: phones keep the back plate and the subject (the
 * frame is separate), so fewer planes cast shadows.
 */
export function layersFor(manifest: ShadowboxManifest, isMobile: boolean): ShadowboxLayer[] {
  const { layers } = manifest
  if (!isMobile || layers.length <= 2) return layers
  return [layers[0]!, layers[layers.length - 1]!]
}
