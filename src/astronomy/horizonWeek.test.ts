import { describe, expect, it } from 'vitest'
import { createHorizonProfile, getHorizonDay } from './horizon'
import { getHorizonWeek, isEligibleWindow } from './horizonWeek'
import type { Location } from './types'

const site: Location = {
  id: 'test', name: 'Balcony', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague',
}
const flat = createHorizonProfile([])

describe('weekly direct sun', () => {
  it('keeps elapsed milliseconds and the earlier of two equal windows from Today', () => {
    const date = '2026-01-05'
    const origin = Date.parse('2026-01-05T08:00:00.001Z')
    const durationMs = 30 * 60_000 - 1
    const high = createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 80 }])
    const firstDay = getHorizonDay(site, date, high, (_, instant) => {
      const ms = instant.getTime() - origin
      const direct = (ms >= 0 && ms < durationMs) || (ms >= 3_600_000 && ms < 3_600_000 + durationMs)
      return { azimuthDeg: 0, altitudeDeg: direct ? 85 : 10 }
    })

    const { days, best } = getHorizonWeek(site, date, high, firstDay)
    const first = days[0]
    expect(first).toMatchObject({ date, available: true, windowCount: 2, totalMs: 2 * durationMs })
    if (!first.available || !best) throw new Error('Expected direct sun')
    expect(best).toBe(first.longest)
    expect(best).toMatchObject({ date, start: new Date(origin), end: new Date(origin + durationMs), durationMs })
    expect(isEligibleWindow(best, 30)).toBe(false)
    expect(isEligibleWindow(best, 0)).toBe(true)
  })

  it('marks a skipped local date unavailable without duplicating its successor', () => {
    const station = { ...site, timezone: 'Pacific/Apia', latitude: -14, longitude: -172 }
    const { days } = getHorizonWeek(station, '2011-12-29', flat)
    expect(days.map(day => day.date)).toEqual([
      '2011-12-29', '2011-12-30', '2011-12-31', '2012-01-01', '2012-01-02', '2012-01-03', '2012-01-04',
    ])
    expect(days[1]).toEqual({ date: '2011-12-30', available: false })
    expect(days.filter(day => day.available)).toHaveLength(6)
  })

  it('rejects a malformed starting date instead of fabricating a week', () => {
    expect(() => getHorizonWeek(site, '2026-02-29', flat)).toThrow('Invalid date')
  })
})

describe('calendar weeks at the station', () => {
  it.each([
    ['2026-03-29', 23],
    ['2026-10-25', 25],
  ] as const)('uses the real Prague day length on %s', (date, hours) => {
    const { days } = getHorizonWeek(site, date, flat)
    expect(days[0]).toMatchObject({ date, timeline: { durationSeconds: hours * 3600 } })
    expect(days[1]).toMatchObject({ timeline: { durationSeconds: 86400 } })
    expect(new Set(days.map(day => day.date)).size).toBe(7)
  })

  it('includes leap day in the last week of February', () => {
    expect(getHorizonWeek(site, '2028-02-27', flat).days.map(day => day.date)).toEqual([
      '2028-02-27', '2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03', '2028-03-04',
    ])
  })

  it('crosses New Year without wrapping to January of the same year', () => {
    expect(getHorizonWeek(site, '2026-12-29', flat).days.map(day => day.date)).toEqual([
      '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04',
    ])
  })

  const polar = { ...site, latitude: 80, longitude: 15, timezone: 'Arctic/Longyearbyen' }

  it('keeps seven full polar days separate and selects the earliest start', () => {
    const { days, best } = getHorizonWeek(polar, '2026-06-18', flat)
    expect(best?.date).toBe('2026-06-18')
    for (const day of days) {
      if (!day.available) throw new Error(day.date)
      expect(day.totalMs).toBe(86_400_000)
      expect(day.windowCount).toBe(1)
      expect(day.longest).toMatchObject({ start: day.timeline.start, end: day.timeline.end })
    }
  })

  it('reports real zero totals and no winner throughout polar night', () => {
    const { days, best } = getHorizonWeek(polar, '2026-12-18', flat)
    expect(best).toBeNull()
    for (const day of days) {
      expect(day).toMatchObject({ available: true, totalMs: 0, windowCount: 0, longest: null, windows: [] })
    }
  })

  it('matches seven independent daily calculations with 360 skyline points', () => {
    const skyline = createHorizonProfile(Array.from({ length: 360 }, (_, azimuthDeg) => ({
      azimuthDeg, altitudeDeg: (azimuthDeg * 17) % 70,
    })))
    const { days, best } = getHorizonWeek(site, '2026-06-21', skyline)
    const all = days.flatMap(day => {
      if (!day.available) throw new Error(day.date)
      const daily = getHorizonDay(site, day.date, skyline)
      const windows = daily.windows.map(({ start, end }) => ({
        date: day.date, start, end, durationMs: +end - +start,
      }))
      expect(day.windows).toEqual(windows)
      expect(day.windowCount).toBe(windows.length)
      expect(day.totalMs).toBe(windows.reduce((sum, item) => sum + item.durationMs, 0))
      expect(day.longest).toEqual(windows.toSorted((a, b) => b.durationMs - a.durationMs)[0])
      return windows
    })
    expect(all.length).toBeGreaterThan(7)
    expect(best).toEqual(all.sort((a, b) => b.durationMs - a.durationMs || +a.start - +b.start)[0])
  })
})
