import { describe, expect, it, vi } from 'vitest'
import { createCivilDayTimeline } from './civilTimeline'
import * as horizon from './horizon'
import {
  directSunAtTime, getHorizonYear, getHorizonYearDay, horizonOccurrences, horizonYearDates,
} from './horizonYear'
import type { Location } from './types'

const site: Location = {
  id: 'test', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague',
}
const flat = horizon.createHorizonProfile([])

describe('annual direct sun', () => {
  it('keeps every label in a common and a leap year', () => {
    const dates = horizonYearDates(2026)
    expect(dates).toHaveLength(365)
    expect(dates[0]).toBe('2026-01-01')
    expect(dates.at(-1)).toBe('2026-12-31')
    const leap = horizonYearDates(2028)
    expect(leap).toHaveLength(366)
    expect(leap[59]).toBe('2028-02-29')
  })

  it('adds elapsed milliseconds and reports progress even for a missing date', () => {
    const apia = { ...site, timezone: 'Pacific/Apia', latitude: -14, longitude: -172 }
    const progress = vi.fn()
    const daily = vi.spyOn(horizon, 'getHorizonDay').mockImplementation((location, date) => {
      const timeline = createCivilDayTimeline(location, date)
      const windows = [{ start: timeline.start, end: new Date(+timeline.start + 1) }]
      return { timeline, windows, directMinutes: 1 / 60_000, shadedMinutes: 0, transitions: [] }
    })
    try {
      const year = getHorizonYear(apia, 2011, flat, progress)
      expect(year.days[363]).toEqual({ date: '2011-12-30', available: false })
      expect(horizonOccurrences(year.days[363], '00:00')).toEqual([])
      expect(year.months[11]).toEqual({ month: 12, availableDays: 30, directMs: 30, shadedMs: 0 })
      expect(year.directMs).toBe(364)
      expect(daily).toHaveBeenCalledTimes(364)
      expect(progress).toHaveBeenNthCalledWith(364, year.days[363], 364, 365)
      expect(progress).toHaveBeenLastCalledWith(year.days[364], 365, 365)
      expect(directSunAtTime(year.days, '00:00')).toEqual({
        first: '2011-01-01', last: '2011-12-31', count: 364,
      })
    } finally {
      daily.mockRestore()
    }
  })

  it('matches the daily windows and shade, with daylight available for map classification', () => {
    const date = '2026-06-21'
    const profile = horizon.createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 30 }])
    const day = getHorizonYearDay(site, date, profile)
    if (!day.available) throw new Error(date)
    const expected = horizon.getHorizonDay(site, date, profile)
    expect(day.windows).toEqual(expected.windows)
    expect(day.daylight).toEqual(horizon.getHorizonDay(site, date, flat).windows)
    expect(day.directMs).toBe(Math.round(expected.directMinutes * 60_000))
    expect(day.shadedMs).toBe(Math.round(expected.shadedMinutes * 60_000))
    expect(horizonOccurrences(day, '00:00')[0].state).toBe('night')
    expect(horizonOccurrences(day, '13:00')[0].state).toBe('direct')
    expect(horizonOccurrences(day, '20:00')[0].state).toBe('shaded')
  })

  it('includes 18:00 starts, excludes 18:00 ends and counts separated dates', () => {
    const days = [17, 18, 17, 18].map((hour, i) => {
      const date = `2026-06-0${i + 1}`
      const day = getHorizonYearDay({ ...site, timezone: 'UTC' }, date, flat)
      if (!day.available) throw new Error(date)
      const start = new Date(`${date}T${hour}:00:00Z`)
      return { ...day, windows: [{ start, end: new Date(+start + 3_600_000) }] }
    })
    expect(directSunAtTime(days)).toEqual({ first: '2026-06-02', last: '2026-06-04', count: 2 })
    expect(directSunAtTime(days, '19:00')).toEqual({ first: null, last: null, count: 0 })
  })

  it('leaves Prague spring gaps and invalid readings without an Inspect target', () => {
    const day = getHorizonYearDay(site, '2026-03-29', flat)
    expect(day).toMatchObject({ timeline: { durationSeconds: 23 * 3600 } })
    for (const time of ['02:00', '02:30', '02:59', '', '24:00', '03:60']) {
      expect(horizonOccurrences(day, time)).toEqual([])
    }
    expect(horizonOccurrences(day, '03:00')[0].instant).toEqual(new Date('2026-03-29T01:00Z'))
  })

  it('counts a repeated Prague minute once, even when only its second occurrence qualifies', () => {
    const day = getHorizonYearDay(site, '2026-10-25', flat)
    if (!day.available) throw new Error(day.date)
    expect(day.timeline.durationSeconds).toBe(25 * 3600)
    const first = new Date('2026-10-25T00:30Z')
    const second = new Date('2026-10-25T01:30Z')
    expect(horizonOccurrences(day, '02:30')).toMatchObject([
      { instant: first, offsetMinutes: 120 }, { instant: second, offsetMinutes: 60 },
    ])
    for (const start of [first, second]) {
      const lit = { ...day, windows: [{ start, end: day.timeline.end }] }
      expect(directSunAtTime([lit], '02:30')).toEqual({ first: day.date, last: day.date, count: 1 })
    }
  })
})

