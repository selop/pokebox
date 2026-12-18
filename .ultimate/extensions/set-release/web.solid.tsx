import { PackageIcon, RefreshCw } from '@lucide/solid'
import { For, Show, createSignal } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { api, cn, defineWebExtension, formatAgo, keepLast, useAction, useNow } from '@/sdk/solid'
import type { Candidate } from './parse.ts'
import { RefreshAction, StatusAction } from './refs.ts'
import type { SetRow, Status } from './refs.ts'

type Tone = 'ok' | 'bad' | 'warn' | 'none' | 'unknown'

const toneClass: Record<Tone, string> = {
  ok: 'text-success',
  bad: 'text-error',
  warn: 'text-warning',
  none: 'text-muted-foreground/50',
  unknown: 'text-muted-foreground/50',
}

type Cell = { tone: Tone; text: string; title: string }

const cell = (tone: Tone, text: string, title: string): Cell => ({ tone, text, title })

/** The release steps, in the order the add-set skill walks them. */
const columns: { name: string; title: string; check: (row: SetRow) => Cell }[] = [
  {
    name: 'json',
    title: 'The set JSON from malie in public/<id>/',
    check: (row) =>
      !row.json
        ? cell('bad', '✗', 'No set JSON in public/')
        : row.jsonChanged
          ? cell('none', '↻', `${row.json.cards} foil cards; malie's export differs from this JSON (newer data, or an older export)`)
          : cell('ok', '✓', `${row.json.cards} foil cards`),
  },
  {
    name: 'assets',
    title: 'Fronts and holo masks (.webp) against the foil cards in the JSON',
    check: (row) => {
      const want = row.json?.cards ?? 0
      const have = Math.min(row.local.fronts, row.local.masks)
      const text = have >= want ? String(row.local.fronts) : `${have}/${want}`
      const title = `${row.local.fronts} fronts, ${row.local.masks} holo masks, ${row.local.etches} etch foils for ${want} foil cards`
      if (!want) return cell('none', '–', 'No JSON to count against')
      return cell(have >= want ? 'ok' : have ? 'warn' : 'bad', text, title)
    },
  },
  {
    name: 'code',
    title: 'SET_REGISTRY, ROOMS (room and binder), PACK_IMAGES and the .gitignore line',
    check: (row) => {
      const missing = [
        !row.registered && 'SET_REGISTRY',
        !row.room && 'ROOMS',
        !row.pack && 'PACK_IMAGES',
        !row.ignored && '.gitignore',
        row.unmapped.length && `mapHoloType (${row.unmapped.join(', ')})`,
      ].filter(Boolean)
      if (!missing.length) return cell('ok', '✓', 'Registered, room and binder, pack art, ignored')
      return cell(row.registered ? 'warn' : 'bad', `${4 - missing.length}/4`, `Missing: ${missing.join(', ')}`)
    },
  },
  {
    name: 'picks',
    title: 'Hand-picked highlights (HIGHLIGHT_PICKS); optional',
    check: (row) =>
      row.picks ? cell('ok', String(row.picks), `${row.picks} hand-picked`) : cell('none', '–', 'The showiest foils play'),
  },
  {
    name: 'box',
    title: 'Shadowbox cards (SHADOWBOX_CARDS, layers in public/<id>/shadowbox/); optional',
    check: (row) =>
      row.shadowbox.length
        ? cell(
            row.local.shadowbox >= row.shadowbox.length ? 'ok' : 'bad',
            row.shadowbox.join(' '),
            `${row.local.shadowbox} of ${row.shadowbox.length} cards have layers locally`,
          )
        : cell('none', '–', 'No shadowbox cards'),
  },
  {
    name: 'server',
    title: 'The same .webp counts on the server (selop@lopatkin.net)',
    check: (row) => {
      if (row.server === undefined) return cell('unknown', '?', 'Server not checked')
      if (row.server === null) return cell('bad', '✗', 'No folder on the server')
      const short = (['fronts', 'masks', 'etches', 'shadowbox'] as const).filter(
        (k) => row.server![k] < row.local[k],
      )
      return short.length
        ? cell('bad', '≠', `Server has fewer ${short.join(', ')} than local`)
        : cell('ok', '✓', `${row.server.fronts} fronts, ${row.server.masks} masks, ${row.server.etches} etches`)
    },
  },
]

