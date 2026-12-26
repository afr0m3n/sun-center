import { Children, isValidElement, type ComponentProps, type ElementType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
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
  const year: HorizonYear = {
    year: 2026, timezone: 'UTC', days: hours.map(juneDay), months: [], directMs: 0, shadedMs: 0,
  }
  let state: ScheduleState = {
    expanded: true, page: 0, show: 'All dates',
    filter: { ...defaultScheduleFilter(2026), weekdays: [1, 2, 3, 4, 5, 6, 7], latest: '10:00' },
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
