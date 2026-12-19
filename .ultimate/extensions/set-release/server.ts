import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineExtension } from '@earendil-works/pi-durable'
import {
  candidates,
  highlightCounts,
  keys,
  knownRarities,
  registry,
  serverProbe,
  setJson,
  shadowboxCards,
} from './parse.ts'
import type { Candidate, Counts } from './parse.ts'
import type { Remote, SetRow, Status } from './refs.ts'

export default defineExtension({ name: 'set-release' })

/** Read only: `ActionContext` comes from the clone, which a project extension can't import. */
type Ctx = {
  host: { projectRoot: string }
  signal: AbortSignal
  exec(command: string, args: string[], options?: { cwd?: string; timeout?: number }): Promise<{ stdout: string }>
}

const SERVER = 'selop@lopatkin.net'
const ASSETS = '/mnt/HC_Volume_102273859/pokebox-assets'
const MALIE = 'https://cdn.malie.io/file/malie-io/tcgl/export/'

// Counts only .webp, which is what the app loads and sync-assets.sh sends; older .png copies stay out.
const PROBE = `cd ${ASSETS} && for d in *_en; do
  c() { find "$d/$1" -name '*.webp' 2>/dev/null | wc -l; }
  echo "$d $(c fronts) $(c holo-masks) $(c etch-foils) $(find "$d/shadowbox" -name manifest.json 2>/dev/null | wc -l)"
done
echo "REV $(docker inspect pokebox --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')"`

/** The slow checks, kept until Refresh: a process-wide cache, so every tab and reload shares one answer. */
let remote: Promise<Remote> | undefined

async function settle<T>(work: () => Promise<T>): Promise<{ value?: T; error?: string }> {
  try {
    return { value: await work() }
  } catch (error) {
    return { error: (error instanceof Error ? error.message : String(error)).split('\n')[0]!.slice(0, 200) }
  }
}

async function checkRemote(ctx: Ctx): Promise<Remote> {
  const [server, main, ci, index] = await Promise.all([
    settle(async () => {
      const { stdout } = await ctx.exec('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', SERVER, PROBE], {
        timeout: 25_000,
      })
      return serverProbe(stdout)
    }),
    settle(async () => (await ctx.exec('git', ['ls-remote', 'origin', 'refs/heads/main'])).stdout.split(/\s/)[0]!),
    settle(async () => {
      const { stdout } = await ctx.exec('gh', [
        'run', 'list', '--branch', 'main', '--limit', '1', '--workflow', 'docker-publish.yml',
        '--json', 'status,conclusion,headSha,url',
      ])
      return (JSON.parse(stdout) as Remote['ci'][])[0]
    }),
    settle(async () => {
      const response = await fetch(`${MALIE}index.json`, { signal: AbortSignal.timeout(10_000) })
      if (!response.ok) throw new Error(`malie index: HTTP ${response.status}`)
      return (await response.json()) as unknown
    }),
  ])
  const all = index.value as { 'en-US'?: Record<string, { hash?: string }> } | undefined
  return {
    at: Date.now(),
    server: server.value?.sets,
    serverError: server.error,
    live: server.value?.revision,
    main: main.value,
    mainError: main.error,
    ci: ci.value,
    ciError: ci.error,
    candidates: index.value ? candidates(index.value) : undefined,
    hashes: Object.fromEntries(Object.entries(all?.['en-US'] ?? {}).map(([key, set]) => [key, set.hash ?? ''])),
    malieError: index.error,
  }
}

const webp = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.webp')).length : 0)
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8')

