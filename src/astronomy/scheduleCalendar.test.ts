import { describe, expect, it } from 'vitest'
import { createCivilDayTimeline } from './civilTimeline'
import { offsetSpans } from './horizonAvailability'
import { defaultScheduleFilter, getHorizonSchedule } from './horizonSchedule'
import type { HorizonYearDay } from './horizonYear'
import { getScheduleCalendar, serializeScheduleCalendar } from './scheduleCalendar'
import { getSeasonalSchedule } from './seasonalSchedule'

const timezone = 'Europe/Prague'
const options = { ...defaultScheduleFilter(2026), timezone }
const now = new Date('2026-01-02T03:04:05.678Z')

// Synthetic direct sun windows on real civil timelines. No solar model involved.
function day(date: string, from: string, to: string, zone = timezone): Extract<HorizonYearDay, { available: true }> {
  const timeline = createCivilDayTimeline({
    id: 'test', name: 'Test', timezone: zone, latitude: 50, longitude: 14, elevationMeters: 0,
  }, date)
  const windows = [{ start: new Date(from), end: new Date(to) }]
  const midnight = Date.parse(date + 'T00:00Z')
  const spans = Array.from(offsetSpans(timeline), span => ({
    ...span, originMs: midnight - span.offset * 60_000,
  }))
  return {
    date, available: true, timeline, spans, windows, daylight: windows,
    directMs: Date.parse(to) - Date.parse(from), shadedMs: 0,
  }
}

function search(days: HorizonYearDay[], earliest: string, latest = earliest) {
  return getHorizonSchedule({ year: 2026, days }, {
    ...options, weekdays: [1, 2, 3, 4, 5, 6, 7], earliest, latest,
  })
}

const spring = day('2026-03-29', '2026-03-29T00:30Z', '2026-03-29T01:15Z')
const autumn = day('2026-10-25', '2026-10-25T01:30Z', '2026-10-25T02:15Z')
const june = [
  day('2026-06-01', '2026-06-01T06:00Z', '2026-06-01T06:45Z'),
  day('2026-06-02', '2026-06-02T08:00Z', '2026-06-02T08:45Z'),
]

describe('calendar preview from selected schedule rows', () => {
  it('keeps elapsed minutes across the spring jump', () => {
    const plan = search([spring], '01:30').top[0]
    expect(getScheduleCalendar(plan, options)).toEqual({
      error: null, skipped: [], events: [{
        date: spring.date, start: new Date('2026-03-29T00:30Z'), end: new Date('2026-03-29T01:15Z'),
      }],
    })
  })

  it('skips the gap and uses only the successful second occurrence in autumn', () => {
    const plan = search([spring, autumn], '02:30').top[0]
    expect(getScheduleCalendar(plan, options)).toEqual({
      error: null, skipped: [{ date: spring.date, reason: 'missing-time' }],
      events: [{ date: autumn.date, start: new Date('2026-10-25T01:30Z'), end: new Date('2026-10-25T02:15Z') }],
    })
  })

  it('does not guess which repeated time to use without a preferred instant', () => {
    const plan = search([autumn], '02:30').top[0]
    plan.days[0].preferred = null
    expect(getScheduleCalendar(plan, options)).toMatchObject({
      events: [], skipped: [{ date: autumn.date, reason: 'ambiguous-time' }],
    })
  })

  it('uses the manually selected fixed start even when it differs from the top start', () => {
    const plan = search(june, '08:00', '10:00').candidates.at(-1)!
    const calendar = getScheduleCalendar(plan, options)
    expect(calendar.events.map(event => event.date)).toEqual(['2026-06-02'])
    expect(calendar.skipped).toEqual([{ date: '2026-06-01', reason: 'night' }])
  })

  it('takes the actual seasonal start on each date and clips inclusively', () => {
    const plan = getSeasonalSchedule(search(june, '08:00', '10:00'))!.plans[1]
    const { events } = getScheduleCalendar(plan, options)
    expect(events.map(event => event.start)).toEqual([new Date('2026-06-01T06:00Z'), new Date('2026-06-02T08:00Z')])
    expect(getScheduleCalendar(plan, { ...options, from: '2026-06-02', to: '2026-06-02' }))
      .toEqual({ error: null, events: [events[1]], skipped: [] })
  })

  it('rejects a stale duration instead of resizing a match', () => {
    const plan = search([spring], '01:30').top[0]
    expect(getScheduleCalendar(plan, { ...options, durationMinutes: 60 })).toMatchObject({
      events: [], skipped: [{ date: spring.date, reason: 'duration-mismatch' }],
    })
  })

  it('skips an instant whose offset disagrees with the station clock', () => {
    const plan = search([autumn], '02:30').top[0]
    plan.days[0].preferred!.offsetMinutes = 120
    expect(getScheduleCalendar(plan, options)).toMatchObject({
      events: [], skipped: [{ date: autumn.date, reason: 'invalid-instant' }],
    })
  })

  it.each([{ from: '2026-02-29' }, { from: '2026-06-02', to: '2026-06-01' }])(
    'reports an invalid range %o separately from a valid empty selection', range => {
      const plan = search(june, '08:00').top[0]
      expect(getScheduleCalendar(plan, { ...options, ...range })).toEqual({
        error: expect.any(String), events: [], skipped: [],
      })
    },
  )
})

