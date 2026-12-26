import { DateTime, type WeekdayNumbers } from 'luxon'
import { horizonOccurrences, type HorizonOccurrence, type HorizonYear, type HorizonYearDay } from './horizonYear'

export const scheduleDurations = [15, 30, 45, 60, 90, 120] as const

export interface ScheduleFilter {
  from: string
  to: string
  /** ISO weekdays of the station's date label, Monday = 1. */
  weekdays: readonly WeekdayNumbers[]
  earliest: string
  latest: string
  durationMinutes: typeof scheduleDurations[number]
}

export function defaultScheduleFilter(year: number): ScheduleFilter {
  const label = String(year).padStart(4, '0')
  return {
    from: label + '-01-01', to: label + '-12-31', weekdays: [6, 7],
    earliest: '08:00', latest: '12:00', durationMinutes: 45,
  }
}

export interface ScheduleOccurrence extends HorizonOccurrence {
  outcome: 'match' | 'night' | 'shaded' | 'short-window' | 'past-day'
  /** Uninterrupted elapsed sun from this instant, capped at the requested duration. */
  achievedMs: number
}

export interface ScheduleDay {
  date: string
  outcome: ScheduleOccurrence['outcome'] | 'unavailable-date' | 'missing-time'
  achievedMs: number
  occurrences: ScheduleOccurrence[]
  /** Earliest success, otherwise the longest attempt. Null only without a real instant. */
  preferred: ScheduleOccurrence | null
}

interface ScheduleTotals {
  selected: number
  unavailable: number
  matches: number
}

export interface ScheduleCandidate extends ScheduleTotals {
  time: string
  days: ScheduleDay[]
  months: (ScheduleTotals & { month: number })[]
}

export interface HorizonSchedule {
  error: string | null
  /** All starts in clock order, including zero scores for comparison. */
  candidates: ScheduleCandidate[]
  /** Positive scores only, ranked by matches then earlier time. */
  top: ScheduleCandidate[]
}

const clock = /^([01]\d|2[0-3]):[0-5]\d$/
const minuteMs = 60_000
const quarterHours = Array.from({ length: 96 }, (_, i) =>
  String(Math.floor(i / 4)).padStart(2, '0') + ':' + ['00', '15', '30', '45'][i % 4])

function validDate(label: string, year: number) {
  const date = DateTime.fromISO(label, { zone: 'utc' })
  return date.year === year && date.toISODate() === label
}

type AvailableDay = Extract<HorizonYearDay, { available: true }>

// Under each offset, only [local midnight, next midnight) belongs to this date.
// Join touching pieces across DST, but stop if the clock returns to yesterday.
function continuousDateEnd(day: AvailableDay, start: number) {
  let end = start
  for (const span of day.spans) {
    if (span.end <= end) continue
    if (Math.max(span.start, span.originMs) > end) break
    end = Math.min(span.end, span.originMs + 1440 * minuteMs)
    if (end < span.end) break
  }
  return end
}

function evaluateOccurrence(day: AvailableDay, reading: HorizonOccurrence, durationMs: number): ScheduleOccurrence {
  if (reading.state !== 'direct') return { ...reading, outcome: reading.state, achievedMs: 0 }

  const start = +reading.instant
  // A direct reading is inside exactly one window. Never bridge a gap, even of 1 ms.
  const window = day.windows.find(item => +item.start <= start && start < +item.end)!
  const end = continuousDateEnd(day, start)
  const achievedMs = Math.min(durationMs, +window.end - start, end - start)
  const outcome = achievedMs === durationMs ? 'match' : start + durationMs > end ? 'past-day' : 'short-window'
  return { ...reading, outcome, achievedMs }
}

function evaluateDay(day: HorizonYearDay, time: string, durationMs: number): ScheduleDay {
  const occurrences = day.available
    ? horizonOccurrences(day, time).map(reading => evaluateOccurrence(day, reading, durationMs))
    : []
  // Occurrences are chronological. Strict comparison keeps the first on ties,
  // including when both halves of a repeated hour satisfy the request.
  let preferred: ScheduleOccurrence | null = null
  for (const item of occurrences) {
    if (!preferred || item.achievedMs > preferred.achievedMs) preferred = item
  }
  return {
    date: day.date, occurrences, preferred, achievedMs: preferred?.achievedMs ?? 0,
    outcome: preferred?.outcome ?? (day.available ? 'missing-time' : 'unavailable-date'),
  }
}

function evaluateCandidate(days: HorizonYearDay[], time: string, durationMs: number): ScheduleCandidate {
  const months = new Map<number, ScheduleTotals & { month: number }>()
  const candidate: ScheduleCandidate = {
    time, selected: days.length, matches: 0, unavailable: 0, days: [], months: [],
  }
  for (const day of days) {
    const row = evaluateDay(day, time, durationMs)
    candidate.days.push(row)
    const month = Number(day.date.slice(-5, -3))
    let totals = months.get(month)
    if (!totals) {
      totals = { month, selected: 0, matches: 0, unavailable: 0 }
      months.set(month, totals)
    }
    totals.selected++
    if (row.outcome === 'match') {
      totals.matches++
      candidate.matches++
    } else if (!day.available) {
      totals.unavailable++
      candidate.unavailable++
    }
  }
  candidate.months = Array.from(months.values())
  return candidate
}

function invalid(error: string): HorizonSchedule {
  return { error, candidates: [], top: [] }
}

/** Search only the completed annual model. Skipped dates remain in the denominator. */
export function getHorizonSchedule(year: Pick<HorizonYear, 'year' | 'days'>, filter: ScheduleFilter): HorizonSchedule {
  const { from, to, earliest, latest, weekdays, durationMinutes } = filter
  if (!validDate(from, year.year) || !validDate(to, year.year)) return invalid(`Choose valid dates in ${year.year}.`)
  if (from > to) return invalid('The first date must be on or before the last date.')
  if (!weekdays.length || weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7)) {
    return invalid('Choose at least one valid weekday.')
  }
  if (!clock.test(earliest) || !clock.test(latest)) return invalid('Enter both start times in HH:mm format.')
  if (earliest > latest) return invalid('The latest start must be on or after the earliest start on the same day.')
  if (!scheduleDurations.includes(durationMinutes)) return invalid('Choose a supported duration.')
  const times = quarterHours.filter(time => earliest <= time && time <= latest)
  if (!times.length) return invalid('Include at least one quarter-hour start.')

  // Use UTC only to read the weekday of a calendar label, even for a skipped date.
  const selectedWeekdays = new Set<number>(weekdays)
  const days = year.days.filter(day => from <= day.date && day.date <= to &&
    selectedWeekdays.has(DateTime.fromISO(day.date, { zone: 'utc' }).weekday))
  if (!days.length) return invalid('No dates in this range fall on the selected weekdays.')

  const candidates = times.map(time => evaluateCandidate(days, time, durationMinutes * minuteMs))
  // Stable sort preserves clock order for equal counts.
  const top = candidates.filter(item => item.matches > 0).sort((a, b) => b.matches - a.matches).slice(0, 5)
  return { error: null, candidates, top }
}
