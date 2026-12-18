import { ExternalLinkIcon, RefreshCwIcon, SparklesIcon, WandSparklesIcon } from '@lucide/solid'
import { For, Show, createMemo } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { Input } from '@/components/ui/input.solid.tsx'
import {
  actionRef,
  api,
  cn,
  Conversation,
  defineWebExtension,
  Dock,
  docRef,
  Header,
  ROOT,
  StatusLine,
  useAction,
  useDocOf,
  useExtensionUiState,
} from '@/sdk/solid'

type Sample = { setId: string; number: string; name: string; image: string | null }
type Row = {
  key: string
  rarity: string
  foilType: string
  foilMask: string
  tags: string[]
  variant: string | null
  shader: string | null
  count: number
  sets: string[]
  samples: Sample[]
}
type Effect = { status?: string; note?: string; reference?: string }
type Coverage = {
  sets: { id: string; label: string }[]
  controls: string[]
  rows: Row[]
  effects: Record<string, Effect>
}

/** `{ refresh? }` → every combination with its shader, cached until the set JSONs or the mapping change. */
const CoverageAction = actionRef<{ refresh?: boolean } | null, Coverage>('holo-lab', 'coverage')
/** `{ key, status?, reference? }` → writes docs/holo-effects.json. */
const SetEffectAction = actionRef<{ key: string; status?: string; reference?: string }, null>(
  'holo-lab',
  'setEffect',
)
/** Whether `bun dev` answers, and where. */
const DevAction = actionRef<null, { url: string; up: boolean }>('holo-lab', 'devServer')
/** Standing agents by name (the subagents extension's document): @ultimate's conversation. */
const StandingDoc = docRef<Record<string, number>>('ultimate.standing-agents')

/** What the row shows: the reviewed status, else what the code says. */
type Status = 'missing' | 'no controls' | 'in progress' | 'done' | 'skipped' | 'ok' | 'unreviewed'
function statusOf(row: Row, coverage: Coverage): Status {
  const reviewed = coverage.effects[row.key]?.status
  if (reviewed === 'in-progress') return 'in progress'
  if (reviewed === 'done') return 'done'
  if (!row.shader) return 'skipped'
  if (reviewed === 'missing') return 'missing'
  if (!coverage.controls.includes(row.shader)) return 'no controls'
  return reviewed === 'ok' ? 'ok' : 'unreviewed'
}
const tone: Record<Status, string> = {
  missing: 'text-warning',
  'no controls': 'text-warning',
  skipped: 'text-error',
  unreviewed: 'text-muted-foreground',
  'in progress': 'text-brand',
  done: 'text-success',
  ok: 'text-muted-foreground/60',
}
/** Work first: what needs a shader, then what is under way, then the rest. */
const rank: Record<Status, number> = {
  skipped: 0,
  missing: 1,
  'no controls': 2,
  unreviewed: 3,
  'in progress': 4,
  done: 5,
  ok: 6,
}

const label = (row: Row) =>
  [row.rarity, row.foilType, row.foilMask, ...row.tags, row.variant].filter(Boolean).join(' · ')
const appLink = (base: string, sample: Sample) =>
  `${base}?set=${sample.setId}&card=${sample.number}&view=single&tune=foil`
