import { Children, isValidElement, type ComponentProps, type ElementType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { createCivilDayTimeline } from '../astronomy/civilTimeline'
import { offsetSpans } from '../astronomy/horizonAvailability'
import * as regular from '../astronomy/horizonSchedule'
import * as seasonal from '../astronomy/seasonalSchedule'
import { defaultScheduleFilter } from '../astronomy/horizonSchedule'
import type { HorizonYear, HorizonYearDay } from '../astronomy/horizonYear'
import { HorizonSchedule, type ScheduleState } from './HorizonSchedule'
import { SeasonalSchedule } from './SeasonalSchedule'

// Each window fits exactly one start. The intermediate quarter hours all miss.
function juneDay(hour: number, index: number): HorizonYearDay {
  const date = '2026-06-' + String(index + 1).padStart(2, '0')
  if (!hour) return { date, available: false }
  const originMs = Date.parse(date + 'T00:00Z')
  const start = new Date(originMs)
  const end = new Date(originMs + 86_400_000)
  const at = originMs + hour * 3_600_000
  const directMs = 45 * 60_000
  const windows = [{ start: new Date(at), end: new Date(at + directMs) }]
  return {
    date, available: true, timeline: { date, timezone: 'UTC', start, end, durationSeconds: 86400 },
    spans: [{ start: +start, end: +end, offset: 0, originMs }],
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

function planner(hours = [8, 8, 10, 10, 10, 8, 8]) {
  return stationPlanner('UTC', hours.map(juneDay), '08:00', '10:00')
}

function stationPlanner(timezone: string, days: HorizonYearDay[], earliest: string, latest: string) {
  const year: HorizonYear = {
    year: Number(days[0].date.slice(0, 4)), timezone, days, months: [], directMs: 0, shadedMs: 0,
  }
  let state: ScheduleState = {
    expanded: true, page: 0, show: 'All dates',
    filter: { ...defaultScheduleFilter(year.year), weekdays: [1, 2, 3, 4, 5, 6, 7], earliest, latest },
  }
  const onInspectDay = vi.fn()
  const render = () => HorizonSchedule({ year, state, onChange: next => { state = next }, onInspectDay })
  const detail = () => SeasonalSchedule(controls(render(), SeasonalSchedule)[0])
  const submit = () => controls(render(), 'form')[0].onSubmit!({ preventDefault() {} } as React.SubmitEvent<HTMLFormElement>)
  const click = (button: ComponentProps<'button'>) => button.onClick!({} as React.MouseEvent<HTMLButtonElement>)
  const select = (element: ComponentProps<'select'>, value: string) =>
    element.onChange!({ target: { value } } as React.ChangeEvent<HTMLSelectElement>)
  submit()
  return {
    submit, onInspectDay, read: () => state,
    html: () => renderToStaticMarkup(render()),
    seasonalHtml: () => renderToStaticMarkup(detail()),
    toggle: () => click(controls(detail(), 'button')[0]),
    limit: (n: number) => controls(detail(), 'input')[n].onChange!({} as React.ChangeEvent<HTMLInputElement>),
    show: (value: string) => select(controls(detail(), 'select')[0], value),
    edit: (index: number, value: string) => select(controls(render(), 'select')[index], value),
    next: () => click(controls(detail(), 'button').find(item => item.children === 'Next seasonal dates')!),
    inspect: () => controls(detail(), 'button').filter(item => item['aria-label']?.startsWith('Inspect')).forEach(click),
  }
}

it('opens on two changes with the four scores and inclusive start ranges', () => {
  const ui = planner()
  expect(ui.read().seasonal).toBeUndefined()
  expect(ui.html()).toContain('Seasonal sun plan')
  expect(ui.html()).not.toContain('Maximum start time changes')
  ui.toggle()
  expect(ui.read().seasonal?.limit).toBe(2)
  const html = ui.html()
  expect(html.match(/\d\/7 matches/g)).toEqual(['4/7 matches', '5/7 matches', '7/7 matches', '7/7 matches'])
  expect(html).toContain('7 of 7 dates match · 2 changes used')
  expect(html).toContain('10:00</strong><span>2026-06-03 to 2026-06-05</span><span>3 of 3 match')
  expect(html).toContain('08:00</strong><span>2026-06-06 to 2026-06-07')
})

it('compares with the best fixed start before and after a manual selection', () => {
  const ui = planner()
  ui.edit(1, '08:15')
  ui.toggle()
  ui.limit(1)
  expect(ui.html()).toContain('3 gained · 2 lost · Net gain 1 day')
  ui.edit(1, '10:00')
  expect(ui.html()).toContain('Best fixed start 08:00 · 4 of 7 dates match')
  expect(ui.html()).toContain('10:00 · 45 min · 3 of 7 dates match')
  expect(ui.read().seasonal?.limit).toBe(1)
})

it('reuses both searches through repeated limit changes and collapse', () => {
  const ui = planner()
  ui.toggle()
  const { result, seasonal } = ui.read()
  for (const limit of [0, 3, 1, 0, 2, 3]) ui.limit(limit)
  ui.toggle()
  ui.toggle()
  expect(ui.read().result).toBe(result)
  expect(ui.read().seasonal?.comparison).toBe(seasonal?.comparison)
  expect(ui.read().seasonal?.limit).toBe(3)
  expect(ui.html()).toContain('2 changes used')
})

it('filters gains and losses with both outcomes and exact Inspect callbacks', () => {
  const ui = planner()
  ui.toggle()
  ui.limit(1)
  ui.show('gained')
  expect(ui.html()).toContain('2026-06-03 · Gained')
  expect(ui.html()).not.toContain('2026-06-06 · Lost')
  ui.show('lost')
  expect(ui.html()).toContain('2026-06-06 · Lost')
  expect(ui.html()).toContain('Fixed 08:00 · Match · 45 min')
  expect(ui.html()).toContain('Seasonal 10:00 · Night at start · 0 min')
  ui.inspect()
  expect(ui.onInspectDay.mock.calls).toEqual(['2026-06-06', '2026-06-07'].flatMap(date =>
    ['08:00', '10:00'].map(time => [date, new Date(date + 'T' + time + 'Z')])))
})

it('keeps unavailable dates in coverage with no Inspect for either start', () => {
  const ui = planner([8, 0, 10])
  ui.toggle()
  ui.show('missed')
  expect(ui.html()).toContain('2 of 3 dates match · 1 change used')
  expect(ui.html()).toContain('2026-06-02 · Still missed')
  expect(ui.html()).toContain('Seasonal 10:00 · Local date unavailable')
  ui.inspect()
  expect(ui.onInspectDay).not.toHaveBeenCalled()
})

it('resets the seasonal page independently on category or limit changes', () => {
  const ui = planner([8, ...Array(12).fill(0)])
  ui.toggle()
  ui.next()
  expect(ui.html()).toContain('Page 2 of 2 · 13 dates')
  expect(ui.read().page).toBe(0)
  ui.show('missed')
  expect(ui.html()).toContain('Page 1 of 2 · 12 dates')
  ui.next()
  ui.limit(0)
  expect(ui.read().seasonal?.page).toBe(0)
  ui.show('lost')
  expect(ui.html()).toContain('No seasonal dates to show.')
})

it('drops cached plans and pages on resubmission and filter edits', () => {
  const ui = planner([8, ...Array(12).fill(0)])
  ui.toggle()
  ui.next()
  ui.submit()
  expect(ui.read().seasonal).toBeUndefined()
  ui.toggle()
  expect(ui.read().seasonal?.page).toBe(0)
  ui.edit(0, '15')
  expect(ui.read().seasonal).toBeUndefined()
  expect(ui.html()).not.toContain('Seasonal sun plan')
})

it('leaves the fixed comparison available without offering a zero-match plan', () => {
  const ui = planner([12])
  expect(ui.html()).toContain('Compare any start')
  expect(ui.html()).not.toContain('Seasonal sun plan')
})

// Use real civil clock spans with synthetic 45-minute windows at known UTC instants.
function localDay(timezone: string, date: string, at?: string): HorizonYearDay {
  const timeline = createCivilDayTimeline({
    id: 'test', name: 'Test', latitude: 0, longitude: 0, elevationMeters: null, timezone,
  }, date)
  const spans = Array.from(offsetSpans(timeline), span => ({
    ...span, originMs: Date.parse(date + 'T00:00Z') - span.offset * 60_000,
  }))
  const directMs = at ? 45 * 60_000 : 0
  const windows = at ? [{ start: new Date(at), end: new Date(Date.parse(at) + directMs) }] : []
  return { date, available: true, timeline, spans, windows, daylight: windows, directMs, shadedMs: 0 }
}

it.each([
  {
    zone: 'Europe/Prague', earliest: '01:30', latest: '02:30',
    previous: '2026-10-24', start: '2026-10-23T23:30Z', date: '2026-10-25',
    fixed: '2026-10-24T23:30Z', first: '2026-10-25T00:30Z', second: '2026-10-25T01:30Z',
    before: '+02:00', after: '+01:00',
  },
  {
    zone: 'Australia/Lord_Howe', earliest: '01:00', latest: '01:45',
    previous: '2026-04-04', start: '2026-04-03T14:00Z', date: '2026-04-05',
    fixed: '2026-04-04T14:00Z', first: '2026-04-04T14:45Z', second: '2026-04-04T15:15Z',
    before: '+11:00', after: '+10:30',
  },
])('inspects both seasonal offsets in $zone when only the second occurrence wins', scenario => {
  const { zone, previous, start, date, fixed, first, second, earliest, latest, before, after } = scenario
  const ui = stationPlanner(zone, [localDay(zone, previous, start), localDay(zone, date, second)], earliest, latest)
  ui.toggle()
  ui.show('gained')
  const html = ui.seasonalHtml()
  expect(html).toContain('2 of 2 dates match · 1 change used')
  expect(html).toContain('Preferred · Match · 45 min')
  expect(html).toContain(`Inspect ${date} ${latest} UTC${before} in Today`)
  expect(html).toContain(`Inspect ${date} ${latest} UTC${after} in Today`)
  ui.inspect()
  expect(ui.onInspectDay.mock.calls).toEqual([fixed, first, second].map(instant => [date, new Date(instant)]))
})

it('offers only the real fixed instant when a seasonal start falls in the Prague spring gap', () => {
  const zone = 'Europe/Prague'
  const ui = stationPlanner(zone, [
    localDay(zone, '2026-03-28', '2026-03-28T00:30Z'),
    localDay(zone, '2026-03-29'),
    localDay(zone, '2026-03-30', '2026-03-30T00:30Z'),
  ], '01:30', '02:30')
  ui.toggle()
  ui.show('missed')
  expect(ui.seasonalHtml()).toContain('Seasonal 02:30 · Local time does not exist')
  ui.inspect()
  expect(ui.onInspectDay.mock.calls).toEqual([['2026-03-29', new Date('2026-03-29T00:30Z')]])
})

it('changes on the skipped Apia date without inventing a local occurrence', () => {
  const zone = 'Pacific/Apia'
  const ui = stationPlanner(zone, [
    localDay(zone, '2011-12-29', '2011-12-29T18:00Z'),
    { date: '2011-12-30', available: false },
    localDay(zone, '2011-12-31', '2011-12-30T20:00Z'),
  ], '08:00', '10:00')
  ui.toggle()
  ui.show('missed')
  const html = ui.seasonalHtml()
  expect(html).toContain('2 of 3 dates match · 1 change used')
  expect(html).toContain('Unavailable dates included in total: 1')
  expect(html).toContain('10:00</strong><span>2011-12-30 to 2011-12-31')
  expect(html).toContain('2011-12-30 · Still missed')
  ui.inspect()
  expect(ui.onInspectDay).not.toHaveBeenCalled()
  ui.show('gained')
  ui.inspect()
  expect(ui.onInspectDay.mock.calls).toEqual([
    ['2011-12-31', new Date('2011-12-30T18:00Z')], ['2011-12-31', new Date('2011-12-30T20:00Z')],
  ])
})

it('inspects just the last gained date on page two after changing the manual comparison', () => {
  const ui = planner([...Array(11).fill(8), ...Array(11).fill(10)])
  ui.toggle()
  ui.limit(1)
  ui.show('gained')
  ui.next()
  ui.edit(1, '08:15')
  ui.inspect()
  expect(ui.onInspectDay.mock.calls).toEqual([
    ['2026-06-22', new Date('2026-06-22T08:00Z')], ['2026-06-22', new Date('2026-06-22T10:00Z')],
  ])
})

it('runs each search only once through repeated limit changes and reopening', () => {
  const fixedSearch = vi.spyOn(regular, 'getHorizonSchedule')
  const seasonalSearch = vi.spyOn(seasonal, 'getSeasonalSchedule')
  try {
    const ui = planner()
    expect(seasonalSearch).not.toHaveBeenCalled()
    ui.toggle()
    for (let i = 0; i < 20; i++) ui.limit(i % 4)
    ui.toggle()
    ui.toggle()
    expect(ui.seasonalHtml()).toContain('7 of 7 dates match · 2 changes used')
    expect(fixedSearch).toHaveBeenCalledOnce()
    expect(seasonalSearch).toHaveBeenCalledOnce()
    expect(seasonalSearch.mock.calls[0][0]).toBe(fixedSearch.mock.results[0].value)
  } finally {
    fixedSearch.mockRestore()
    seasonalSearch.mockRestore()
  }
})
