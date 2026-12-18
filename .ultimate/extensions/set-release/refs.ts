/** The Sets panel's data in the browser: each set's release steps and the slow remote checks. Browser-safe. */
import { actionRef } from '@/sdk/solid'
import type { Candidate, Counts } from './parse.ts'

/** One set: a registered one, or a folder in public/ that isn't registered yet. */
export type SetRow = {
  id: string
  label?: string
  /** The set JSON: cards the catalog builds (one per collector number with a foil), the rarities it uses, its md5. */
  json?: { cards: number; rarities: string[]; md5: string }
  /** .webp files in public/<id>/. */
  local: Counts
  registered: boolean
  room: boolean
  pack: boolean
  /** `public/<id>/` is in .gitignore (assets never go into git). */
  ignored: boolean
  /** Hand-picked highlights; without them the showiest foils play. */
  picks: number
  /** Card numbers listed in SHADOWBOX_CARDS. */
  shadowbox: string[]
  /** Rarities in the JSON that mapHoloType doesn't name: those cards would be dropped. */
  unmapped: string[]
  /** The server's .webp counts; null when the server has no folder; undefined when unknown. */
  server?: Counts | null
  /** malie's export hash differs from the local JSON's md5: the set was updated upstream. */
  jsonChanged: boolean
}

export type Remote = {
  at: number
  server?: Record<string, Counts>
  serverError?: string
  /** The org.opencontainers.image.revision of the running pokebox container. */
  live?: string
  main?: string
  mainError?: string
  ci?: { status: string; conclusion: string; headSha: string; url: string }
  ciError?: string
  candidates?: Candidate[]
  hashes?: Record<string, string>
  malieError?: string
}

export type Status = { rows: SetRow[]; candidates: Candidate[]; remote?: Remote }

/** No arguments → every set's steps; the slow checks are cached until refresh. */
export const StatusAction = actionRef<null, Status>('set-release', 'status')
/** No arguments → runs the slow checks again; the status. */
export const RefreshAction = actionRef<null, Status>('set-release', 'refresh')
