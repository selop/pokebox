import mewPack from '@/assets/MEW-booster-pack.webp'
import prePack from '@/assets/PRE-booster-pack.webp'
import pafPack from '@/assets/PAF-booster-pack.webp'
import tefPack from '@/assets/TEF-booster-pack.webp'
import driPack from '@/assets/DRI-booster-pack.webp'
import ascPack from '@/assets/ASC-booster-pack.webp'
import celPack from '@/assets/30C-booster-pack.webp'
import megPack from '@/assets/MEG-booster-pack.webp'
import pflPack from '@/assets/PFL-booster-pack.webp'

/** Booster pack art per set id: worn by the set picker's packs and the pack standing in the box. */
export const PACK_IMAGES: Record<string, string> = {
  'sv3-5_en': mewPack,
  'sv8-5_en': prePack,
  'sv4-5_en': pafPack,
  sv5_en: tefPack,
  sv10_en: driPack,
  'me2-5_en': ascPack,
  'me5-5_en': celPack,
  me1_en: megPack,
  me2_en: pflPack,
}
