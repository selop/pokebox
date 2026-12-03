/**
 * Saves the viewer's settings and position in localStorage so a reload
 * brings back the same look, calibration, view and card.
 *
 * Only keys that exist in the current defaults are restored, with the same
 * type, so values from an older build can't break a newer one.
 */

const KEY = 'pokebox.state.v1'

export interface PersistedState {
  config?: unknown
  cardTransform?: unknown
  renderMode?: unknown
  isDimmed?: unknown
  isIdleFloatActive?: unknown
  slideshowHighlights?: unknown
  dustMotes?: unknown
  cardDisplayMode?: unknown
  binderPage?: unknown
  setId?: unknown
  cardId?: unknown
}

export function loadPersistedState(): PersistedState | null {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isRecord(parsed) ? (parsed as PersistedState) : null
  } catch {
    // Blocked storage or corrupt JSON: start fresh
    return null
  }
}

export function savePersistedState(state: PersistedState): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Storage full or blocked: nothing to do
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * Copy values from `source` into `target`, but only for keys `target`
 * already has and only when the types match. Nested objects are merged
 * the same way. Returns `target`.
 */
export function mergeKnown<T extends object>(target: T, source: unknown): T {
  if (!isRecord(source)) return target
  const t = target as Record<string, unknown>
  for (const key of Object.keys(t)) {
    if (!(key in source)) continue
    const current = t[key]
    const incoming = source[key]
    if (isRecord(current)) {
      mergeKnown(current, incoming)
    } else if (
      typeof incoming === typeof current &&
      (typeof incoming !== 'number' || Number.isFinite(incoming))
    ) {
      t[key] = incoming
    }
  }
  return target
}
