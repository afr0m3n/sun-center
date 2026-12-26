import { describe, expect, it, vi } from 'vitest'
import { createCivilDayTimeline } from './civilTimeline'
import * as horizon from './horizon'
import { defaultAvailability, getHorizonAvailability, type AvailabilityFilter } from './horizonAvailability'
import { getHorizonWeek, type HorizonWeek } from './horizonWeek'

const station = {
  id: 'test', name: 'Balcony', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague',
}
const custom: AvailabilityFilter = { ...defaultAvailability, mode: 'custom', start: '16:00', end: '18:00' }
const minute = 60_000

function sunlight(date: string, from?: string, to?: string, timezone = station.timezone): HorizonWeek {
  const timeline = createCivilDayTimeline({ ...station, timezone }, date)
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

// For modern, minute-aligned transitions, enumerate UTC minutes around the
// date without consulting Luxon, day bounds or the filter's offset arithmetic.
function referenceWindows(date: string, timeZone: string, start: string, end: string) {
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const midnight = Date.parse(date + 'T00:00Z')
  const spans: { start: Date, end: Date }[] = []
  for (let ms = midnight - 14 * 60 * minute; ms < midnight + 36 * 60 * minute; ms += minute) {
    const parts = Object.fromEntries(local.formatToParts(ms).map(part => [part.type, part.value]))
    const label = [parts.year, parts.month, parts.day].join('-')
    const clock = parts.hour + ':' + parts.minute
    if (label !== date) continue
    const inside = start < end ? start <= clock && clock < end : start <= clock || clock < end
    if (!inside) continue
    const previous = spans.at(-1)
    if (previous && +previous.end === ms) previous.end = new Date(ms + minute)
    else spans.push({ start: new Date(ms), end: new Date(ms + minute) })
  }
  return spans.map(span => ({ date, ...span, durationMs: +span.end - +span.start }))
}

describe('availability against a UTC minute reference', () => {
  it('excludes the return to Saturday when All day is restricted to Sunday', () => {
    const week = sunlight('2006-10-29', '2006-10-29T02:30Z', '2006-10-29T03:31Z', 'America/St_Johns')
    const sunday: AvailabilityFilter = { ...defaultAvailability, weekdays: [7] }
    const result = getHorizonAvailability(week, sunday)
    expect(result.days[0]).toMatchObject({
      totalMs: 61 * minute,
      intersections: [
        { start: new Date('2006-10-29T02:30Z'), durationMs: minute },
        { start: new Date('2006-10-29T03:30Z'), durationMs: minute },
      ],
      eligibleTotalMs: 2 * minute,
    })
    const filtered = getHorizonAvailability(week, sunday, 60)
    expect(filtered.days[0]).toMatchObject({ eligibleTotalMs: 0, longestEligible: null })
    expect(filtered.best).toBeNull()
    expect(getHorizonAvailability(week, defaultAvailability, 60).best).toEqual(week.best)
  })

  it.each([
    // In Newfoundland the first minute of Sunday was followed by 59 minutes of Saturday.
    ['America/St_Johns', '2006-10-29', '00:00', '00:30', [1, 30]],
    ['Europe/Prague', '2026-03-29', '01:45', '03:15', [30]],
    ['Europe/Prague', '2026-03-29', '02:05', '02:55', []],
    ['Europe/Prague', '2026-10-25', '01:45', '03:15', [150]],
    ['Europe/Prague', '2026-10-25', '02:45', '02:15', [135, 30, 1275]],
    ['Australia/Lord_Howe', '2026-04-05', '01:40', '01:55', [15, 15]],
    ['Australia/Lord_Howe', '2026-10-04', '01:50', '02:40', [20]],
  ] as const)('%s %s from %s to %s', (zone, date, start, end, lengths) => {
    const expected = referenceWindows(date, zone, start, end)
    expect(expected.map(window => window.durationMs / minute)).toEqual(lengths)
    const week = sunlight(date, undefined, undefined, zone)
    const result = getHorizonAvailability(week, { ...custom, weekdays: [7], start, end }, 30)
    const eligible = expected.filter(window => window.durationMs >= 30 * minute)
    expect(result.days[0]).toMatchObject({
      selected: true, intersections: expected,
      eligibleTotalMs: eligible.reduce((sum, window) => sum + window.durationMs, 0),
    })
    expect(result.best).toEqual(eligible.toSorted((a, b) => b.durationMs - a.durationMs)[0] ?? null)
  })

  it('selects leap Thursday in Kiritimati even while UTC is still Wednesday', () => {
    const week = sunlight('2024-02-29', undefined, undefined, 'Pacific/Kiritimati')
    const range = { ...custom, start: '00:05', end: '00:35' }
    expect(getHorizonAvailability(week, { ...range, weekdays: [4] }, 30).best).toEqual({
      date: '2024-02-29', start: new Date('2024-02-28T10:05Z'), end: new Date('2024-02-28T10:35Z'),
      durationMs: 30 * minute,
    })
    expect(getHorizonAvailability(week, { ...range, weekdays: [3] }).best).toBeNull()
  })
})

it('filters a 360-point skyline without resampling or combining short stretches', () => {
  const skyline = horizon.createHorizonProfile(Array.from({ length: 360 }, (_, azimuthDeg) => ({
    azimuthDeg, altitudeDeg: (azimuthDeg * 17) % 70,
  })))
  const calls = vi.spyOn(horizon, 'getHorizonDay')
  try {
    const week = getHorizonWeek(station, '2026-06-21', skyline)
    expect(calls).toHaveBeenCalledTimes(7)
    const afterWork: AvailabilityFilter = { ...custom, weekdays: [1, 2, 3, 4, 5] }
    const unrestricted = getHorizonAvailability(week, afterWork)
    expect(unrestricted.days.map(day => day.available && day.intersections.length)).toEqual([0, 7, 7, 7, 7, 7, 0])
    for (const day of unrestricted.days.slice(1, 6)) {
      if (!day.available) throw new Error(day.date)
      expect(day.eligibleTotalMs).toBeGreaterThan(60 * minute)
    }
    const filtered = getHorizonAvailability(week, afterWork, 30)
    expect(filtered.best).toBeNull()
    expect(filtered.days.every(day => day.available && day.eligibleTotalMs === 0)).toBe(true)
    expect(getHorizonAvailability(week).best).toEqual(week.best)
    expect(calls).toHaveBeenCalledTimes(7)
  } finally {
    calls.mockRestore()
  }
})

describe('continuous sunlight and exact boundaries', () => {
  it('keeps a millisecond of shade and rejects only the stretch just below 30 minutes', () => {
    const date = '2026-01-05'
    const timeline = createCivilDayTimeline(station, date)
    const origin = Date.parse('2026-01-05T15:00Z')
    const windows = [[-123, 30 * minute - 1], [30 * minute, 60 * minute + 456]].map(([from, to]) => ({
      date, start: new Date(origin + from), end: new Date(origin + to), durationMs: to - from,
    }))
    const week: HorizonWeek = {
      days: [{ date, timeline, available: true, windows, windowCount: 2, longest: windows[1],
        totalMs: windows[0].durationMs + windows[1].durationMs }],
      best: windows[1],
    }
    const filter: AvailabilityFilter = { ...custom, end: '17:00', weekdays: [7, 1] }
    const before = structuredClone({ week, filter })
    const result = getHorizonAvailability(week, filter, 30)
    const winner = { date, start: new Date(origin + 30 * minute), end: new Date(origin + 60 * minute), durationMs: 1_800_000 }
    expect(result.days[0]).toMatchObject({
      intersections: [
        { start: new Date(origin), end: new Date(origin + 1_799_999), durationMs: 1_799_999 },
        winner,
      ],
      eligibleTotalMs: 1_800_000, longestEligible: winner,
    })
    expect(result.best).toEqual(winner)
    expect({ week, filter }).toStrictEqual(before)
  })

  it.each([
    ['14:00', '15:00'],
    ['17:00', '18:00'],
  ])('does not count contact at an exclusive endpoint (%s–%s UTC)', (from, to) => {
    const week = sunlight('2026-01-05', '2026-01-05T' + from + 'Z', '2026-01-05T' + to + 'Z')
    expect(getHorizonAvailability(week, custom).days[0]).toMatchObject({ intersections: [], eligibleTotalMs: 0 })
  })

  it('keeps adjacent selected dates separate and breaks ties by UTC start', () => {
    const monday = sunlight('2026-01-05', '2026-01-05T22:00Z')
    const tuesday = sunlight('2026-01-06', undefined, '2026-01-05T23:59Z')
    const week = { ...monday, days: [...monday.days, ...tuesday.days] }
    const filter = { ...custom, start: '23:30', end: '00:30' }
    const result = getHorizonAvailability(week, filter, 30)
    expect(result.days).toMatchObject([{ eligibleTotalMs: 30 * minute }, { eligibleTotalMs: 30 * minute }])
    expect(result.best?.start).toEqual(new Date('2026-01-05T22:30Z'))
    expect(getHorizonAvailability(week, filter, 60).best).toBeNull()
  })
})
