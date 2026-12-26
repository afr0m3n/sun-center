import { Children, isValidElement, type ComponentProps, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { createHorizonProfile } from '../astronomy/horizon'
import { defaultScheduleFilter, type ScheduleFilter } from '../astronomy/horizonSchedule'
import { getHorizonYearDay, type HorizonYear, type HorizonYearDay } from '../astronomy/horizonYear'
import { HorizonSchedule, type ScheduleState } from './HorizonSchedule'

const station = { id: 'a', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague' }
const day = getHorizonYearDay(station, '2026-06-07', createHorizonProfile([]))
const year: HorizonYear = {
  year: 2026, timezone: station.timezone, days: [day], directMs: 0, shadedMs: 0, months: [],
}

// Exercise the controlled form's handlers without a browser, as in HorizonAvailability.
function controls<T extends 'button' | 'form' | 'select' | 'input'>(tree: ReactNode, tag: T): ComponentProps<T>[] {
  const found: ComponentProps<T>[] = []
  Children.forEach(tree, child => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return
    if (child.type === tag) found.push(child.props as ComponentProps<T>)
    found.push(...controls(child.props.children, tag))
  })
  return found
}

function planner(source = year, filter?: Partial<ScheduleFilter>) {
  let state: ScheduleState | undefined
  if (filter) state = {
    expanded: true, page: 0, show: 'All dates', filter: { ...defaultScheduleFilter(source.year), ...filter },
  }
  const onInspectDay = vi.fn()
  const render = () => HorizonSchedule({ year: source, state, onChange: next => { state = next }, onInspectDay })
  const buttons = () => controls(render(), 'button')
  return {
    html: () => renderToStaticMarkup(render()),
    buttons, onInspectDay,
    click: (button: ComponentProps<'button'>) => button.onClick!({} as React.MouseEvent<HTMLButtonElement>),
    submit: () => controls(render(), 'form')[0].onSubmit!({ preventDefault() {} } as React.SubmitEvent<HTMLFormElement>),
    change: (index: number, value: string) => controls(render(), 'select')[index].onChange!(
      { target: { value } } as React.ChangeEvent<HTMLSelectElement>),
  }
}

it('opens with two weekend days, offers six durations and waits for submission', () => {
  const ui = planner()
  expect(ui.html()).not.toContain('<form')
  ui.click(ui.buttons()[0])
  const html = ui.html()
  expect(html).toContain('Europe/Prague')
  expect(html.match(/checked=""/g)).toHaveLength(2)
  expect(html.match(/<option/g)).toHaveLength(6)
  expect(html).toContain('08:00')
  expect(html).toContain('12:00')
  expect(html).not.toContain('Inspect')
  ui.submit()
  expect(ui.html()).toContain('08:00 · 45 min · 1 of 1 dates match')
  expect(ui.buttons().filter(button => button['aria-pressed'] !== undefined)).toHaveLength(5)
})

it('switches between ranked and unranked starts', () => {
  const ui = planner(year, { earliest: '00:00' })
  ui.submit()
  ui.change(1, '00:00')
  expect(ui.html()).toContain('00:00 · 45 min · 0 of 1 dates match')
  expect(ui.html()).toContain('Night at start')
  ui.click(ui.buttons().find(button => button['aria-pressed'] === false)!)
  expect(ui.html()).toContain('1 of 1 dates match')
})

it('invalidates results on edits and restores defaults on reset', () => {
  const ui = planner(year, {})
  ui.submit()
  ui.change(0, '15')
  expect(ui.html()).not.toContain('Inspect')
  ui.submit()
  expect(ui.html()).toContain('08:00 · 15 min')
  ui.click(ui.buttons().find(button => button.children === 'Reset to weekends')!)
  expect(ui.html()).not.toContain('Inspect')
  ui.submit()
  expect(ui.html()).toContain('08:00 · 45 min')
})

it('explains an empty weekday selection without showing stale comparisons', () => {
  const ui = planner(year, { weekdays: [] })
  ui.submit()
  expect(ui.html()).toContain('role="alert">Choose at least one valid weekday.')
  expect(ui.html()).not.toContain('Compare any start')
})

it('includes skipped dates in monthly and overall counts, with no winner or Inspect', () => {
  const ui = planner({ ...year, year: 2011, timezone: 'Pacific/Apia', days: [{ date: '2011-12-30', available: false }] },
    { weekdays: [5] })
  ui.submit()
  const html = ui.html()
  expect(html).toContain('No start matches')
  expect(html).toContain('Unavailable dates included in total: 1')
  expect(html).toContain('Dec</strong> · 0 of 1 match · 1 unavailable')
  expect(html).toContain('2011-12-30 · Local date unavailable')
  expect(html).not.toContain('Inspect')
})

it('paginates selected dates and returns to the first page when filtering misses', () => {
  const days: HorizonYearDay[] = Array.from({ length: 10 }, (_, i) =>
    ({ date: '2026-05-' + (20 + i), available: false }))
  const ui = planner({ ...year, days: [...days, day] }, { weekdays: [1, 2, 3, 4, 5, 6, 7] })
  ui.submit()
  expect(ui.html()).toContain('Page 1 of 2')
  expect(ui.html()).not.toContain('Inspect')
  ui.click(ui.buttons().find(button => button.children === 'Next')!)
  expect(ui.html()).toContain('2026-06-07 · Match')
  ui.change(2, 'Misses')
  expect(ui.html()).toContain('Page 1 of 1 · 10 dates')
  expect(ui.html()).not.toContain('Inspect')
  ui.change(2, 'Matches')
  expect(ui.html()).toContain('2026-06-07 · Match')
})

it('shows a missing spring time and both autumn offsets with exact Today targets', () => {
  const days = ['2026-03-29', '2026-10-25'].map(date => getHorizonYearDay(station, date, createHorizonProfile([])))
  const ui = planner({ ...year, days }, { earliest: '02:30', latest: '02:30' })
  ui.submit()
  const html = ui.html()
  expect(html).toContain('2026-03-29 · Local time does not exist')
  expect(html).toContain('Preferred · Night at start')
  expect(html).toContain('Inspect 02:30 UTC+02:00')
  expect(html).toContain('Inspect 02:30 UTC+01:00')
  ui.buttons().filter(button => button['aria-label']?.startsWith('Inspect')).forEach(ui.click)
  expect(ui.onInspectDay.mock.calls).toEqual([
    ['2026-10-25', new Date('2026-10-25T00:30Z')],
    ['2026-10-25', new Date('2026-10-25T01:30Z')],
  ])
})

it('does not round a short window up to the requested duration', () => {
  if (!day.available) throw new Error(day.date)
  const windows = [{ start: new Date('2026-06-07T06:00Z'), end: new Date('2026-06-07T06:44:59.999Z') }]
  const ui = planner({ ...year, days: [{ ...day, windows }] }, { latest: '08:00' })
  ui.submit()
  expect(ui.html()).toContain('Sun window too short · 44 min 59.999 s')
  expect(ui.html()).not.toContain('Best starts')
})

it('separates a shaded start from a session that would cross midnight', () => {
  if (!day.available) throw new Error(day.date)
  const { start, end } = day.timeline
  const windows = [{ start: new Date(+end - 15 * 60_000), end }]
  const ui = planner({ ...year, days: [{ ...day, daylight: [{ start, end }], windows }] },
    { earliest: '23:30', latest: '23:45' })
  ui.submit()
  expect(ui.html()).toContain('Shaded at start · 0 min')
  ui.change(1, '23:45')
  expect(ui.html()).toContain('Would cross the end of the day · 15 min')
})

it('prefers the second Lord Howe start when only that occurrence gets 45 minutes', () => {
  const timezone = 'Australia/Lord_Howe'
  const date = '2026-04-05'
  const sunday = getHorizonYearDay({ ...station, timezone }, date, createHorizonProfile([]))
  if (!sunday.available) throw new Error(date)
  const windows = [{ start: new Date('2026-04-04T15:15Z'), end: new Date('2026-04-04T16:00Z') }]
  const days = [{ ...sunday, windows, daylight: windows, directMs: 45 * 60_000, shadedMs: 0 }]
  const ui = planner({ ...year, timezone, days }, { earliest: '01:45', latest: '01:45' })
  ui.submit()
  const html = ui.html()
  expect(html).toContain('01:45 · 45 min · 1 of 1 dates match')
  expect(html).toContain('Night at start · 0 min')
  expect(html).toContain('Preferred · Match · 45 min')
  const inspect = ui.buttons().filter(button => button['aria-label']?.startsWith('Inspect'))
  expect(inspect.map(button => button['aria-label'])).toEqual([
    'Inspect 2026-04-05 01:45 UTC+11:00 in Today',
    'Inspect 2026-04-05 01:45 UTC+10:30 in Today',
  ])
  inspect.forEach(ui.click)
  expect(ui.onInspectDay.mock.calls).toEqual([
    [date, new Date('2026-04-04T14:45Z')],
    [date, new Date('2026-04-04T15:15Z')],
  ])
  ui.change(2, 'Misses')
  expect(ui.html()).toContain('No dates to show.')
  expect(ui.html()).not.toContain('Inspect')
})