const httpUrl = (value: string | undefined) => (value && /^https?:\/\//.test(value) ? value : null)

function brief(row: Row, coverage: Coverage) {
  const effect = coverage.effects[row.key]
  const cards = row.samples.map((s) => `${s.setId} #${s.number} ${s.name}`).join('; ')
  return [
    `Holo lab: please start a coordinator branch to build a dedicated holo shader in pokebox for ${label(row)}.`,
    `Today ${row.count} cards (sets ${row.sets.join(', ')}) borrow \`${row.shader ?? 'nothing (skipped)'}\`.`,
    effect?.note ? `What's wrong: ${effect.note}` : '',
    `Sample cards: ${cards}. Open one with ?set=<set>&card=<number>&view=single&tune=foil.`,
    effect?.reference ? `Reference photo/video of the real card: ${effect.reference}` : '',
    'Follow the CLAUDE.md shader checklist: the .frag using common/ includes, a mapHoloType branch (and the CLAUDE.md selection table),',
    'SHADER_UNIFORM_REGISTRY, defaults.ts, AppConfig types, the buildCard.ts import, a ShaderControlsPanel section, both shader tests, a mapHoloType unit test.',
    `Realism: lit like the box, no blown-out glare. Set its status in docs/holo-effects.json (key \`${row.key}\`) to done when it lands.`,
    'The user approves visual work only after trying a running preview.',
  ]
    .filter(Boolean)
    .join('\n')
}

function Detail(props: { row: Row; coverage: Coverage; refetch: () => void }) {
  const dev = useAction(DevAction, null)
  const standing = useDocOf(() => ROOT, StandingDoc)
  const effect = () => props.coverage.effects[props.row.key] ?? {}
  const status = () => statusOf(props.row, props.coverage)
  const reference = () => httpUrl(effect().reference)
  const save = (change: { status?: string; reference?: string }) =>
    api.action(SetEffectAction, { key: props.row.key, ...change }).then(props.refetch)
  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-start gap-3">
        <div class="min-w-0">
          <h1 class="text-[0.9375rem] font-medium">{label(props.row)}</h1>
          <p class="font-mono text-[0.75rem] text-muted-foreground">
            {props.row.shader ?? 'no shader (skipped)'} · {props.row.count} cards ·{' '}
            {props.row.sets.join(', ')} · <span class={tone[status()]}>{status()}</span>
          </p>
        </div>
        <div class="ml-auto flex gap-2">
          <Show when={status() !== 'in progress' && status() !== 'done'}>
            <Button
              aria-label={`Build shader for ${label(props.row)}`}
              disabled={!standing()?.ultimate}
              onClick={async () => {
                await api.submit(
                  brief(props.row, props.coverage),
                  'followUp',
                  standing()!.ultimate as never,
                )
                await save({ status: 'in-progress' })
              }}
              size="sm"
              variant="outline"
            >
              <WandSparklesIcon />
              Build shader
            </Button>
          </Show>
          <Show when={status() === 'in progress'}>
            <Button onClick={() => save({ status: 'done' })} size="sm" variant="outline">
              Mark done
            </Button>
          </Show>
        </div>
      </div>
      <Show when={effect().note}>
        <p class="text-[0.8125rem] text-foreground/85">{effect().note}</p>
      </Show>
      <div class="flex flex-wrap gap-3">
        <Show when={reference()}>
          {(url) => (
            <figure class="w-44">
              <a href={url()} rel="noreferrer" target="_blank">
                <img
                  alt="Reference of the real card"
                  class="aspect-[5/7] w-full rounded-md border border-brand/60 object-cover"
                  src={url()}
                />
              </a>
              <figcaption class="mt-1 font-mono text-[0.6875rem] text-brand">reference</figcaption>
            </figure>
          )}
        </Show>
        <For each={props.row.samples} keyed={(s) => `${s.setId}#${s.number}`}>
          {(sample) => (
            <figure class="w-44">
              <Show
                when={sample().image}
                fallback={
                  <div class="aspect-[5/7] w-full rounded-md border border-border/70 bg-muted" />
                }
              >
                {(src) => (
                  <img
                    alt={sample().name}
                    class="aspect-[5/7] w-full rounded-md border border-border/70 object-cover"
                    loading="lazy"
                    src={src()}
                  />
                )}
              </Show>
              <figcaption class="mt-1 flex items-center gap-1 font-mono text-[0.6875rem] text-muted-foreground">
                <span class="truncate">
                  {sample().setId} #{sample().number} {sample().name}
                </span>
                <Show when={dev.data()?.up}>
                  <a
                    aria-label={`Open ${sample().name} (${sample().setId} #${sample().number}) in the app`}
                    class="ml-auto shrink-0 text-brand hover:underline"
                    href={appLink(dev.data()!.url, sample())}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <ExternalLinkIcon class="size-3.5" />
                  </a>
                </Show>
              </figcaption>
            </figure>
          )}
        </For>
      </div>
      <Show when={dev.data() && !dev.data()!.up}>
        <p class="font-mono text-[0.75rem] text-muted-foreground">
          Start <code>bun dev</code> to open these cards in the app (on {dev.data()!.url}).{' '}
          <Button
            class="inline h-auto p-0 font-mono text-[0.75rem]"
            onClick={() => dev.refetch()}
            variant="link"
          >
            Check again
          </Button>
        </p>
      </Show>
      <label class="flex max-w-xl flex-col gap-1">
        <span class="font-mono text-[0.6875rem] text-muted-foreground">
          Reference photo or video URL
        </span>
        <Input
          onChange={(event) => {
            const value = event.currentTarget.value.trim()
            if (value !== (effect().reference ?? '')) void save({ reference: value })
          }}
          placeholder="https://…"
          value={effect().reference ?? ''}
        />
      </label>
    </div>
  )
}

