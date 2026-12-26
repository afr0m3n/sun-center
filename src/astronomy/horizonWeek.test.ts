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
