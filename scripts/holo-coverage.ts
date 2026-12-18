/**
 * Print every foil combination of every registered set as JSON: the shader
 * mapHoloType gives it, how many cards, sample cards, and which shaders have
 * Tune controls. The holo lab (.ultimate/extensions/holo-lab) runs this.
 *
 *   node_modules/.bin/vite-node scripts/holo-coverage.ts
 */
import { readFileSync } from 'node:fs'
import { SET_REGISTRY } from '@/data/cardCatalog'
import { holoCoverage } from '@/data/holoCoverage'
import { SHADER_UNIFORM_REGISTRY } from '@/data/shaderRegistry'

const sets = SET_REGISTRY.map((set) => ({
  set,
  cards: JSON.parse(readFileSync(`public/${set.jsonFile}`, 'utf8')),
}))

process.stdout.write(
  JSON.stringify({
    sets: SET_REGISTRY.map(({ id, label }) => ({ id, label })),
    controls: Object.keys(SHADER_UNIFORM_REGISTRY),
    rows: holoCoverage(sets),
  }),
)
