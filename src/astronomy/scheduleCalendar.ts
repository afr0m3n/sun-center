import { DateTime } from 'luxon'
import { scheduleDurations, type ScheduleCandidate, type ScheduleDay, type ScheduleFilter } from './horizonSchedule'
import type { SeasonalPlan } from './seasonalSchedule'

export interface CalendarOptions extends Pick<ScheduleFilter, 'from' | 'to' | 'durationMinutes'> {
  timezone: string
}

export type CalendarSkipReason = Exclude<ScheduleDay['outcome'], 'match'>
  | 'ambiguous-time' | 'invalid-instant' | 'duration-mismatch' | 'utc-year-out-of-range'

export interface CalendarEvent {
  /** Station date, independent of the UTC date of either instant. */
  date: string
  start: Date
  end: Date
}

export interface ScheduleCalendar {
  error: string | null
  events: CalendarEvent[]
  skipped: { date: string, reason: CalendarSkipReason }[]
}

function validDate(label: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(label) && DateTime.fromISO(label, { zone: 'utc' }).isValid
}

// iCalendar DATE-TIME has a four-digit year, even when UTC crosses New Year.
function hasCalendarYear(instant: Date) {
  const year = instant.getUTCFullYear()
  return year >= 0 && year <= 9999
}

function calendarEntry(day: ScheduleDay, time: string, zone: string, durationMs: number): CalendarEvent | CalendarSkipReason {
  const { date, outcome, preferred } = day
  if (outcome !== 'match') return outcome

  // Never resolve a wall clock reading back to an instant. In a repeated hour
  // only the planner knows which occurrence was selected.
  if (!(preferred?.instant instanceof Date) || !Number.isFinite(preferred.instant.getTime())) {
    return day.occurrences.length > 1 ? 'ambiguous-time' : 'invalid-instant'
  }
  if (day.achievedMs !== durationMs || preferred.achievedMs !== durationMs) return 'duration-mismatch'

  const start = DateTime.fromJSDate(preferred.instant, { zone })
  if (preferred.outcome !== 'match' || preferred.state !== 'direct' ||
      start.toISODate() !== date || start.toISOTime({ includeOffset: false }) !== time + ':00.000' ||
      start.offset !== preferred.offsetMinutes) return 'invalid-instant'

  // Elapsed duration remains constant even if the offset changes inside the window.
  const end = new Date(start.toMillis() + durationMs)
  if (!hasCalendarYear(preferred.instant) || !hasCalendarYear(end)) return 'utc-year-out-of-range'
  return { date, start: start.toJSDate(), end }
}

/** Both plans already contain only selected weekdays, in local date order. */
export function getScheduleCalendar(
  plan: ScheduleCandidate | SeasonalPlan, { from, to, timezone, durationMinutes }: CalendarOptions,
): ScheduleCalendar {
  const calendar: ScheduleCalendar = { error: null, events: [], skipped: [] }
  if (!validDate(from) || !validDate(to) || from > to) {
    return { ...calendar, error: 'Choose a valid date range in chronological order.' }
  }
  if (!timezone || !DateTime.fromMillis(0, { zone: timezone }).isValid) {
    return { ...calendar, error: 'Invalid station time zone.' }
  }
  if (!scheduleDurations.includes(durationMinutes)) return { ...calendar, error: 'Choose a supported duration.' }

  function add(day: ScheduleDay, time: string) {
    if (day.date < from || day.date > to) return
    const entry = calendarEntry(day, time, timezone, durationMinutes * 60_000)
    if (typeof entry === 'string') calendar.skipped.push({ date: day.date, reason: entry })
    else calendar.events.push(entry)
  }

  if ('time' in plan) {
    for (const day of plan.days) add(day, plan.time)
  } else {
    for (const day of plan.days) add(day.seasonal, day.time)
  }
  return calendar
}

function utc(instant: Date) {
  if (!hasCalendarYear(instant)) throw new RangeError('Invalid UTC year for iCalendar.')
  return instant.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'
}

const encoder = new TextEncoder()

// RFC 5545 counts the continuation space in the 75-octet limit.
function fold(line: string) {
  let result = ''
  let bytes = 0
  for (const character of line) {
    const size = encoder.encode(character).length
    if (bytes + size > 75) {
      result += '\r\n '
      bytes = 1
    }
    result += character
    bytes += size
  }
  return result
}

function escapeText(value: string) {
  return value.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n')
}

const calendarText = {
  summary: 'Direct sun',
  description: 'Direct sun is geometrically possible at this time. Weather is unknown.',
}

/** Supply the export clock once. Identical UTC intervals share a UID across plans and exports. */
export function serializeScheduleCalendar(calendar: ScheduleCalendar, now: Date, text = calendarText) {
  if (calendar.error || !calendar.events.length) throw new Error(calendar.error ?? 'No matching dates.')
  const stamp = utc(now)
  const summary = fold('SUMMARY:' + escapeText(text.summary))
  const description = fold('DESCRIPTION:' + escapeText(text.description))
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sun Center//Direct Sun//EN']
  for (const event of calendar.events) {
    const start = utc(event.start)
    const end = utc(event.end)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${start}-${end}@sun-center.invalid`,
      'DTSTAMP:' + stamp,
      'DTSTART:' + start,
      'DTEND:' + end,
      summary,
      description,
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR', '')
  return lines.join('\r\n')
}
