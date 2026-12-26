import { DateTime } from 'luxon'
import type { CivilDayTimeline } from './civilTimeline'
import { createHorizonProfile, getHorizonDay, type HorizonProfile, type SunWindow } from './horizon'
import { offsetSpans } from './horizonAvailability'
import { isAvailableDate } from './horizonWeek'
import { getSunPosition } from './sunPosition'
import type { Location } from './types'

interface Totals {
  directMs: number
  shadedMs: number
}

interface ClockSpan {
  start: number
  end: number
  offset: number
  /** UTC origin for projecting clock readings, not necessarily a real local midnight. */
  originMs: number
}

export type HorizonYearDay =
  | { date: string, available: false }
  | (Totals & {
    date: string
    available: true
    timeline: CivilDayTimeline
    spans: ClockSpan[]
    windows: SunWindow[]
    daylight: SunWindow[]
  })

export interface HorizonYear extends Totals {
  year: number
  timezone: string
  days: HorizonYearDay[]
  months: (Totals & { month: number, availableDays: number })[]
}

export interface HorizonOccurrence {
  instant: Date
  offsetMinutes: number
  state: 'direct' | 'shaded' | 'night'
}

const flat = createHorizonProfile([])
const minuteMs = 60_000
export const defaultHorizonTime = '18:00'

/** Advance labels independently of local gaps, including a skipped calendar date. */
export function horizonYearDates(year: number) {
  const first = DateTime.utc(year, 1, 1)
  if (!Number.isInteger(year) || !first.isValid) throw new Error(`Invalid year: ${year}`)
  return Array.from({ length: first.daysInYear }, (_, i) => first.plus({ days: i }).toISODate()!)
}

function dayWindows(location: Location, date: string, profile: HorizonProfile) {
  if (!profile.points.length) {
    const day = getHorizonDay(location, date, profile)
    return { ...day, daylight: day.windows }
  }

  // The daily model exposes only a duration for shade. Replay its zero-horizon
  // calculation with the same samples (including bisections and point contacts).
  // Keep the cache local to one day and out of the worker result.
  const positions = new Map<number, ReturnType<typeof getSunPosition>>()
  function positionAt(site: Location, instant: Date) {
    const cached = positions.get(+instant)
    if (cached) return cached
    const position = getSunPosition(site, instant)
    positions.set(+instant, position)
    return position
  }
  const day = getHorizonDay(location, date, profile, positionAt)
  const daylight = getHorizonDay(location, date, flat, positionAt).windows
  return { ...day, daylight }
}

function durationMs(windows: SunWindow[]) {
  return windows.reduce((sum, window) => sum + (+window.end - +window.start), 0)
}

export function getHorizonYearDay(location: Location, date: string, profile: HorizonProfile): HorizonYearDay {
  if (!isAvailableDate(date, location.timezone)) return { date, available: false }
  const { timeline, windows, daylight } = dayWindows(location, date, profile)
  const label = DateTime.fromISO(date, { zone: 'utc' }).toMillis()
  const spans = Array.from(offsetSpans(timeline), span => ({
    ...span, originMs: label - Math.round(span.offset * minuteMs),
  }))
  const directMs = durationMs(windows)
  return {
    date, available: true, timeline, spans, windows, daylight,
    directMs, shadedMs: durationMs(daylight) - directMs,
  }
}

/** Synchronous worker entry point. All returned data supports structured cloning. */
export function getHorizonYear(
  location: Location,
  year: number,
  profile: HorizonProfile,
  onDay?: (day: HorizonYearDay, completed: number, total: number) => void,
): HorizonYear {
  if (!DateTime.fromMillis(0, { zone: location.timezone }).isValid) throw new Error('Invalid station time zone.')
  const dates = horizonYearDates(year)
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1, availableDays: 0, directMs: 0, shadedMs: 0,
  }))
  const days = dates.map((date, index) => {
    const day = getHorizonYearDay(location, date, profile)
    if (day.available) {
      const month = months[Number(date.slice(-5, -3)) - 1]
      month.availableDays++
      month.directMs += day.directMs
      month.shadedMs += day.shadedMs
    }
    onDay?.(day, index + 1, dates.length)
    return day
  })
  return {
    year, timezone: location.timezone, days, months,
    directMs: months.reduce((sum, month) => sum + month.directMs, 0),
    shadedMs: months.reduce((sum, month) => sum + month.shadedMs, 0),
  }
}

function contains(windows: SunWindow[], ms: number) {
  return windows.some(window => +window.start <= ms && ms < +window.end)
}

/** Empty for gaps. Repeated readings are returned in elapsed order within the
 * daily model's timeline, never extrapolated across a date boundary. */
export function horizonOccurrences(day: HorizonYearDay, time: string): HorizonOccurrence[] {
  if (!day.available || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return []
  const [hours, minutes] = time.split(':').map(Number)
  const clockMs = (60 * hours + minutes) * minuteMs
  const result: HorizonOccurrence[] = []
  for (const span of day.spans) {
    const ms = span.originMs + clockMs
    if (ms < span.start || ms >= span.end) continue
    result.push({
      instant: new Date(ms), offsetMinutes: span.offset,
      state: contains(day.windows, ms) ? 'direct' : contains(day.daylight, ms) ? 'shaded' : 'night',
    })
  }
  return result
}

/** Count matching calendar rows, even if both occurrences have sun. */
export function directSunAtTime(days: readonly HorizonYearDay[], time = defaultHorizonTime) {
  const matches = days.filter(day => horizonOccurrences(day, time).some(item => item.state === 'direct'))
  return { first: matches[0]?.date ?? null, last: matches.at(-1)?.date ?? null, count: matches.length }
}
