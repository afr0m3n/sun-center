import { DateTime, type WeekdayNumbers } from 'luxon'
import type { CivilDayTimeline } from './civilTimeline'
import {
  isEligibleWindow, longerWindow,
  type HorizonWeek, type HorizonWeekDay, type MinimumWindowMinutes, type WeekWindow,
} from './horizonWeek'

export interface AvailabilityFilter {
  mode: 'all-day' | 'custom'
  start: string
  end: string
  /** ISO weekdays of the station's calendar date, Monday = 1. */
  weekdays: readonly WeekdayNumbers[]
}

export const defaultAvailability: AvailabilityFilter = {
  mode: 'all-day', start: '16:00', end: '18:00', weekdays: [1, 2, 3, 4, 5, 6, 7],
}

type AvailabilityDay =
  | Extract<HorizonWeekDay, { available: false }>
  | (Extract<HorizonWeekDay, { available: true }> & {
    selected: boolean
    /** Includes short intersections so the planner can explain the minimum. */
    intersections: WeekWindow[]
    eligibleTotalMs: number
    longestEligible: WeekWindow | null
  })

export interface HorizonAvailability {
  days: AvailabilityDay[]
  best: WeekWindow | null
  error: string | null
}

type Span = [start: number, end: number]
const minute = 60_000
const clock = /^([01]\d|2[0-3]):[0-5]\d$/

function clockMs(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return (hours * 60 + minutes) * minute
}

function clockRanges(filter: AvailabilityFilter, weekdays: ReadonlySet<number>): Span[] | string | null {
  if (filter.mode === 'all-day') {
    // A rollback can briefly return to the previous date. Only an unrestricted
    // week can use the original windows without checking the local date.
    return weekdays.size === 7 ? null : [[0, 1440 * minute]]
  }
  if (!clock.test(filter.start) || !clock.test(filter.end)) return 'Enter both times in HH:mm format.'
  const start = clockMs(filter.start)
  const end = clockMs(filter.end)
  if (start === end) return 'Choose different start and end times or select All day.'
  return start < end ? [[start, end]] : [[0, end], [start, 1440 * minute]]
}

// Probe the real timeline in hourly steps. Bisect a change to the first
// millisecond of the new offset, regardless of the size of the clock jump.
export function* offsetSpans(timeline: CivilDayTimeline) {
  const zone = DateTime.fromJSDate(timeline.start, { zone: timeline.timezone }).zone
  const end = +timeline.end
  let start = +timeline.start
  let offset = zone.offset(start)
  for (let cursor = start; cursor < end; cursor += 60 * minute) {
    let high = Math.min(cursor + 60 * minute, end - 1)
    const nextOffset = zone.offset(high)
    if (nextOffset === offset) continue
    let low = cursor
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2)
      if (zone.offset(mid) === offset) low = mid
      else high = mid
    }
    yield { start, end: high, offset }
    start = high
    offset = nextOffset
  }
  yield { start, end, offset }
}

// A wall time can have zero or multiple instants. Project it separately
// under each offset and keep only the part where that offset actually held.
function elapsedRanges(timeline: CivilDayTimeline, date: DateTime, ranges: Span[]) {
  const result: Span[] = []
  for (const span of offsetSpans(timeline)) {
    const midnight = date.toMillis() - Math.round(span.offset * minute)
    for (const [from, to] of ranges) {
      const start = Math.max(span.start, midnight + from)
      const end = Math.min(span.end, midnight + to)
      if (start >= end) continue
      const previous = result.at(-1)
      if (previous && previous[1] === start) previous[1] = end
      else result.push([start, end])
    }
  }
  return result
}

function intersect(windows: WeekWindow[], ranges: Span[]) {
  const result: WeekWindow[] = []
  for (const window of windows) {
    for (const [from, to] of ranges) {
      const start = Math.max(+window.start, from)
      const end = Math.min(+window.end, to)
      if (start < end) result.push({
        date: window.date, start: new Date(start), end: new Date(end), durationMs: end - start,
      })
    }
  }
  return result
}

/** Preserve the original day data. Only continuous intersections compete for best. */
export function getHorizonAvailability(
  week: HorizonWeek,
  filter: AvailabilityFilter = defaultAvailability,
  minimum: MinimumWindowMinutes = 0,
): HorizonAvailability {
  const weekdays = new Set<number>(filter.weekdays)
  const ranges = clockRanges(filter, weekdays)
  const error = typeof ranges === 'string' ? ranges : null
  const days: AvailabilityDay[] = []
  let best: WeekWindow | null = null
  for (const day of week.days) {
    if (!day.available) {
      days.push(day)
      continue
    }
    // Read the local calendar label directly, independent of the browser zone.
    const date = DateTime.fromISO(day.date, { zone: 'utc' })
    const selected = weekdays.has(date.weekday)
    let intersections: WeekWindow[] = []
    if (selected && typeof ranges !== 'string' && day.windows.length) {
      intersections = ranges === null ? day.windows : intersect(day.windows, elapsedRanges(day.timeline, date, ranges))
    }
    const eligible = intersections.filter(window => isEligibleWindow(window, minimum))
    const eligibleTotalMs = eligible.reduce((sum, window) => sum + window.durationMs, 0)
    const longestEligible = eligible.reduce<WeekWindow | null>(longerWindow, null)
    if (longestEligible) best = longerWindow(best, longestEligible)
    days.push({ ...day, selected, intersections, eligibleTotalMs, longestEligible })
  }
  return { days, best, error }
}
