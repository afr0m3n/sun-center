import { Children, isValidElement, type ComponentProps, type ElementType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultScheduleFilter, type ScheduleFilter } from '../astronomy/horizonSchedule'
import type { HorizonYear, HorizonYearDay } from '../astronomy/horizonYear'
import { HorizonSchedule, type ScheduleState } from './HorizonSchedule'
import { ScheduleCalendar } from './ScheduleCalendar'
import { SeasonalSchedule } from './SeasonalSchedule'

// Synthetic dates without an offset transition.
function fixedOffsetDay(date: string, hour: number, timezone: string, offset: number, minutes = 45): HorizonYearDay {
  if (!hour) return { date, available: false }
  const start = new Date(Date.parse(date + 'T00:00Z') - offset * 60_000)
  const end = new Date(+start + 86_400_000)
  const at = +start + hour * 3_600_000
  const directMs = minutes * 60_000
  const windows = [{ start: new Date(at), end: new Date(at + directMs) }]
  return {
    date, available: true, timeline: { date, timezone, start, end, durationSeconds: 86400 },
    spans: [{ start: +start, end: +end, offset, originMs: +start }],
    windows, daylight: windows, directMs, shadedMs: 0,
  }
}

function controls<T extends ElementType>(tree: ReactNode, tag: T): ComponentProps<T>[] {
  const found: ComponentProps<T>[] = []
  Children.forEach(tree, child => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return
    if (child.type === tag) found.push(child.props as ComponentProps<T>)
    found.push(...controls(child.props.children, tag))
  })
  return found
}

function planner(hours = [8, 8, 0, 10, 8]) {
  const timezone = 'Europe/Prague'
  const days = hours.map((hour, i) => fixedOffsetDay('2026-06-0' + (i + 1), hour, timezone, 120))
  return openPlanner(days, timezone, {
    ...defaultScheduleFilter(2026), from: '2026-06-01', to: '2026-06-07', weekdays: [1, 2, 3, 4, 5],
  })
}

function openPlanner(days: HorizonYearDay[], timezone: string, filter: ScheduleFilter) {
  const year: HorizonYear = {
    year: Number(filter.from.slice(0, 4)), timezone, days, months: [], directMs: 0, shadedMs: 0,
  }
  let state: ScheduleState = { expanded: true, page: 0, show: 'All dates', filter }
  const render = () => HorizonSchedule({ year, state, onChange: next => { state = next }, onInspectDay: vi.fn() })
  const calendar = () => ScheduleCalendar(controls(render(), ScheduleCalendar)[0])
  const seasonal = () => SeasonalSchedule(controls(render(), SeasonalSchedule)[0])
  const click = (button: ComponentProps<'button'>) => button.onClick!({} as React.MouseEvent<HTMLButtonElement>)
  const change = (tree: ReactNode, index: number, value: string) =>
    controls(tree, 'select')[index].onChange!({ target: { value } } as React.ChangeEvent<HTMLSelectElement>)
  const submit = () => controls(render(), 'form')[0].onSubmit!({ preventDefault() {} } as React.SubmitEvent<HTMLFormElement>)
  submit()
  click(controls(calendar(), 'button')[0])
  return {
    submit,
    html: () => renderToStaticMarkup(calendar()),
    full: () => renderToStaticMarkup(render()),
    download: () => controls(calendar(), 'button')[1],
    save: () => click(controls(calendar(), 'button')[1]),
    edit: (index: number, value: string) => change(render(), index, value),
    plan: (value: string) => change(calendar(), 0, value),
    limit: (value: string) => change(calendar(), 1, value),
    date: (index: number, value: string) => controls(calendar(), 'input')[index].onChange!(
      { target: { value } } as React.ChangeEvent<HTMLInputElement>),
    toggleSeasonal: () => click(controls(seasonal(), 'button')[0]),
    chooseLimit: (n: number) => controls(seasonal(), 'input')[n].onChange!({} as React.ChangeEvent<HTMLInputElement>),
    seasonal: () => state.seasonal,
  }
}

