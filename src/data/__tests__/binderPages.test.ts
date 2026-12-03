import { describe, it, expect } from 'vitest'
import {
  pageCount,
  pageIds,
  pageOf,
  preloadIds,
  stepView,
  viewIds,
  viewLabel,
  viewStart,
} from '@/data/binderPages'

// 207 cards, like sv3-5_en: 23 pages, the last one holding all nine
const ids = Array.from({ length: 207 }, (_, i) => String(i + 1).padStart(3, '0'))
// 40 cards: 5 pages, the last one holding four
const short = ids.slice(0, 40)

describe('binder pages', () => {
  it('counts pages, at least one', () => {
    expect(pageCount(207)).toBe(23)
    expect(pageCount(40)).toBe(5)
    expect(pageCount(9)).toBe(1)
    expect(pageCount(0)).toBe(1)
  })

  it('lists the cards of a page in order, fewer on the last one', () => {
    expect(pageIds(ids, 0)).toEqual(ids.slice(0, 9))
    expect(pageIds(ids, 2)).toEqual(ids.slice(18, 27))
    expect(pageIds(short, 4)).toEqual(['037', '038', '039', '040'])
    expect(pageIds(short, 5)).toEqual([])
  })

  it('aligns desktop views to spreads and clamps to the binder', () => {
    expect(viewStart(3, 207, false)).toBe(2)
    expect(viewStart(3, 207, true)).toBe(3)
    expect(viewStart(99, 207, false)).toBe(22)
    expect(viewStart(99, 40, false)).toBe(4)
    expect(viewStart(-1, 40, true)).toBe(0)
    expect(viewStart(Number.NaN, 40, true)).toBe(0)
  })

  it('shows 18 cards on a desktop spread and 9 on a phone page', () => {
    expect(viewIds(ids, 2, false)).toEqual(ids.slice(18, 36))
    expect(viewIds(ids, 3, false)).toEqual(ids.slice(18, 36))
    expect(viewIds(ids, 3, true)).toEqual(ids.slice(27, 36))
    expect(viewIds(short, 4, false)).toEqual(['037', '038', '039', '040'])
  })

  it('finds the page holding a card', () => {
    expect(pageOf(ids, '001')).toBe(0)
    expect(pageOf(ids, '009')).toBe(0)
    expect(pageOf(ids, '010')).toBe(1)
    expect(pageOf(ids, '207')).toBe(22)
    expect(pageOf(ids, 'nope')).toBe(-1)
  })

  it('turns a spread on desktop and a page on a phone, without wrapping', () => {
    expect(stepView(0, 1, 207, false)).toBe(2)
    expect(stepView(2, -1, 207, false)).toBe(0)
    expect(stepView(0, -1, 207, false)).toBe(0)
    expect(stepView(22, 1, 207, false)).toBe(22)
    expect(stepView(20, 1, 207, false)).toBe(22)
    expect(stepView(0, 1, 207, true)).toBe(1)
    expect(stepView(22, 1, 207, true)).toBe(22)
  })

  it('preloads the current view and its neighbours, never more', () => {
    // Visible pockets first, then the next view, then the previous one
    expect(preloadIds(ids, 0, false)).toEqual(ids.slice(0, 36))
    expect(preloadIds(ids, 4, false)).toEqual([
      ...ids.slice(36, 54),
      ...ids.slice(54, 72),
      ...ids.slice(18, 36),
    ])
    expect(preloadIds(ids, 22, false)).toEqual([...ids.slice(198, 207), ...ids.slice(180, 198)])
    expect(preloadIds(ids, 5, true)).toEqual([
      ...ids.slice(45, 54),
      ...ids.slice(54, 63),
      ...ids.slice(36, 45),
    ])
    expect(preloadIds(ids, 4, false).length).toBeLessThanOrEqual(54)
  })

  it('labels the view', () => {
    expect(viewLabel(2, 207, false)).toBe('Pages 3–4 of 23')
    expect(viewLabel(22, 207, false)).toBe('Page 23 of 23')
    expect(viewLabel(2, 207, true)).toBe('Page 3 of 23')
    expect(viewLabel(0, 0, false)).toBe('Page 1 of 1')
  })
})
