import { DateTime } from 'luxon'
import type { CivilDayTimeline } from './civilTimeline'
import { getHorizonDay, type HorizonDay, type HorizonProfile, type SunWindow } from './horizon'
import type { Location } from './types'

export interface WeekWindow extends SunWindow {
  date: string
  durationMs: number
}

export type HorizonWeekDay =
  | { date: string, available: false }
  | {
    date: string
    available: true
    timeline: CivilDayTimeline
    windows: WeekWindow[]
    windowCount: number
    totalMs: number
    longest: WeekWindow | null
  }

export interface HorizonWeek {
  days: HorizonWeekDay[]
  best: WeekWindow | null
}

export const minimumWindowMinutes = [0, 30, 60, 120] as const
export type MinimumWindowMinutes = typeof minimumWindowMinutes[number]

export function isEligibleWindow(window: WeekWindow, minimum: MinimumWindowMinutes) {
  return window.durationMs >= minimum * 60_000
}

export function isAvailableDate(date: string, timezone: string) {
  return DateTime.fromISO(date, { zone: timezone }).toISODate() === date
}

export function longerWindow(current: WeekWindow | null, candidate: WeekWindow): WeekWindow {
  if (!current || candidate.durationMs > current.durationMs ||
    (candidate.durationMs === current.durationMs && candidate.start < current.start)) return candidate
  return current
}

/**
 * The optional first day must come from the same station and profile as the week.
 * Keep the unfiltered windows so changing the minimum never requires resampling.
 */
export function getHorizonWeek(
  location: Location,
  startDate: string,
  profile: HorizonProfile,
  firstDay?: HorizonDay,
): HorizonWeek {
  // Advance calendar labels in UTC so a skipped local date still has its own row.
  const start = DateTime.fromISO(startDate, { zone: 'utc' })
  if (!start.isValid || start.toISODate() !== startDate) throw new Error(`Invalid date: ${startDate}`)

  const days: HorizonWeekDay[] = []
  let best: WeekWindow | null = null
  for (let index = 0; index < 7; index++) {
    const date = start.plus({ days: index }).toISODate()!
    if (!isAvailableDate(date, location.timezone)) {
      days.push({ date, available: false })
      continue
    }

    const day = index === 0 && firstDay?.timeline.date === date && firstDay.timeline.timezone === location.timezone
      ? firstDay
      : getHorizonDay(location, date, profile)
    const windows = day.windows.map(({ start, end }) => ({
      date, start, end, durationMs: end.getTime() - start.getTime(),
    }))
    const longest = windows.reduce<WeekWindow | null>(longerWindow, null)
    const totalMs = windows.reduce((sum, window) => sum + window.durationMs, 0)
    days.push({ date, available: true, timeline: day.timeline, windows, windowCount: windows.length, totalMs, longest })
    if (longest) best = longerWindow(best, longest)
  }
  return { days, best }
}
