import { DateTime } from 'luxon'
import type { Location } from './types'

function firstInstantOfDay(local: DateTime) {
  // When midnight repeats, Luxon's default offset can depend on the current date.
  return local.startOf('day').getPossibleOffsets().reduce((a, b) => a < b ? a : b)
}

export function getCivilDayBounds(location: Location, date: string) {
  const start = firstInstantOfDay(DateTime.fromISO(date, { zone: location.timezone }))
  if (!start.isValid || start.toISODate() !== date) {
    throw new Error(`Invalid date or timezone: ${date} / ${location.timezone}`)
  }
  // A skipped midnight can make start 01:00. Do not carry that hour into tomorrow.
  return { start, end: firstInstantOfDay(start.plus({ days: 1 })) }
}

export function localClockSeconds(instant: Date, timezone: string): number {
  const local = DateTime.fromJSDate(instant, { zone: timezone })
  return local.hour * 3600 + local.minute * 60 + local.second + local.millisecond / 1000
}