/** Everything the repo and the local disk say about one set. */
function localRow(
  root: string,
  id: string,
  source: {
    registered?: { label: string; jsonFile: string }
    rooms: string[]
    packs: string[]
    ignored: string
    picks: Record<string, number>
    shadowbox: Record<string, string[]>
    rarities: Set<string>
  },
): Omit<SetRow, 'server' | 'jsonChanged'> {
  const dir = join(root, 'public', id)
  const found = existsSync(dir) ? readdirSync(dir).find((f) => f.endsWith('.json')) : undefined
  const jsonFile = source.registered?.jsonFile ?? (found && `${id}/${found}`)
  let json: SetRow['json']
  if (jsonFile && existsSync(join(root, 'public', jsonFile))) {
    const text = read(root, join('public', jsonFile))
    const parsed = setJson(JSON.parse(text) as Parameters<typeof setJson>[0])
    json = { ...parsed, md5: createHash('md5').update(text).digest('hex') }
  }
  const counts: Counts = {
    fronts: webp(join(dir, 'fronts')),
    masks: webp(join(dir, 'holo-masks')),
    etches: webp(join(dir, 'etch-foils')),
    shadowbox: existsSync(join(dir, 'shadowbox'))
      ? readdirSync(join(dir, 'shadowbox')).filter((c) => existsSync(join(dir, 'shadowbox', c, 'manifest.json'))).length
      : 0,
  }
  const basic = new Set(['COMMON', 'UNCOMMON', 'RARE'])
  return {
    id,
    label: source.registered?.label,
    json,
    local: counts,
    registered: !!source.registered,
    room: source.rooms.includes(id),
    pack: source.packs.includes(id),
    ignored: source.ignored.split('\n').some((line) => line.trim() === `public/${id}/`),
    picks: source.picks[id] ?? 0,
    shadowbox: source.shadowbox[id] ?? [],
    unmapped: (json?.rarities ?? []).filter((r) => !basic.has(r) && !source.rarities.has(r)),
  }
}

function status(root: string, remoteNow?: Remote): Status {
  const catalog = read(root, 'src/data/cardCatalog.ts')
  const sets = registry(catalog)
  const source = {
    rooms: keys(read(root, 'src/data/rooms.ts'), 'export const ROOMS'),
    packs: keys(read(root, 'src/data/packImages.ts'), 'export const PACK_IMAGES'),
    ignored: read(root, '.gitignore'),
    picks: highlightCounts(read(root, 'src/data/highlights.ts')),
    shadowbox: existsSync(join(root, 'src/data/shadowbox.ts'))
      ? shadowboxCards(read(root, 'src/data/shadowbox.ts'))
      : {},
    rarities: knownRarities(catalog),
  }
  // Set folders on disk that aren't registered yet (Phantasmal Flames, me2_en, today) are half-done releases.
  const onDisk = readdirSync(join(root, 'public')).filter((name) => name.endsWith('_en'))
  const ids = [...sets.map((s) => s.id), ...onDisk.filter((id) => !sets.some((s) => s.id === id))]
  const rows = ids.map((id): SetRow => {
    const row = localRow(root, id, { ...source, registered: sets.find((s) => s.id === id) })
    const hash = remoteNow?.hashes?.[id.replace(/_en$/, '')]
    return {
      ...row,
      server: remoteNow?.server?.[id] ?? (remoteNow?.server ? null : undefined),
      jsonChanged: !!(hash && row.json && hash !== row.json.md5),
    }
  })
  const known = new Set(ids.map((id) => id.replace(/_en$/, '')))
  const fresh: Candidate[] = (remoteNow?.candidates ?? []).filter((c) => !known.has(c.key))
  return { rows, candidates: fresh, remote: remoteNow }
}

export const actions = {
  /** Every set's release steps. The first call runs the slow checks (ssh, GitHub, malie); later calls reuse them. */
  async status(_args: unknown, ctx: Ctx): Promise<Status> {
    remote ??= checkRemote(ctx).catch((error) => {
      remote = undefined
      throw error
    })
    return status(ctx.host.projectRoot, await remote)
  },
  /** Runs the slow checks again: the server's counts and live revision, origin/main, CI and malie's index. */
  async refresh(_args: unknown, ctx: Ctx): Promise<Status> {
    remote = checkRemote(ctx)
    return status(ctx.host.projectRoot, await remote)
  },
}
