/**
 * Paging for the binder view: the set's cards in catalog order, nine pockets
 * (3×3) to a page. Desktop shows a spread of two pages (left = even page
 * index, right = odd), phones one page. Pages are 0-based here; the dock and
 * the address bar show them 1-based.
 */

export const POCKETS_PER_PAGE = 9

/** Pages visible at once: a spread of two on desktop, one on a phone. */
export function pagesPerView(isMobile: boolean): number {
  return isMobile ? 1 : 2
}

/** Number of pages for `cardCount` cards (an empty set still has one, empty page). */
export function pageCount(cardCount: number): number {
  return Math.max(1, Math.ceil(cardCount / POCKETS_PER_PAGE))
}

/** The first page of the view holding `page`, clamped to the binder. */
export function viewStart(page: number, cardCount: number, isMobile: boolean): number {
  const last = pageCount(cardCount) - 1
  const p = Math.min(Math.max(0, Math.floor(page) || 0), last)
  return p - (p % pagesPerView(isMobile))
}

/** The ids in the pockets of one page (fewer than nine on the last page). */
export function pageIds(ids: readonly string[], page: number): string[] {
  if (page < 0) return []
  return ids.slice(page * POCKETS_PER_PAGE, (page + 1) * POCKETS_PER_PAGE)
}

/** The ids on the pages of the view starting at `start`, in reading order (left page first). */
export function viewIds(ids: readonly string[], start: number, isMobile: boolean): string[] {
  const s = viewStart(start, ids.length, isMobile)
  return ids.slice(s * POCKETS_PER_PAGE, (s + pagesPerView(isMobile)) * POCKETS_PER_PAGE)
}

/** The page holding card `id`, or -1 when the binder doesn't have it. */
export function pageOf(ids: readonly string[], id: string): number {
  const i = ids.indexOf(id)
  return i < 0 ? -1 : Math.floor(i / POCKETS_PER_PAGE)
}

/** The view start one turn back (-1) or on (1) from `start`, clamped at the ends. */
export function stepView(start: number, dir: number, cardCount: number, isMobile: boolean): number {
  const per = pagesPerView(isMobile)
  const s = viewStart(start, cardCount, isMobile)
  return viewStart(s + Math.sign(dir) * per, cardCount, isMobile)
}

/**
 * Ids worth having thumbnails for: the current view, then the next and the
 * previous one (in that order, so the visible pockets load first).
 */
export function preloadIds(ids: readonly string[], start: number, isMobile: boolean): string[] {
  const s = viewStart(start, ids.length, isMobile)
  const views = [s, stepView(s, 1, ids.length, isMobile), stepView(s, -1, ids.length, isMobile)]
  const out: string[] = []
  for (const v of new Set(views)) out.push(...viewIds(ids, v, isMobile))
  return out
}

/** "Page 3 of 23", or for a desktop spread "Pages 3–4 of 23". */
export function viewLabel(start: number, cardCount: number, isMobile: boolean): string {
  const total = pageCount(cardCount)
  const s = viewStart(start, cardCount, isMobile)
  const last = Math.min(s + pagesPerView(isMobile), total)
  return last - s > 1 ? `Pages ${s + 1}–${last} of ${total}` : `Page ${s + 1} of ${total}`
}