function browser() {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-02T03:04:05Z'))
  const link = { href: '', download: '', click: vi.fn() }
  vi.stubGlobal('document', { createElement: vi.fn(() => link) })
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local')
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  return { link, create, revoke }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('previews local endpoints, duration and every skipped date without creating a file', () => {
  const { create } = browser()
  const html = planner().html()
  expect(html).toContain('3 events · 45 min each · Europe/Prague')
  expect(html).toContain('First: 2026-06-01 08:00 UTC+02:00 – 2026-06-01 08:45 UTC+02:00')
  expect(html).toContain('Last: 2026-06-05 08:00 UTC+02:00')
  expect(html).toContain('2 skipped')
  expect(html).toContain('2026-06-03 · Local date unavailable')
  expect(html).toContain('2026-06-04 · Night at start')
  expect(html).toContain('Weather is unknown')
  expect(create).not.toHaveBeenCalled()
})

it('tracks manual fixed starts independently of the best start and list filters', () => {
  const ui = planner()
  ui.edit(1, '10:00')
  ui.edit(2, 'Misses')
  expect(ui.html()).toContain('1 event · 45 min')
  expect(ui.html()).toContain('First: 2026-06-04 10:00 UTC+02:00')
  ui.edit(1, '08:15')
  expect(ui.download().disabled).toBe(true)
})

it('shares the seasonal comparison and limit in both directions without resetting the range', () => {
  const ui = planner()
  expect(ui.seasonal()).toBeUndefined()
  ui.plan('seasonal')
  const comparison = ui.seasonal()!.comparison
  expect(ui.html()).toContain('4 events')
  ui.date(0, '2026-06-04')
  ui.limit('0')
  expect(ui.seasonal()?.limit).toBe(0)
  expect(ui.html()).toContain('1 event ·')
  ui.toggleSeasonal()
  ui.chooseLimit(2)
  expect(ui.html()).toContain('2 events')
  expect(ui.html()).toContain('First: 2026-06-04 10:00')
  expect(ui.seasonal()?.comparison).toBe(comparison)
})

it('uses an already selected seasonal limit and restores the manual fixed start', () => {
  const ui = planner()
  ui.toggleSeasonal()
  ui.chooseLimit(0)
  ui.edit(1, '10:00')
  ui.plan('seasonal')
  expect(ui.html()).toContain('3 events')
  ui.plan('fixed')
  expect(ui.html()).toContain('1 event ·')
})

it.each([
  ['', '2026-06-05'], ['2026-06-05', '2026-06-01'],
  ['2026-05-31', '2026-06-07'], ['2026-06-01', '2026-06-08'],
])('blocks invalid or out-of-search dates %s to %s', (from, to) => {
  const { create } = browser()
  const ui = planner()
  ui.date(0, from)
  ui.date(1, to)
  expect(ui.html()).toContain('role="alert"')
  expect(ui.html()).not.toContain('First:')
  expect(ui.download().disabled).toBe(true)
  ui.save()
  expect(create).not.toHaveBeenCalled()
})

it('explains a range containing only unselected weekdays and disables download', () => {
  const ui = planner([8, 8, 8, 8, 8, 8, 8])
  ui.date(0, '2026-06-06')
  expect(ui.html()).toContain('No matching dates')
  expect(ui.html()).toContain('0 skipped')
  expect(ui.download().disabled).toBe(true)
})

it('keeps reasons available when the entire search has no matches', () => {
  const ui = planner([0])
  expect(ui.html()).toContain('Local date unavailable')
  expect(ui.html()).not.toContain('Seasonal')
  expect(ui.download().disabled).toBe(true)
})

it('removes the previous export on resubmission or a new duration', () => {
  const ui = planner()
  ui.plan('seasonal')
  ui.submit()
  expect(ui.full()).not.toContain('Download .ics')
  ui.edit(0, '15')
  expect(ui.full()).not.toContain('Calendar export')
})

it('downloads only the inclusive seasonal slice as a local Blob and releases its URL', async () => {
  const { create, link, revoke } = browser()
  const ui = planner()
  ui.plan('seasonal')
  ui.date(0, '2026-06-02')
  ui.date(1, '2026-06-04')
  expect(ui.html()).toContain('2 events')
  ui.save()
  expect(link.download).toBe('direct-sun.ics')
  expect(link.href).toBe('blob:local')
  expect(link.click).toHaveBeenCalledOnce()
  const file = create.mock.calls[0][0] as Blob
  expect(file.type).toBe('text/calendar;charset=utf-8')
  const text = await file.text()
  expect(text.match(/DTSTART:.+/g)).toEqual(['DTSTART:20260602T060000Z', 'DTSTART:20260604T080000Z'])
  expect(text.match(/DTEND:.+/g)).toEqual(['DTEND:20260602T064500Z', 'DTEND:20260604T084500Z'])
  expect(text).toContain('DTSTAMP:20260102T030405Z')
  expect(text).not.toContain('Prague')
  expect(revoke).not.toHaveBeenCalled()
  vi.runAllTimers()
  expect(revoke).toHaveBeenCalledWith('blob:local')
})

it('releases the URL after a failed click and lets the user retry', () => {
  const { link, revoke } = browser()
  const ui = planner()
  link.click.mockImplementationOnce(() => { throw new Error('blocked') })
  ui.save()
  expect(ui.html()).toContain('Could not create')
  vi.runAllTimers()
  expect(revoke).toHaveBeenCalledOnce()
  ui.save()
  expect(ui.html()).not.toContain('Could not create')
  vi.runAllTimers()
  expect(revoke).toHaveBeenCalledTimes(2)
})

// Read the downloaded bytes independently of Luxon and the calendar module.
// Only accept the simple VCALENDAR/VEVENT subset used for direct sun.
function readUtc(value: string) {
  const match = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(value)
  if (!match) throw new Error('Invalid UTC date-time: ' + value)
  const [, year, month, day, hour, minute, second] = match
  const iso = year + '-' + month + '-' + day + 'T' + hour + ':' + minute + ':' + second + '.000Z'
  const instant = new Date(iso)
  expect(instant.toISOString()).toBe(iso)
  return +instant
}

async function readDownload(blob: Blob) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await blob.arrayBuffer())
  const physical = text.split('\r\n')
  expect(physical.pop()).toBe('')
  const encoder = new TextEncoder()
  for (const line of physical) {
    if (!line || /[\r\n]/.test(line) || encoder.encode(line).length > 75) {
      throw new Error('Invalid calendar line: ' + line)
    }
  }
  const lines = text.replace(/\r\n[ \t]/g, '').trimEnd().split('\r\n')
  expect(lines.shift()).toBe('BEGIN:VCALENDAR')
  expect(lines.pop()).toBe('END:VCALENDAR')
  expect(lines.splice(0, 2).sort()).toEqual([expect.stringMatching(/^PRODID:.+/), 'VERSION:2.0'])

  const events = []
  let index = 0
  while (index < lines.length) {
    expect(lines[index++]).toBe('BEGIN:VEVENT')
    const fields = new Map<string, string>()
    while (index < lines.length && lines[index] !== 'END:VEVENT') {
      const line = lines[index++]
      const colon = line.indexOf(':')
      const key = line.slice(0, colon)
      if (colon < 1 || colon === line.length - 1 || fields.has(key)) throw new Error('Invalid event field: ' + line)
      fields.set(key, line.slice(colon + 1))
    }
    expect(lines[index++]).toBe('END:VEVENT')
    expect([...fields.keys()].sort()).toEqual(['DESCRIPTION', 'DTEND', 'DTSTAMP', 'DTSTART', 'SUMMARY', 'UID'])
    events.push({
      uid: fields.get('UID')!, stamp: readUtc(fields.get('DTSTAMP')!),
      start: readUtc(fields.get('DTSTART')!), end: readUtc(fields.get('DTEND')!),
    })
  }
  return events
}

