import { describe, expect, it } from 'vitest'
import { getSeasonalSchedule } from './seasonalSchedule'
import { defaultScheduleFilter, getHorizonSchedule, type ScheduleFilter } from './horizonSchedule'
import { createHorizonProfile } from './horizon'
import { getHorizonYearDay, horizonYearDates, type HorizonYearDay } from './horizonYear'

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

  it('distinguishes a range with no selected weekdays from a search with zero hits', () => {
    const result = getHorizonSchedule(year, { ...filter, weekdays: [6, 7] })
    expect(result.error).toContain('No dates')
    expect(result.candidates).toEqual([])
    expect(result.top).toEqual([])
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

const station = { id: 'test', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: 0 }
const flat = createHorizonProfile([])
const allStarts: ScheduleFilter = {
  ...filter, weekdays: [1, 2, 3, 4, 5, 6, 7], earliest: '00:00', latest: '23:45',
}

function litDay(timezone: string, date: string, from?: string, to?: string) {
  const day = getHorizonYearDay({ ...station, timezone }, date, flat)
  if (!day.available) throw new Error(date)
  const start = from ? new Date(from) : day.timeline.start
  const end = to ? new Date(to) : day.timeline.end
  const windows = [{ start, end }]
  return { ...day, windows, daylight: windows, directMs: +end - +start, shadedMs: 0 }
}

// These transitions fall on whole UTC minutes. Read the station clock independently
// of the model's day bounds and offset spans, then walk each session in elapsed time.
function referenceStarts(timeZone: string, date: string, from: string, to: string) {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const readings = new Map<number, string>()
  const origin = Date.parse(date + 'T00:00Z')
  for (let ms = origin - 14 * 60 * minute; ms < origin + 38 * 60 * minute; ms += minute) {
    const parts = Object.fromEntries(clock.formatToParts(ms).map(part => [part.type, part.value]))
    if ([parts.year, parts.month, parts.day].join('-') === date) readings.set(ms, parts.hour + ':' + parts.minute)
  }

  const starts = Array.from({ length: 96 }, (_, i) => ({
    time: new Date(i * 15 * minute).toISOString().slice(11, 16),
    attempts: [] as { instant: Date, achievedMs: number }[],
  }))
  const start = Date.parse(from)
  const end = Date.parse(to)
  for (const [ms, time] of readings) {
    const candidate = starts.find(item => item.time === time)
    if (!candidate) continue
    let cursor = ms
    while (cursor < ms + 45 * minute && readings.has(cursor) && cursor >= start && cursor < end) {
      cursor = Math.min(cursor + minute, end)
    }
    candidate.attempts.push({ instant: new Date(ms), achievedMs: cursor - ms })
  }
  return starts.map(({ time, attempts }) => ({
    time, attempts, matches: Number(attempts.some(item => item.achievedMs === 45 * minute)),
  }))
}

describe('regular starts on the station calendar', () => {
  it.each([
    ['Europe/Prague', '2026-03-29', '2026-03-29T00:45Z', '2026-03-29T01:30Z'],
    ['Europe/Prague', '2026-10-25', '2026-10-25T00:00Z', '2026-10-25T02:14:59.999Z'],
    ['Australia/Lord_Howe', '2026-04-05', '2026-04-04T15:15Z', '2026-04-04T16:00Z'],
    ['Australia/Lord_Howe', '2026-10-04', '2026-10-03T15:15Z', '2026-10-03T16:00Z'],
    ['America/St_Johns', '2006-10-29', '2006-10-29T02:30Z', '2006-10-29T04:15Z'],
  ])('agrees with UTC enumeration for every quarter hour in %s on %s', (zone, date, from, to) => {
    const day = litDay(zone, date, from, to)
    const result = getHorizonSchedule({ year: Number(date.slice(0, 4)), days: [day] }, { ...allStarts, from: date, to: date })
    expect(result.candidates.map(({ time, matches, days }) => ({
      time, matches, attempts: days[0].occurrences.map(({ instant, achievedMs }) => ({ instant, achievedMs })),
    }))).toEqual(referenceStarts(zone, date, from, to))
  })

  it('stops at the return to Saturday even when the window covers both Sunday midnights', () => {
    const date = '2006-10-29'
    const day = litDay('America/St_Johns', date, '2006-10-29T02:30Z', '2006-10-29T03:31Z')
    const result = getHorizonSchedule({ year: 2006, days: [day] }, {
      ...allStarts, from: date, to: date, weekdays: [7], latest: '00:00',
    })
    // 02:31–03:30 UTC belongs to Saturday. Neither Sunday minute can borrow from it.
    expect(result.candidates).toMatchObject([{
      selected: 1, matches: 0, days: [{ achievedMs: minute, occurrences: [
        { instant: new Date('2006-10-29T02:30Z'), achievedMs: minute, outcome: 'past-day' },
        { instant: new Date('2006-10-29T03:30Z'), achievedMs: minute, outcome: 'short-window' },
      ] }],
    }])
    expect(result.top).toEqual([])
  })

  it('prefers the longer failed attempt when neither repeated start qualifies', () => {
    const date = '2026-10-25'
    const day = litDay('Europe/Prague', date, '2026-10-25T01:30Z', '2026-10-25T02:10Z')
    const result = getHorizonSchedule({ year: 2026, days: [day] }, {
      ...allStarts, from: date, to: date, earliest: '02:30', latest: '02:30',
    })
    const row = result.candidates[0].days[0]
    expect(row.occurrences.map(item => item.achievedMs)).toEqual([0, 40 * minute])
    expect(row.preferred).toBe(row.occurrences[1])
    expect(row).toMatchObject({ outcome: 'short-window', achievedMs: 40 * minute })
    expect(result.top).toEqual([])
  })

  it('keeps the skipped Friday in Apia between two matching dates', () => {
    const zone = 'Pacific/Apia'
    const days = [
      litDay(zone, '2011-12-29'), getHorizonYearDay({ ...station, timezone: zone }, '2011-12-30', flat),
      litDay(zone, '2011-12-31'),
    ]
    const result = getHorizonSchedule({ year: 2011, days }, {
      ...filter, from: '2011-12-29', to: '2011-12-31', weekdays: [4, 5, 6], latest: '08:00',
    })
    expect(result.top).toMatchObject([{
      selected: 3, matches: 2, unavailable: 1,
      months: [{ month: 12, selected: 3, matches: 2, unavailable: 1 }],
      days: [
        { preferred: { instant: new Date('2011-12-29T18:00Z') } },
        { date: '2011-12-30', outcome: 'unavailable-date', preferred: null, occurrences: [] },
        { preferred: { instant: new Date('2011-12-30T18:00Z') } },
      ],
    }])
  })

  it('assigns leap Tuesday to February and includes both range boundaries', () => {
    const days = ['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02'].map(date => syntheticDay(date, 0, 1440))
    const result = getHorizonSchedule({ year: 2028, days }, {
      ...filter, from: '2028-02-28', to: '2028-03-01', weekdays: [1, 2, 3, 4, 5], latest: '08:00',
    })
    expect(result.top).toMatchObject([{ selected: 3, matches: 3, months: [
      { month: 2, selected: 2, matches: 2 }, { month: 3, selected: 1, matches: 1 },
    ] }])
  })

  it('allows exactly 89 two-hour starts in polar day and none in polar night', () => {
    const polar = { ...station, latitude: 80, longitude: 0, timezone: 'UTC' }
    function search(date: string) {
      const day = getHorizonYearDay(polar, date, flat)
      return getHorizonSchedule({ year: 2026, days: [day] }, {
        ...allStarts, from: date, to: date, durationMinutes: 120,
      })
    }
    const summer = search('2026-06-21')
    const winners = summer.candidates.filter(item => item.matches === 1)
    expect(winners).toHaveLength(89)
    expect(winners.at(-1)?.time).toBe('22:00')
    expect(summer.top.map(item => item.time)).toEqual(['00:00', '00:15', '00:30', '00:45', '01:00'])
    const winter = search('2026-12-21')
    expect(winter.top).toEqual([])
    expect(winter.candidates).toHaveLength(96)
    expect(winter.candidates.every(item => item.days[0].outcome === 'night')).toBe(true)
  })
})

describe('seasonal plans from completed regular searches', () => {
  it('reconstructs all four limits across 366 dates and 96 starts', () => {
    // Each quarter has one distinct qualifying start. A plan with k blocks
    // can cover at most the k longest quarters (91, 91, 92 and 92 days).
    const days = horizonYearDates(2028).map(date => {
      const quarter = Math.floor((Number(date.slice(5, 7)) - 1) / 3)
      const start = [1395, 0, 960, 480][quarter]
      return syntheticDay(date, start, start + 45)
    })
    const result = getHorizonSchedule({ year: 2028, days }, {
      ...defaultScheduleFilter(2028), weekdays: allStarts.weekdays, earliest: '00:00', latest: '23:45',
    })
    expect(result.candidates).toHaveLength(96)
    const { plans } = getSeasonalSchedule(result)!
    expect(plans.map(plan => plan.matches)).toEqual([92, 184, 275, 366])
    expect(plans.map(plan => plan.blocks.map(block => block.time))).toEqual([
      ['08:00'], ['16:00', '08:00'], ['00:00', '16:00', '08:00'], ['23:15', '00:00', '16:00', '08:00'],
    ])
    expect(plans[3].blocks.map(block => [block.from, block.matches])).toEqual([
      ['2028-01-01', 91], ['2028-04-01', 91], ['2028-07-01', 92], ['2028-10-01', 92],
    ])
  })

  it('uses the sixth-ranked start for the last date despite five stronger fixed starts', () => {
    const days = [
      syntheticDay('2026-06-01', 480, 585),
      syntheticDay('2026-06-02', 480, 585),
      syntheticDay('2026-06-03', 555, 600),
    ]
    const result = getHorizonSchedule({ year: 2026, days }, { ...filter, latest: '09:15' })
    expect(result.top.map(item => item.time)).toEqual(['08:00', '08:15', '08:30', '08:45', '09:00'])
    const { plans } = getSeasonalSchedule(result)!
    expect(plans.map(plan => plan.matches)).toEqual([2, 3, 3, 3])
    expect(plans[1].days.map(day => day.time)).toEqual(['08:00', '08:00', '09:15'])
  })

  it('needs the final millisecond of a window to justify a change', () => {
    const last = syntheticDay('2026-06-02', 495, 540)
    const days = [syntheticDay('2026-06-01', 480, 525), last]
    const solve = () => getSeasonalSchedule(getHorizonSchedule({ year: 2026, days }, filter))!.plans[1]
    expect(solve()).toMatchObject({ matches: 2, changes: 1, netGain: 1 })
    last.windows[0].end.setTime(+last.windows[0].end - 1)
    last.directMs--
    expect(solve()).toMatchObject({ matches: 1, changes: 0, netGain: 0 })
  })

  it('skips weekdays across leap day and improves after a plateau at two changes', () => {
    const dates = ['2028-02-26', '2028-02-27', '2028-02-28', '2028-02-29', '2028-03-01',
      '2028-03-02', '2028-03-03', '2028-03-04', '2028-03-05']
    const days = dates.map((date, i) => {
      const start = i === 0 || i === 7 ? 480 : 495
      return syntheticDay(date, start, start + 45)
    })
    const result = getHorizonSchedule({ year: 2028, days }, defaultScheduleFilter(2028))
    const { plans } = getSeasonalSchedule(result)!
    expect(plans.map(plan => plan.matches)).toEqual([2, 3, 3, 4])
    expect(plans[2].blocks).toEqual(plans[1].blocks)
    expect(plans[2].blocks).toEqual([
      { time: '08:00', from: '2028-02-26', to: '2028-02-26', selected: 1, matches: 1 },
      { time: '08:15', from: '2028-02-27', to: '2028-03-05', selected: 3, matches: 2 },
    ])
    expect(plans[3].days.map(day => day.seasonal.date)).toEqual(['2028-02-26', '2028-02-27', '2028-03-04', '2028-03-05'])
  })

  it('can change on February 29 and return on March 1', () => {
    const days = [
      syntheticDay('2028-02-28', 480, 525), syntheticDay('2028-02-29', 495, 540), syntheticDay('2028-03-01', 480, 525),
    ]
    const result = getHorizonSchedule({ year: 2028, days }, {
      ...filter, from: '2028-02-28', to: '2028-03-01',
    })
    expect(getSeasonalSchedule(result)!.plans[2].blocks).toMatchObject([
      { from: '2028-02-28', time: '08:00' }, { from: '2028-02-29', time: '08:15' }, { from: '2028-03-01', time: '08:00' },
    ])
  })
})