describe('station dates at calendar boundaries', () => {
  function preview(days: HorizonYearDay[], timezone: string, time: string) {
    const year = Number(days[0].date.slice(0, 4))
    const filter = {
      ...defaultScheduleFilter(year), from: days[0].date, to: days.at(-1)!.date,
      earliest: time, latest: time, weekdays: [1, 2, 3, 4, 5, 6, 7] as const,
    }
    const plan = getHorizonSchedule({ year, days }, filter).candidates[0]
    return getScheduleCalendar(plan, { ...filter, timezone })
  }

  it.each([
    ['Atlantic/Canary', '2026-07-01', '00:30', '2026-06-30T23:30Z', '2026-07-01T00:15Z'],
    ['Asia/Kolkata', '2028-02-29', '00:15', '2028-02-28T18:45Z', '2028-02-28T19:30Z'],
    ['UTC', '2028-12-31', '23:15', '2028-12-31T23:15Z', '2029-01-01T00:00Z'],
  ])('includes %s %s at %s even when a UTC endpoint falls outside the range', (zone, date, time, from, to) => {
    const calendar = preview([day(date, from, to, zone)], zone, time)
    expect(calendar).toEqual({
      error: null, skipped: [], events: [{ date, start: new Date(from), end: new Date(to) }],
    })
  })

  it('exports only the first Prague 02:30 when both occurrences fit', () => {
    const both = day('2026-10-25', '2026-10-25T00:30Z', '2026-10-25T02:15Z')
    expect(preview([both], timezone, '02:30')).toEqual({
      error: null, skipped: [], events: [{
        date: both.date, start: new Date('2026-10-25T00:30Z'), end: new Date('2026-10-25T01:15Z'),
      }],
    })
  })

  it('keeps the dates on either side of the skipped Friday in Apia', () => {
    const zone = 'Pacific/Apia'
    const calendar = preview([
      day('2011-12-29', '2011-12-29T18:00Z', '2011-12-29T18:45Z', zone),
      { date: '2011-12-30', available: false },
      day('2011-12-31', '2011-12-30T18:00Z', '2011-12-30T18:45Z', zone),
    ], zone, '08:00')
    expect(calendar).toEqual({
      error: null, skipped: [{ date: '2011-12-30', reason: 'unavailable-date' }],
      events: [
        { date: '2011-12-29', start: new Date('2011-12-29T18:00Z'), end: new Date('2011-12-29T18:45Z') },
        { date: '2011-12-31', start: new Date('2011-12-30T18:00Z'), end: new Date('2011-12-30T18:45Z') },
      ],
    })
  })

  it('distinguishes polar night, shade and a window short by one millisecond', () => {
    const dark = day('2026-12-20', '2026-12-20T11:00Z', '2026-12-20T11:45Z')
    const shaded = day('2026-12-21', '2026-12-21T11:00Z', '2026-12-21T11:45Z')
    const short = day('2026-12-22', '2026-12-22T11:00Z', '2026-12-22T11:44:59.999Z')
    expect(preview([
      { ...dark, windows: [], daylight: [], directMs: 0 },
      { ...shaded, windows: [], directMs: 0, shadedMs: 45 * 60_000 },
      short,
    ], timezone, '12:00')).toEqual({
      error: null, events: [], skipped: [
        { date: dark.date, reason: 'night' },
        { date: shaded.date, reason: 'shaded' },
        { date: short.date, reason: 'short-window' },
      ],
    })
  })

  it('omits a match ending in UTC year 10000 before offering it for download', () => {
    const last = day('9999-12-31', '9999-12-31T23:15Z', '+010000-01-01T00:00Z', 'UTC')
    expect(preview([last], 'UTC', '23:15')).toEqual({
      error: null, events: [], skipped: [{ date: last.date, reason: 'utc-year-out-of-range' }],
    })
  })

  it('still offers the preceding quarter-hour slot in the last four-digit year', () => {
    const last = day('9999-12-31', '9999-12-31T23:00Z', '9999-12-31T23:45Z', 'UTC')
    const file = serializeScheduleCalendar(preview([last], 'UTC', '23:00'), now)
    expect(file).toContain('DTSTART:99991231T230000Z\r\nDTEND:99991231T234500Z\r\n')
  })
})