it.each([
  ['2026-03-29', '01:45', '03:30', 60, 120, '00:45', '01:30'],
  ['2026-10-25', '02:30', '02:15', 120, 60, '00:30', '01:15'],
] as const)('keeps 45 elapsed minutes across the Prague offset change on %s', async (
  date, time, finish, before, after, utcStart, utcEnd,
) => {
  const { create } = browser()
  const timezone = 'Europe/Prague'
  const midnight = Date.parse(date + 'T00:00Z')
  const change = Date.parse(date + 'T01:00Z')
  const start = midnight - before * 60_000
  const originMs = midnight - after * 60_000
  const end = originMs + 86_400_000
  const windows = [{ start: new Date(start), end: new Date(end) }]
  const ui = openPlanner([{
    date, available: true, windows, daylight: windows, directMs: end - start, shadedMs: 0,
    timeline: { date, timezone, start: new Date(start), end: new Date(end), durationSeconds: (end - start) / 1000 },
    spans: [{ start, end: change, offset: before, originMs: start }, { start: change, end, offset: after, originMs }],
  }], timezone, { ...defaultScheduleFilter(2026), from: date, to: date, earliest: time, latest: time })
  const html = ui.html()
  expect(html).toContain('1 event · 45 min each · Europe/Prague')
  expect(html).toContain(`${date} ${time} UTC+0${before / 60}:00 – ${date} ${finish} UTC+0${after / 60}:00`)
  ui.save()
  const events = await readDownload(create.mock.calls[0][0] as Blob)
  expect(events).toMatchObject([{
    start: Date.parse(date + 'T' + utcStart + 'Z'), end: Date.parse(date + 'T' + utcEnd + 'Z'),
  }])
  vi.runAllTimers()
})