/** Hands a set to a new branch of @ultimate that follows the add-set skill. */
function handOff(id: string, what: string) {
  return api.submit(
    `Release the Pokebox set ${id} following the add-set skill (.ultimate/skills/add-set/SKILL.md): ${what}. Start a branch for it.`,
    'followUp',
  )
}

function Header(props: { status?: Status; refreshing: boolean; onRefresh: () => void }) {
  const now = useNow(30_000)
  const remote = () => props.status?.remote
  const live = () => {
    const r = remote()
    if (!r?.live || !r.main) return cell('unknown', 'live ?', r?.serverError ?? r?.mainError ?? 'Not checked')
    return r.main.startsWith(r.live)
      ? cell('ok', `live ${r.live.slice(0, 7)} = main`, 'The running container is origin/main')
      : cell('warn', `live ${r.live.slice(0, 7)} ≠ ${r.main.slice(0, 7)}`, `Live runs ${r.live.slice(0, 7)}, main is ${r.main.slice(0, 7)}: redeploy in Portainer with "Re-pull image" on`)
  }
  const ci = () => {
    const c = remote()?.ci
    if (!c) return cell('unknown', 'CI ?', remote()?.ciError ?? 'Not checked')
    if (c.status !== 'completed') return cell('warn', 'CI running', c.url)
    return cell(c.conclusion === 'success' ? 'ok' : 'bad', c.conclusion === 'success' ? 'CI ✓' : `CI ${c.conclusion}`, `Last image build on main: ${c.headSha.slice(0, 7)} ${c.conclusion} · ${c.url}`)
  }
  return (
    <div class="flex items-center gap-2 px-3 pb-2 section-label">
      Sets
      <span class="ml-auto flex items-center gap-2 whitespace-nowrap font-mono text-[0.6875rem] normal-case tracking-normal">
        <Tag cell={ci()} />
        <Tag cell={live()} />
        <Show when={remote()?.at}>
          {(at) => <span class="text-muted-foreground/70">{formatAgo(at(), now())}</span>}
        </Show>
        <Button
          aria-label="Refresh the server, CI and malie checks"
          class="size-6 text-muted-foreground hover:text-foreground"
          onClick={props.onRefresh}
          size={null}
          variant={null}
        >
          <RefreshCw class={cn('size-3.5', props.refreshing && 'animate-spin')} />
        </Button>
      </span>
    </div>
  )
}

function Tag(props: { cell: Cell }) {
  return (
    <span class={toneClass[props.cell.tone]} title={props.cell.title}>
      {props.cell.text}
    </span>
  )
}

function Problems(props: { status?: Status }) {
  const remote = () => props.status?.remote
  const errors = () =>
    [
      remote()?.serverError && `Server: ${remote()!.serverError}`,
      remote()?.malieError && `malie: ${remote()!.malieError}`,
    ].filter(Boolean) as string[]
  return (
    <For each={errors()}>
      {(error) => <p class="px-3 pb-1 font-mono text-[0.6875rem] text-warning">{error}</p>}
    </For>
  )
}

const grid = 'grid grid-cols-6 gap-1 font-mono text-[0.75rem]'