describe('iCalendar export', () => {
  const calendar = getScheduleCalendar(search([autumn], '02:30').top[0], options)

  it('rejects an export clock outside the four-digit UTC year range', () => {
    expect(() => serializeScheduleCalendar(calendar, new Date('+010000-01-01T00:00Z'))).toThrow(RangeError)
  })

  it('uses UTC seconds, CRLF and an interval identity independent of the export clock', () => {
    const file = serializeScheduleCalendar(calendar, now)
    expect(file).toContain('DTSTAMP:20260102T030405Z\r\nDTSTART:20261025T013000Z\r\nDTEND:20261025T021500Z\r\n')
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(file.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
    const uid = file.split('\r\n').find(line => line.startsWith('UID:'))!
    expect(uid).toBeTruthy()
    expect(serializeScheduleCalendar(calendar, new Date(0)).split('\r\n')).toContain(uid)
    expect(file).not.toMatch(/Prague|LOCATION|RRULE|VALARM|ATTENDEE|HTML/)
  })

  it('escapes text before folding at UTF-8 boundaries, including continuation spaces', () => {
    const summary = 'Příliš žluťoučký kůň 🌞'.repeat(10)
    const file = serializeScheduleCalendar(calendar, now, { summary, description: 'a,b;c\\d\r\nEND:VEVENT\nx\ry' })
    for (const line of file.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
    const unfolded = file.replaceAll('\r\n ', '')
    expect(unfolded).toContain('SUMMARY:' + summary + '\r\n')
    expect(unfolded).toContain('DESCRIPTION:a\\,b\\;c\\\\d\\nEND:VEVENT\\nx\\ny\r\n')
  })

  it('does not produce an empty calendar when the range contains no selected dates', () => {
    const plan = search([spring], '01:30').top[0]
    const empty = getScheduleCalendar(plan, { ...options, from: '2026-04-01' })
    expect(empty).toEqual({ error: null, events: [], skipped: [] })
    expect(() => serializeScheduleCalendar(empty, now)).toThrow('No matching dates')
  })
})