it.each([
  ['1890-06-01', 'Europe/Prague', 3464, '+00:57:44', '07:02:16', '07:47:16'],
  ['1880-06-06', 'America/New_York', -17762, '-04:56:02', '12:56:02', '13:41:02'],
] as const)('shows the full historical UTC offset on %s in %s', async (
  date, timezone, offsetSeconds, offset, utcStart, utcEnd,
) => {
  const { create } = browser()
  const day = fixedOffsetDay(date, 8, timezone, offsetSeconds / 60)
  const ui = openPlanner([day], timezone, {
    ...defaultScheduleFilter(Number(date.slice(0, 4))), from: date, to: date,
  })
  expect(ui.html()).toContain(`First: ${date} 08:00 UTC${offset} – ${date} 08:45 UTC${offset}`)
  ui.save()
  expect(await readDownload(create.mock.calls[0][0] as Blob)).toMatchObject([{
    start: Date.parse(date + 'T' + utcStart + 'Z'), end: Date.parse(date + 'T' + utcEnd + 'Z'),
  }])
})

it('shows local end seconds when the seasonal window crosses the 1916 Dublin rollback', async () => {
  const { create } = browser()
  const date = '1916-10-01'
  const timezone = 'Europe/Dublin'
  const start = Date.parse('1916-09-30T23:25:21Z')
  const change = Date.parse('1916-10-01T02:25:21Z')
  const end = Date.parse('1916-10-02T00:00:00Z')
  const windows = [{ start: new Date(start), end: new Date(end) }]
  const ui = openPlanner([{
    date, available: true, windows, daylight: windows, directMs: end - start, shadedMs: 0,
    timeline: { date, timezone, start: new Date(start), end: new Date(end), durationSeconds: (end - start) / 1000 },
    spans: [
      { start, end: change, offset: 34 + 39 / 60, originMs: start },
      { start: change, end, offset: 0, originMs: Date.parse('1916-10-01T00:00:00Z') },
    ],
  }], timezone, { ...defaultScheduleFilter(1916), from: date, to: date, earliest: '02:15', latest: '02:15' })
  ui.plan('seasonal')
  expect(ui.html()).toContain('Last: 1916-10-01 02:15 UTC+00:34:39 – 1916-10-01 02:25:21 UTC+00:00')
  ui.save()
  expect(await readDownload(create.mock.calls[0][0] as Blob)).toMatchObject([{
    start: Date.parse('1916-10-01T01:40:21Z'), end: change,
  }])
})

it('distinguishes different durations at the same start in the preview and the file', async () => {
  const { create } = browser()
  const days = [fixedOffsetDay('2026-06-06', 8, 'UTC', 0, 120)]
  for (const durationMinutes of [15, 120] as const) {
    const ui = openPlanner(days, 'UTC', { ...defaultScheduleFilter(2026), durationMinutes })
    expect(ui.html()).toContain('1 event · ' + durationMinutes + ' min each')
    ui.save()
  }
  const short = await readDownload(create.mock.calls[0][0] as Blob)
  const long = await readDownload(create.mock.calls[1][0] as Blob)
  const start = Date.UTC(2026, 5, 6, 8)
  expect(short).toMatchObject([{ start, end: Date.UTC(2026, 5, 6, 8, 15) }])
  expect(long).toMatchObject([{ start, end: Date.UTC(2026, 5, 6, 10) }])
  expect(short[0].uid).not.toBe(long[0].uid)
  vi.runAllTimers()
})