function HoloLab() {
  const coverage = useAction(CoverageAction, null)
  const [selected, setSelected] = useExtensionUiState<string | null>('selected', null)
  const rows = createMemo(() => {
    const data = coverage.data()
    if (!data) return []
    return data.rows
      .map((row) => ({ row, status: statusOf(row, data) }))
      .sort((a, b) => rank[a.status] - rank[b.status] || b.row.count - a.row.count)
  })
  const current = () => {
    const list = rows()
    return (list.find((r) => r.row.key === selected()) ?? list[0])?.row
  }
  const open = () => rows().filter((r) => rank[r.status] <= 2).length
  return (
    <>
      <Header />
      <div class="flex min-h-0 flex-1">
        <nav class="flex w-[26rem] shrink-0 flex-col border-r border-border/70 bg-sidebar">
          <div class="flex items-center gap-2 px-3 py-2">
            <span class="font-mono text-[0.75rem] text-muted-foreground">
              {coverage.data() ? `${rows().length} combinations · ${open()} need work` : 'loading…'}
            </span>
            <Button
              aria-label="Refresh coverage"
              class="ml-auto"
              onClick={() =>
                api.action(CoverageAction, { refresh: true }).then(() => coverage.refetch())
              }
              size="icon-xs"
              variant="ghost"
            >
              <RefreshCwIcon />
            </Button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto pb-2">
            <For each={rows()} keyed={(r) => r.row.key}>
              {(item) => (
                <Button
                  aria-label={`Show ${label(item().row)}`}
                  class={cn(
                    'grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-2 px-3 py-1.5 text-left font-normal hover:bg-accent/60',
                    item().row.key === current()?.key && 'bg-accent',
                  )}
                  onClick={() => setSelected(item().row.key)}
                  size={null}
                  variant={null}
                >
                  <span class="truncate text-[0.8125rem]">{label(item().row)}</span>
                  <span class="text-right font-mono text-[0.75rem] text-muted-foreground">
                    {item().row.count}
                  </span>
                  <span class="truncate font-mono text-[0.6875rem] text-muted-foreground">
                    {item().row.shader ?? '—'}
                  </span>
                  <span class={cn('text-right font-mono text-[0.6875rem]', tone[item().status])}>
                    {item().status}
                  </span>
                </Button>
              )}
            </For>
          </div>
        </nav>
        <main class="min-w-0 flex-1 overflow-y-auto px-6 py-5">
          <Show when={coverage.error()}>
            {(error) => (
              <p class="font-mono text-[0.75rem] text-error">
                {String(error().message ?? error())}
              </p>
            )}
          </Show>
          <Show keyed when={current()}>
            {(row) => (
              <Detail coverage={coverage.data()!} refetch={() => coverage.refetch()} row={row} />
            )}
          </Show>
        </main>
        <Dock>
          <Conversation variant="dock" />
        </Dock>
      </div>
      <StatusLine />
    </>
  )
}

export default defineWebExtension({
  surfaces: [
    {
      id: 'holo-lab',
      title: 'Holo lab',
      icon: SparklesIcon,
      description: 'Which holo effects are missing, with sample cards; hand one to a branch',
      component: HoloLab,
    },
  ],
})
