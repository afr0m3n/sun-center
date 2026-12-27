import { Children, isValidElement, type ComponentProps, type ElementType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultScheduleFilter } from '../astronomy/horizonSchedule'
import type { HorizonYear, HorizonYearDay } from '../astronomy/horizonYear'
import { HorizonSchedule, type ScheduleState } from './HorizonSchedule'
import { ScheduleCalendar } from './ScheduleCalendar'
import { SeasonalSchedule } from './SeasonalSchedule'

// In June, Prague is two hours ahead of UTC. Each window fits exactly one start.
function juneDay(hour: number, index: number): HorizonYearDay {
  const date = '2026-06-0' + (index + 1)
  if (!hour) return { date, available: false }
  const start = new Date(date + 'T00:00+02:00')
  const end = new Date(+start + 86_400_000)
  const at = +start + hour * 3_600_000
  const directMs = 45 * 60_000
  const windows = [{ start: new Date(at), end: new Date(at + directMs) }]
  return {
    date, available: true, timeline: { date, timezone: 'Europe/Prague', start, end, durationSeconds: 86400 },
    spans: [{ start: +start, end: +end, offset: 120, originMs: +start }],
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
  const year: HorizonYear = {
    year: 2026, timezone: 'Europe/Prague', days: hours.map(juneDay), months: [], directMs: 0, shadedMs: 0,
  }
  let state: ScheduleState = {
    expanded: true, page: 0, show: 'All dates',
    filter: { ...defaultScheduleFilter(2026), from: '2026-06-01', to: '2026-06-07', weekdays: [1, 2, 3, 4, 5] },
  }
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