// Enumerate real UTC minutes on both sides of the label. This oracle uses
// neither the station's computed midnight nor the model's offset spans.
function localMinutes(date: string, timeZone: string) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const readings = new Map<string, number[]>()
  const origin = Date.parse(date + 'T00:00Z')
  for (let minute = -14 * 60; minute < 38 * 60; minute++) {
    const ms = origin + minute * 60_000
    const parts = Object.fromEntries(format.formatToParts(ms).map(part => [part.type, part.value]))
    if ([parts.year, parts.month, parts.day].join('-') !== date) continue
    const clock = parts.hour + ':' + parts.minute
    readings.set(clock, [...(readings.get(clock) ?? []), ms])
  }
  return readings
}

const lordHowe = { ...site, timezone: 'Australia/Lord_Howe', latitude: -31.5, longitude: 159 }
const apia = { ...site, timezone: 'Pacific/Apia', latitude: -14, longitude: -172 }

it.each([
  [site, '2026-03-29', 1380],
  [site, '2026-10-25', 1500],
  [lordHowe, '2026-04-05', 1470],
  [lordHowe, '2026-10-04', 1410],
  [apia, '2011-12-30', 0],
  [site, '2028-01-01', 1440],
  [site, '2028-02-29', 1440],
  [site, '2028-12-31', 1440],
] as const)('matches every Intl clock reading at %o on %s (%i elapsed minutes)', (location, date, total) => {
  const expected = localMinutes(date, location.timezone)
  const day = getHorizonYearDay(location, date, flat)
  expect(day.available ? day.timeline.durationSeconds / 60 : 0).toBe(total)
  const actual = new Map<string, number[]>()
  for (let minute = 0; minute < 1440; minute++) {
    const clock = new Date(minute * 60_000).toISOString().slice(11, 16)
    const readings = horizonOccurrences(day, clock)
    if (readings.length) actual.set(clock, readings.map(item => +item.instant))
  }
  expect(actual).toEqual(expected)
})

it('counts just the second Lord Howe occurrence even for a one-millisecond opening', () => {
  const day = getHorizonYearDay(lordHowe, '2026-04-05', flat)
  if (!day.available) throw new Error(day.date)
  const start = new Date('2026-04-04T15:15Z')
  const lit = { ...day, windows: [{ start, end: new Date(+start + 1) }] }
  expect(horizonOccurrences(lit, '01:45')).toEqual([
    { instant: new Date('2026-04-04T14:45Z'), offsetMinutes: 660, state: 'night' },
    { instant: start, offsetMinutes: 630, state: 'direct' },
  ])
  expect(directSunAtTime([lit], '01:45').count).toBe(1)
  expect(directSunAtTime([lit], '01:46').count).toBe(0)
})

const arctic = { ...site, timezone: 'UTC', latitude: 80, longitude: 0 }
const roof = horizon.createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 90 }])
it.each([
  ['2026-06-21', flat, 86400000, 0, 'direct'],
  ['2026-06-21', roof, 0, 86400000, 'shaded'],
  ['2026-12-21', flat, 0, 0, 'night'],
  ['2026-12-21', roof, 0, 0, 'night'],
] as const)('distinguishes polar daylight, shade and night on %s with %o', (date, profile, directMs, shadedMs, state) => {
  const day = getHorizonYearDay(arctic, date, profile)
  const daily = horizon.getHorizonDay(arctic, date, profile)
  expect(day).toMatchObject({ directMs, shadedMs, windows: daily.windows })
  expect(daily.directMinutes).toBe(directMs / 60_000)
  expect(daily.shadedMinutes).toBe(shadedMs / 60_000)
  for (const clock of ['00:00', '18:00', '23:59']) {
    expect(horizonOccurrences(day, clock).map(item => item.state)).toEqual([state])
  }
})

it('sums elapsed leap-year windows before rounding across both Prague clock changes', () => {
  // Synthetic daylight lasts all day, with the first 499 ms blocked each day.
  const obstacle = horizon.createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 10 }])
  const daily = vi.spyOn(horizon, 'getHorizonDay').mockImplementation((location, date, profile) => {
    const timeline = createCivilDayTimeline(location, date)
    const blocked = profile.points.length ? 499 : 0
    const start = new Date(+timeline.start + blocked)
    return {
      timeline, windows: [{ start, end: timeline.end }], transitions: [],
      directMinutes: (+timeline.end - +start) / 60_000, shadedMinutes: blocked / 60_000,
    }
  })
  try {
    const year = getHorizonYear(site, 2028, obstacle)
    for (const [month, days, hours] of [[2, 29, 696], [3, 31, 743], [10, 31, 745]]) {
      expect(year.months[month - 1]).toEqual({
        month, availableDays: days, directMs: hours * 3600000 - days * 499, shadedMs: days * 499,
      })
    }
    expect(year.directMs).toBe(366 * (86400000 - 499))
    expect(year.shadedMs).toBe(366 * 499)
    expect(directSunAtTime(year.days, '00:00').count).toBe(0)
    expect(directSunAtTime(year.days, '02:30').count).toBe(365)
  } finally {
    daily.mockRestore()
  }
})
