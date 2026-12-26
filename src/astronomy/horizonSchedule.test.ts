import { describe, expect, it } from 'vitest'
import { defaultScheduleFilter, getHorizonSchedule, type ScheduleFilter } from './horizonSchedule'
import type { HorizonYearDay } from './horizonYear'

const minute = 60_000
const filter: ScheduleFilter = {
  ...defaultScheduleFilter(2026), from: '2026-06-01', to: '2026-06-03',
  weekdays: [1, 2, 3], earliest: '08:00', latest: '08:30',
}

function syntheticDay(date: string, from: number, to: number) {
  const originMs = Date.parse(date + 'T00:00Z')
  const instant = (minutes: number) => new Date(originMs + minutes * minute)
  const windows = [{ start: instant(from), end: instant(to) }]
  return {
    date, available: true,
    timeline: { date, timezone: 'UTC', start: instant(0), end: instant(1440), durationSeconds: 86400 },
    spans: [{ start: originMs, end: +instant(1440), originMs, offset: 0 }],
    windows, daylight: windows, directMs: (to - from) * minute, shadedMs: 0,
  } satisfies HorizonYearDay
}

const year = {
  year: 2026,
  days: [
    syntheticDay('2026-06-01', 480, 540),
    syntheticDay('2026-06-02', 495, 540),
    syntheticDay('2026-06-03', 510, 555),
  ],
}

describe('regular direct sun starts', () => {
  it('counts exact 45-minute windows and ranks equal scores by earlier start', () => {
    const result = getHorizonSchedule(year, filter)
    expect(result.error).toBeNull()
    expect(result.candidates.map(item => [item.time, item.matches])).toEqual([
      ['08:00', 1], ['08:15', 2], ['08:30', 1],
    ])
    expect(result.top.map(item => item.time)).toEqual(['08:15', '08:00', '08:30'])
    expect(result.top[0].months).toEqual([{ month: 6, selected: 3, unavailable: 0, matches: 2 }])
    expect(result.candidates[2].days[0]).toMatchObject({ outcome: 'short-window', achievedMs: 30 * minute })
  })

  it('rejects a one-millisecond gap and keeps a zero score available for comparison', () => {
    const day = syntheticDay('2026-06-01', 480, 540)
    const { start, end } = day.windows[0]
    const split = +start + 20 * minute
    day.windows = [{ start, end: new Date(split) }, { start: new Date(split + 1), end }]
    day.directMs--
    day.shadedMs++
    const result = getHorizonSchedule({ year: 2026, days: [day] }, { ...filter, latest: '08:00' })
    expect(result.top).toEqual([])
    expect(result.candidates[0]).toMatchObject({
      matches: 0, days: [{ outcome: 'short-window', achievedMs: 20 * minute }],
    })
  })

  it('clips the grid to inclusive bounds without moving a start outside them', () => {
    const result = getHorizonSchedule(year, { ...filter, earliest: '08:01', latest: '08:29', weekdays: [2] })
    expect(result.candidates).toMatchObject([{ time: '08:15', selected: 1, matches: 1 }])
  })

  it('allows the exact end of the year but never carries a session into January', () => {
    const day = syntheticDay('2026-12-31', 0, 1440)
    const result = getHorizonSchedule({ year: 2026, days: [day] }, {
      ...filter, from: day.date, to: day.date, weekdays: [4], earliest: '23:15', latest: '23:30',
    })
    expect(result.candidates).toMatchObject([
      { matches: 1, days: [{ outcome: 'match', achievedMs: 45 * minute }] },
      { matches: 0, days: [{ outcome: 'past-day', achievedMs: 30 * minute }] },
    ])
  })

  it('keeps both Prague offsets but counts one day and prefers the earlier success', () => {
    const date = '2026-10-25'
    const start = new Date('2026-10-24T22:00Z')
    const change = Date.parse('2026-10-25T01:00Z')
    const end = new Date('2026-10-25T23:00Z')
    const windows = [{ start, end }]
    const day: HorizonYearDay = {
      date, available: true, windows, daylight: windows, directMs: +end - +start, shadedMs: 0,
      timeline: { date, timezone: 'Europe/Prague', start, end, durationSeconds: 25 * 3600 },
      spans: [
        { start: +start, end: change, offset: 120, originMs: +start },
        { start: change, end: +end, offset: 60, originMs: +start + 60 * minute },
      ],
    }
    const result = getHorizonSchedule({ year: 2026, days: [day] }, {
      ...filter, from: date, to: date, weekdays: [7], earliest: '02:30', latest: '02:30',
    })
    expect(result.top[0].matches).toBe(1)
    const row = result.top[0].days[0]
    expect(row.occurrences).toMatchObject([
      { instant: new Date('2026-10-25T00:30Z'), offsetMinutes: 120, outcome: 'match' },
      { instant: new Date('2026-10-25T01:30Z'), offsetMinutes: 60, outcome: 'match' },
    ])
    expect(row.preferred).toBe(row.occurrences[0])
  })

  it.each<Partial<ScheduleFilter>>([
    { weekdays: [] }, { from: '2026-02-29' }, { to: '2027-01-01' }, { to: '2026-05-31' },
    { latest: '24:00' }, { earliest: '23:45' }, { earliest: '08:01', latest: '08:14' },
  ])('returns a validation error and no results for %o', changes => {
    expect(getHorizonSchedule(year, { ...filter, ...changes })).toEqual({
      error: expect.any(String), candidates: [], top: [],
    })
  })
})