function Row(props: { row: SetRow }) {
  const cells = () => columns.map((c) => c.check(props.row))
  const open = () =>
    cells()
      .map((c, i) => (['bad', 'warn'].includes(c.tone) && !(i === 0 && props.row.json) ? `${columns[i]!.name} (${c.title})` : ''))
      .filter(Boolean)
  return (
    <div class="border-t border-border/50 px-3 py-1.5">
      <div class="flex items-baseline gap-2">
        <span class="truncate text-[0.8125rem]">{props.row.label ?? 'Not registered'}</span>
        <span class="font-mono text-[0.6875rem] text-muted-foreground">{props.row.id}</span>
        <Show when={open().length}>
          <Button
            aria-label={`Finish ${props.row.id}`}
            class="ml-auto h-6 px-2 text-[0.6875rem]"
            onClick={() => handOff(props.row.id, `it is part done; still open: ${open().join('; ')}`)}
            size="sm"
            variant="outline"
          >
            Finish
          </Button>
        </Show>
      </div>
      <div class={grid}>
        <For each={cells()}>
          {(c) => (
            <span class={cn('truncate text-center', toneClass[c.tone])} title={c.title}>
              {c.text}
            </span>
          )}
        </For>
      </div>
    </div>
  )
}

function Candidates(props: { list: Candidate[] }) {
  return (
    <Show when={props.list.length}>
      <div class="mt-3 px-3 pb-1 section-label">Not added yet · malie</div>
      <For each={props.list}>
        {(set) => (
          <div class="flex items-center gap-2 px-3 py-1 text-[0.8125rem]">
            <span class="truncate">{set.name || 'Not announced'}</span>
            <span class="font-mono text-[0.6875rem] text-muted-foreground">
              {set.key} · {set.cards} cards
            </span>
            <Show when={set.cards > 0}>
              <Button
                aria-label={`Start ${set.key}_en`}
                class="ml-auto h-6 px-2 text-[0.6875rem]"
                onClick={() =>
                  handOff(
                    `${set.key}_en`,
                    `a new set (${set.name}, ${set.cards} cards), JSON at https://cdn.malie.io/file/malie-io/tcgl/export/${set.path}`,
                  )
                }
                size="sm"
                variant="outline"
              >
                Start
              </Button>
            </Show>
          </div>
        )}
      </For>
    </Show>
  )
}

function SetsPanel() {
  const status = useAction(StatusAction, null, { onError: keepLast })
  const [refreshing, setRefreshing] = createSignal(false)
  const refresh = async () => {
    setRefreshing(true)
    try {
      await api.action(RefreshAction)
      await status.refetch()
    } finally {
      setRefreshing(false)
    }
  }
  return (
    <div class="py-2" data-set-release>
      <Header onRefresh={refresh} refreshing={refreshing() || status.loading()} status={status.data()} />
      <Problems status={status.data()} />
      <Show
        when={status.data()}
        fallback={<p class="px-3 text-[0.8125rem] text-muted-foreground">{status.error()?.message ?? 'Checking…'}</p>}
      >
        {(data) => (
          <>
            <div class={cn(grid, 'px-3 pb-1 font-sans text-[0.6875rem] text-muted-foreground')}>
              <For each={columns}>
                {(c) => (
                  <span class="text-center" title={c.title}>
                    {c.name}
                  </span>
                )}
              </For>
            </div>
            <For each={data().rows} keyed={(row) => row.id}>
              {(row) => <Row row={row()} />}
            </For>
            <Candidates list={data().candidates} />
            <Steps />
          </>
        )}
      </Show>
    </div>
  )
}

/** What no check can prove; the skill walks them. */
function Steps() {
  return (
    <p class="mt-3 px-3 text-[0.6875rem] text-muted-foreground">
      Not checked here: pack art has a transparent surround, room colours come from the pack, the set looks right in{' '}
      <code>bun dev</code>, and the Portainer redeploy is yours.
    </p>
  )
}

export default defineWebExtension({
  panels: [{ id: 'set-release', title: 'Sets', icon: PackageIcon, component: SetsPanel }],
  commands: [
    {
      id: 'set-release.open',
      title: 'Show set release status',
      run: (context) => context.openPanel('set-release'),
    },
  ],
})
