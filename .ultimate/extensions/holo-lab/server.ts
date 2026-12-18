import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { defineExtension } from '@earendil-works/pi-durable'

export default defineExtension({ name: 'holo-lab' })

// The clone's server types do not resolve from a project extension, so the context is typed by hand.
type Ctx = {
  host: { projectRoot: string }
  exec(
    command: string,
    args: string[],
    options?: { cwd?: string; timeout?: number },
  ): Promise<{ stdout: string; stderr: string }>
}
type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

/** Where the reviewed status of each combination lives, checked in so every branch sees it. */
const EFFECTS = 'docs/holo-effects.json'
const STATUSES = ['ok', 'missing', 'in-progress', 'done']
/** The files the coverage depends on: when none changed, the last run still holds. */
const INPUTS = [
  'src/data/cardCatalog.ts',
  'src/data/holoCoverage.ts',
  'src/data/shaderRegistry.ts',
  'scripts/holo-coverage.ts',
]
const DEV_URL = 'https://localhost:5173/'

type Effect = { status?: string; note?: string; reference?: string }

let cached: { stamp: string; coverage: Json } | null = null

async function stampOf(root: string, files: string[]) {
  const times = await Promise.all(
    files.map((file) =>
      stat(join(root, file)).then(
        (s) => s.mtimeMs,
        () => 0,
      ),
    ),
  )
  return times.join(',')
}

async function readEffects(root: string): Promise<Record<string, Effect>> {
  const text = await readFile(join(root, EFFECTS), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '{}'
    throw error
  })
  return JSON.parse(text) as Record<string, Effect>
}

export const actions = {
  /**
   * `{ refresh?: true }` → every foil combination of every registered set (the app's own mapHoloType, run by
   * scripts/holo-coverage.ts), the shaders with Tune controls, and the reviewed status of each combination.
   * The run is cached until the set JSONs or the mapping code change.
   */
  async coverage(args: Json, ctx: Ctx) {
    const root = ctx.host.projectRoot
    // The set JSONs: one per public/<set>_en/ folder
    const jsons: string[] = []
    for (const dir of await readdir(join(root, 'public')))
      if (dir.endsWith('_en'))
        for (const file of await readdir(join(root, 'public', dir)).catch(() => []))
          if (file.endsWith('.json')) jsons.push(`public/${dir}/${file}`)
    const stamp = await stampOf(root, [...INPUTS, ...jsons])
    const refresh = (args as { refresh?: boolean } | null)?.refresh === true
    if (refresh || cached?.stamp !== stamp) {
      const { stdout } = await ctx.exec('node_modules/.bin/vite-node', ['scripts/holo-coverage.ts'])
      cached = { stamp, coverage: JSON.parse(stdout) as Json }
    }
    return { ...(cached.coverage as { [key: string]: Json }), effects: await readEffects(root) }
  },

  /** `{ key, status?, reference? }` → records a combination's status or reference photo URL in docs/holo-effects.json. */
  async setEffect(args: Json, ctx: Ctx) {
    const { key, status, reference } = (args ?? {}) as {
      key?: unknown
      status?: unknown
      reference?: unknown
    }
    if (typeof key !== 'string' || !/^[A-Z0-9_|+]+[A-Za-z]*$/.test(key))
      throw new Error('Expected a combination key')
    if (status !== undefined && !STATUSES.includes(status as string))
      throw new Error(`Status must be one of ${STATUSES.join(', ')}`)
    if (reference !== undefined) {
      if (typeof reference !== 'string') throw new Error('Reference must be a URL')
      if (reference && !/^https?:\/\//.test(reference))
        throw new Error('Reference must be an http(s) URL')
    }
    const root = ctx.host.projectRoot
    const effects = await readEffects(root)
    const effect = { ...effects[key] }
    if (status !== undefined) effect.status = status as string
    if (reference !== undefined) {
      if (reference) effect.reference = reference as string
      else delete effect.reference
    }
    effects[key] = effect
    await writeFile(join(root, EFFECTS), `${JSON.stringify(effects, null, 2)}\n`)
    return null
  },

  /** No arguments → whether `bun dev` answers on its usual address, and that address. */
  async devServer(_args: Json, ctx: Ctx) {
    const up = await ctx
      .exec('curl', ['-sk', '-o', '/dev/null', '-m', '2', '-w', '%{http_code}', DEV_URL], {
        timeout: 4000,
      })
      .then(
        ({ stdout }) => stdout.trim() !== '000',
        () => false,
      )
    return { url: DEV_URL, up }
  },
}