it('reads every downloaded leap-year interval and preserves identities across exports', async () => {
  const { create } = browser()
  const zone = 'Asia/Kolkata'
  const days = Array.from({ length: 366 }, (_, i) => {
    const date = new Date(Date.UTC(2028, 0, i + 1)).toISOString().slice(0, 10)
    return fixedOffsetDay(date, 8, zone, 330)
  })
  const ui = openPlanner(days, zone, {
    ...defaultScheduleFilter(2028), weekdays: [1, 2, 3, 4, 5, 6, 7], latest: '08:00',
  })
  const html = ui.html()
  expect(html).toContain('366 events · 45 min each · Asia/Kolkata')
  expect(html).toContain('0 skipped')
  expect(html).toContain('First: 2028-01-01 08:00 UTC+05:30 – 2028-01-01 08:45 UTC+05:30')
  expect(html).toContain('Last: 2028-12-31 08:00 UTC+05:30 – 2028-12-31 08:45 UTC+05:30')
  ui.save()
  const first = await readDownload(create.mock.calls[0][0] as Blob)
  expect(new Set(first.map(event => event.uid)).size).toBe(366)
  expect(first.map(({ start, end }) => [start, end])).toEqual(Array.from({ length: 366 }, (_, i) => [
    Date.UTC(2028, 0, i + 1, 2, 30), Date.UTC(2028, 0, i + 1, 3, 15),
  ]))
  expect(first.reduce((sum, event) => sum + event.end - event.start, 0) / 60_000).toBe(16_470)
  expect(new Set(first.map(event => event.stamp))).toEqual(new Set([Date.UTC(2026, 0, 2, 3, 4, 5)]))

  vi.setSystemTime(new Date('2026-01-03T12:00Z'))
  ui.save()
  const second = await readDownload(create.mock.calls[1][0] as Blob)
  expect(second).toEqual(first.map(event => ({ ...event, stamp: Date.UTC(2026, 0, 3, 12) })))
  vi.runAllTimers()
})

it('clips the chosen seasonal plan without optimizing the shorter range again', async () => {
  const { create } = browser()
  const ui = planner([8, 10, 10, 8, 8])
  expect(ui.html()).toContain('3 events')
  ui.plan('seasonal')
  expect(ui.html()).toContain('5 events')
  ui.limit('1')
  // With one change only 10,10,10,8,8 gets four hits. June 1 is lost.
  const html = ui.html()
  expect(html).toContain('4 events · 45 min')
  expect(html).toContain('First: 2026-06-02 10:00 UTC+02:00 – 2026-06-02 10:45 UTC+02:00')
  expect(html).toContain('Last: 2026-06-05 08:00 UTC+02:00 – 2026-06-05 08:45 UTC+02:00')
  ui.save()
  const events = await readDownload(create.mock.calls[0][0] as Blob)
  expect(events.map(({ start, end }) => [start, end])).toEqual([
    [Date.UTC(2026, 5, 2, 8), Date.UTC(2026, 5, 2, 8, 45)],
    [Date.UTC(2026, 5, 3, 8), Date.UTC(2026, 5, 3, 8, 45)],
    [Date.UTC(2026, 5, 4, 6), Date.UTC(2026, 5, 4, 6, 45)],
    [Date.UTC(2026, 5, 5, 6), Date.UTC(2026, 5, 5, 6, 45)],
  ])
  ui.date(1, '2026-06-01')
  expect(ui.html()).toContain('0 events')
  expect(ui.html()).toContain('2026-06-01 · Night at start')
  expect(ui.download().disabled).toBe(true)
  ui.save()
  expect(create).toHaveBeenCalledOnce()
  ui.limit('2')
  expect(ui.html()).toContain('1 event ·')
  expect(ui.download().disabled).toBe(false)
  vi.runAllTimers()
})

it.each(['fixed', 'seasonal'])('clears a failed download when the active %s plan changes outside the preview', plan => {
  const { link } = browser()
  const ui = planner()
  if (plan === 'seasonal') {
    ui.toggleSeasonal()
    ui.plan('seasonal')
  }
  link.click.mockImplementationOnce(() => { throw new Error('blocked') })
  ui.save()
  expect(ui.html()).toContain('Could not create')
  if (plan === 'seasonal') ui.chooseLimit(0)
  else ui.edit(1, '10:00')
  expect(ui.html()).toContain(plan === 'seasonal' ? '3 events' : '1 event ·')
  expect(ui.html()).not.toContain('Could not create')
})
