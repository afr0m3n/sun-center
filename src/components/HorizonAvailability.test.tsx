import { Children, isValidElement, useState, type ComponentProps, type ElementType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { createCivilDayTimeline } from '../astronomy/civilTimeline'
import { defaultAvailability, type AvailabilityFilter } from '../astronomy/horizonAvailability'
import { getHorizonWeek, type HorizonWeek, type MinimumWindowMinutes } from '../astronomy/horizonWeek'
import * as horizon from '../astronomy/horizon'
import { HorizonWeek as Planner, WeekPlan, WindowAction } from './HorizonWeek'

const location = {
  id: 'test', name: 'Balcony', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague',
}
const custom: AvailabilityFilter = { ...defaultAvailability, mode: 'custom', weekdays: [1] }
const days = Array.from({ length: 7 }, (_, index) => {
  const date = '2026-10-' + (19 + index)
  const timeline = createCivilDayTimeline(location, date)
  const start = index === 6 ? timeline.start : new Date(date + 'T14:40+02:00')
  const end = index === 6 ? timeline.end : new Date(date + 'T17:10+02:00')
  const longest = { date, start, end, durationMs: +end - +start }
  return { available: true as const, date, timeline, windows: [longest], windowCount: 1, totalMs: longest.durationMs, longest }
})
const week: HorizonWeek = { days, best: days[6].longest }

// The server renderer has no DOM. Read the actual handlers from the planner's JSX.
function propsFor<T extends ElementType>(root: ReactNode, type: T): ComponentProps<T>[] {
  const matches: ComponentProps<T>[] = []
  Children.forEach(root, child => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return
    if (child.type === type) matches.push(child.props as ComponentProps<T>)
    else matches.push(...propsFor(child.props.children, type))
  })
  return matches
}

function plan(filter: AvailabilityFilter, minimum: MinimumWindowMinutes = 0, site = location, source = week) {
  const onInspectDay = vi.fn()
  const onFilterChange = vi.fn()
  const onMinimumChange = vi.fn()
  const tree = WeekPlan({ location: site, week: source, filter, minimum, onFilterChange, onMinimumChange, onInspectDay })
  return { tree, html: renderToStaticMarkup(tree), onInspectDay, onFilterChange, onMinimumChange }
}

it('offers local availability controls and defaults to all seven days', () => {
  const { html } = plan(defaultAvailability)
  expect(html).toContain('Europe/Prague')
  expect(html).toContain('All day')
  expect(html).toContain('Custom range')
  expect(html).not.toContain('type="time"')
  expect(html.match(/type="checkbox" checked=""/g)).toHaveLength(7)
  for (const preset of ['All days', 'Weekdays', 'Weekend']) expect(html).toContain('>' + preset + '</button>')
  expect(html).toContain('Best window · 2026-10-25')
})

it('shows both totals and inspects the clipped local start after work', () => {
  const { html, tree, onInspectDay } = plan(custom, 60)
  expect(html).toContain('2h 30m 0s total')
  expect(html).toContain('1h 10m 0s eligible')
  expect(html).toContain('Best window · 2026-10-19 · 16:00:00 UTC+02:00 – 17:10:00 UTC+02:00')
  expect(html).toContain('14:40:00 UTC+02:00 – 17:10:00 UTC+02:00')
  expect(html.match(/Day not selected/g)).toHaveLength(6)
  const actions = propsFor(tree, WindowAction)
  expect(actions).toHaveLength(1)
  WindowAction(actions[0]).props.onClick()
  expect(onInspectDay).toHaveBeenCalledWith('2026-10-19', new Date('2026-10-19T14:00Z'))
})

it('keeps short intersections visible without adding to the eligible total', () => {
  const { html } = plan(custom, 120)
  expect(html).toContain('No window meets this minimum.')
  expect(html).toContain('Below minimum')
  expect(html.match(/>0s eligible</g)).toHaveLength(7)
  expect(html).not.toContain('aria-label="Inspect ')
})

it('distinguishes no days from hours outside the direct sun window', () => {
  expect(plan({ ...custom, weekdays: [] }).html).toContain('Select at least one day.')
  expect(plan({ ...custom, start: '18:30', end: '19:00' }).html).toContain('No direct sun during your available hours.')
})

it.each([
  ['', 'Enter both times'],
  ['16:00', 'Choose different start and end times'],
])('removes results and explains invalid end "%s"', (end, message) => {
  const { html } = plan({ ...custom, end })
  expect(html).toContain('role="alert"')
  expect(html).toContain(message)
  expect(html).not.toContain('Best window')
  expect(html).not.toContain('Best of the week')
  expect(html).not.toContain('aria-label="Inspect ')
})

it('plots both occurrences at their real offsets on the 25-hour band', () => {
  const filter: AvailabilityFilter = { ...custom, start: '02:15', end: '02:45', weekdays: [7] }
  const { html } = plan(filter, 30)
  expect(html).toContain('class="eligible" style="left:9%;width:2%"')
  expect(html).toContain('class="eligible" style="left:13%;width:2%"')
  expect(html).toContain('Best window · 2026-10-25 · 02:15:00 UTC+02:00')
  expect(html).toContain('aria-label="Inspect 2026-10-25 02:15:00 UTC+01:00')
  expect(plan(filter, 60).html.match(/Below minimum/g)).toHaveLength(2)
})

