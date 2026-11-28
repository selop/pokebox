/**
 * Remembers the visitor's answer to the head-tracking / motion prompt.
 *
 * - `enabled`: they turned tracking on; start it again on the next visit if
 *   the browser still grants permission without asking.
 * - `dismissed`: they chose "Not now"; don't show the prompt card on load.
 */
export type TrackingPref = 'enabled' | 'dismissed'

const KEY = 'pokebox.trackingPrompt'

export function readTrackingPref(): TrackingPref | null {
  try {
    const v = window.localStorage.getItem(KEY)
    return v === 'enabled' || v === 'dismissed' ? v : null
  } catch {
    // Storage can be blocked (private mode, sandboxed iframes)
    return null
  }
}

export function writeTrackingPref(pref: TrackingPref): void {
  try {
    window.localStorage.setItem(KEY, pref)
  } catch {
    // Ignore: the prompt just shows again next time
  }
}
