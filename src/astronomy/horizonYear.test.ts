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
