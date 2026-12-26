import { describe, expect, it } from 'vitest'
import { createCivilDayTimeline } from './civilTimeline'
import { defaultAvailability, getHorizonAvailability, type AvailabilityFilter } from './horizonAvailability'
import type { HorizonWeek } from './horizonWeek'

const station = {
  id: 'test', name: 'Balcony', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague',
}
const custom: AvailabilityFilter = { ...defaultAvailability, mode: 'custom', start: '16:00', end: '18:00' }
const minute = 60_000

function sunlight(date: string, from?: string, to?: string): HorizonWeek {
  const timeline = createCivilDayTimeline(station, date)
  const start = from ? new Date(from) : timeline.start
  const end = to ? new Date(to) : timeline.end
  const window = { date, start, end, durationMs: +end - +start }
  return {
    days: [{
      date, available: true, timeline, windows: [window], windowCount: 1, totalMs: window.durationMs, longest: window,
    }],
    best: window,
  }
}

describe('availability over existing direct sun windows', () => {
  const week = sunlight('2026-01-05', '2026-01-05T14:40+01:00', '2026-01-05T17:10+01:00')

  it('keeps the original result by default', () => {
    const result = getHorizonAvailability(week)
    expect(result.best).toEqual(week.best)
    expect(result.days[0]).toMatchObject({ intersections: [week.best], eligibleTotalMs: 150 * minute })
  })

  it('applies the minimum to the 70 minutes remaining after work', () => {
    const result = getHorizonAvailability(week, custom, 60)
    expect(result.best).toEqual({
      date: '2026-01-05', start: new Date('2026-01-05T15:00Z'), end: week.best!.end, durationMs: 70 * minute,
    })
    expect(result.days[0]).toMatchObject({ totalMs: 150 * minute, eligibleTotalMs: 70 * minute })
    const longer = getHorizonAvailability(week, custom, 120)
    expect(longer.best).toBeNull()
    expect(longer.days[0]).toMatchObject({ intersections: [result.best], eligibleTotalMs: 0 })
  })

  it('reports equal custom times without returning a winner', () => {
    const result = getHorizonAvailability(week, { ...custom, end: custom.start })
    expect(result.error).toContain('different')
    expect(result.best).toBeNull()
    expect(result.days[0]).toMatchObject({ intersections: [], eligibleTotalMs: 0 })
  })

  it('keeps both halves of an overnight range on the selected local Monday only', () => {
    const monday = sunlight('2026-01-05')
    const tuesday = sunlight('2026-01-06')
    const result = getHorizonAvailability({ ...monday, days: [...monday.days, ...tuesday.days] }, {
      ...custom, weekdays: [1], start: '22:00', end: '02:00',
    })
    expect(result.days[0]).toMatchObject({
      intersections: [
        { start: new Date('2026-01-04T23:00Z'), durationMs: 120 * minute },
        { start: new Date('2026-01-05T21:00Z'), durationMs: 120 * minute },
      ],
      eligibleTotalMs: 240 * minute,
    })
    expect(result.days[1]).toMatchObject({ selected: false, intersections: [], eligibleTotalMs: 0 })
    expect(result.best?.start).toEqual(new Date('2026-01-04T23:00Z'))
  })

  it.each([
    ['2026-03-29', 30],
    ['2026-10-25', 150],
  ] as const)('joins adjacent elapsed time across the Prague offset change on %s', (date, minutes) => {
    const result = getHorizonAvailability(sunlight(date), { ...custom, start: '01:45', end: '03:15' }, 30)
    expect(result.best?.durationMs).toBe(minutes * minute)
    expect(result.days[0]).toMatchObject({ intersections: [result.best], eligibleTotalMs: minutes * minute })
  })

  it('keeps the two occurrences apart when excluded minutes separate them', () => {
    const result = getHorizonAvailability(sunlight('2026-10-25'), { ...custom, start: '02:15', end: '02:45' }, 60)
    expect(result.best).toBeNull()
    expect(result.days[0]).toMatchObject({
      intersections: [
        { start: new Date('2026-10-25T00:15Z'), durationMs: 30 * minute },
        { start: new Date('2026-10-25T01:15Z'), durationMs: 30 * minute },
      ],
      eligibleTotalMs: 0,
    })
  })
})