it('explains which parts of an overnight range belong to each date', () => {
  const overnight = { ...custom, start: '22:00', end: '02:00' }
  expect(plan(overnight).html).toContain('midnight to 02:00 and 22:00 to midnight')
  expect(plan({ ...overnight, end: '00:00' }).html).toContain('Each selected date includes 22:00 to midnight.')
})

it('resets the clock, days and minimum together', () => {
  const { tree, onFilterChange, onMinimumChange } = plan(custom, 120)
  const reset = propsFor(tree, 'button').find(button => button.children === 'Reset filters')
  reset!.onClick!({} as React.MouseEvent<HTMLButtonElement>)
  expect(onFilterChange).toHaveBeenCalledWith(defaultAvailability)
  expect(onMinimumChange).toHaveBeenCalledWith(0)
})

it('inspects distinct UTC instants for the same clipped clock reading', () => {
  const { tree, onInspectDay } = plan({ ...custom, weekdays: [7], start: '02:15', end: '02:45' }, 30)
  for (const action of propsFor(tree, WindowAction)) WindowAction(action).props.onClick()
  expect(onInspectDay.mock.calls).toEqual([
    ['2026-10-25', new Date('2026-10-25T00:15Z')],
    ['2026-10-25', new Date('2026-10-25T01:15Z')],
  ])
})

it('preserves skipped Friday in Apia and inspects Saturday without shifting its date', () => {
  const site = { ...location, timezone: 'Pacific/Apia', latitude: -14, longitude: -172 }
  const source = getHorizonWeek(site, '2011-12-30', horizon.createHorizonProfile([]))
  const range = { ...custom, start: '12:00', end: '13:00' }
  const friday = plan({ ...range, weekdays: [5] }, 0, site, source)
  expect(friday.html).toContain('2011-12-30</strong> · Local date unavailable')
  expect(friday.html).toContain('No selected date is available.')
  expect(friday.html).not.toContain('aria-label="Inspect ')
  const saturday = plan({ ...range, weekdays: [6] }, 60, site, source)
  const actions = propsFor(saturday.tree, WindowAction)
  expect(actions).toHaveLength(1)
  WindowAction(actions[0]).props.onClick()
  expect(saturday.onInspectDay).toHaveBeenCalledWith('2011-12-31', new Date('2011-12-30T22:00Z'))
})

it('reports polar night separately from unavailable dates or excluded hours', () => {
  const site = { ...location, timezone: 'Arctic/Longyearbyen', latitude: 80, longitude: 15 }
  const source = getHorizonWeek(site, '2026-12-18', horizon.createHorizonProfile([]))
  const { html } = plan(custom, 30, site, source)
  expect(html).toContain('No direct sun windows on the available dates.')
  expect(html.match(/>0s total</g)).toHaveLength(7)
  expect(html.match(/>0s eligible</g)).toHaveLength(7)
  expect(html).not.toContain('Local date unavailable')
  expect(html).not.toContain('aria-label="Inspect ')
})

it('reuses one open plan during a clock change and recomputes for station, date, profile and reset', () => {
  const flat = horizon.createHorizonProfile([])
  const high = horizon.createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 90 }])
  const moved = { ...location, longitude: 15 }
  const steps = [
    [location, '2026-01-05T10:00', flat, true],
    [location, '2026-01-05T10:00', flat, true],
    [location, '2026-01-05T11:00', flat, true],
    [moved, '2026-01-05T11:00', flat, true],
    [moved, '2026-01-06T11:00', flat, true],
    [moved, '2026-01-06T11:00', high, true],
    [moved, '2026-01-06T11:00', flat, false],
    [location, '2026-01-05T11:00', flat, false],
  ] as const
  const getDay = horizon.getHorizonDay
  const calls = vi.spyOn(horizon, 'getHorizonDay').mockImplementation((site, date, profile) =>
    getDay(site, date, profile, () => ({ azimuthDeg: 0, altitudeDeg: 20 })))
  const counts: number[] = []
  const winners: (string | undefined)[] = []
  // Unwrap memo for a single server render. Render-phase updates keep the
  // planner's real hook state alive while changing one input at a time.
  type RenderPlanner = (props: ComponentProps<typeof Planner>) => ReactNode
  const renderPlanner = (Planner as React.MemoExoticComponent<RenderPlanner>).type
  function Scenario() {
    const [index, advance] = useState(0)
    const [site, localTime, profile, expandNext] = steps[index]
    const tree = renderPlanner({ location: site, startDate: localTime.slice(0, 10), profile, onInspectDay: vi.fn() })
    const [toggle] = propsFor(tree, 'button')
    const [current] = propsFor(tree, WeekPlan)
    counts.push(calls.mock.calls.length)
    winners.push(current?.week.best?.date)
    if (toggle['aria-expanded'] !== expandNext) toggle.onClick!({} as React.MouseEvent<HTMLButtonElement>)
    if (index + 1 < steps.length) advance(index + 1)
    return tree
  }
  try {
    renderToStaticMarkup(<Scenario />)
    // No cached first day in this fixture, so each new week costs seven calls.
    expect(counts).toEqual([0, 7, 7, 14, 21, 28, 35, 35])
    expect(winners).toEqual([
      undefined, '2026-01-05', '2026-01-05', '2026-01-05', '2026-01-06', undefined, '2026-01-06', undefined,
    ])
    expect(calls.mock.calls.slice(7, 14).every(([site]) => site === moved)).toBe(true)
  } finally {
    calls.mockRestore()
  }
})
