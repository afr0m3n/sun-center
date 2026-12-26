import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { createInspectDayTransition } from '../astronomy/explorerState'
import { defaultAvailability } from '../astronomy/horizonAvailability'
import * as horizon from '../astronomy/horizon'
import { getHorizonWeek, type MinimumWindowMinutes } from '../astronomy/horizonWeek'
import { HorizonWeek, WeekPlan, WindowAction } from './HorizonWeek'

// The server renderer has no DOM events. Schedule state changes during render,
// preserving React's own state and memoization between passes.
const driveState = vi.hoisted(() => vi.fn<(value: unknown, update: (next: unknown) => void) => void>())
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return {
    ...react,
    useState(initial: unknown) {
      const state = react.useState(initial)
      driveState(...state)
      return state
    },
  }
})

const location = { id: 'a', name: 'Balcony', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague' }
const profile = horizon.createHorizonProfile([])
const date = '2026-10-24'
const start = Date.parse('2026-10-25T00:30:00.123Z')
const intervals = [
  [Date.parse('2026-10-24T08:00:00Z'), 30],
  [Date.parse('2026-10-24T10:00:00Z'), 45],
  [start, 60],
]
const actualDay = horizon.getHorizonDay
const syntheticDay: typeof actualDay = (site, label, skyline) =>
  actualDay(site, label, skyline, (_, time) => ({
    azimuthDeg: 0,
    altitudeDeg: intervals.some(([from, minutes]) => +time >= from && +time < from + minutes * 60_000) ? 20 : -1,
  }))
const firstDay = syntheticDay(location, date, profile)

afterEach(() => {
  driveState.mockReset()
  vi.restoreAllMocks()
})

function planner() {
  const calls = vi.spyOn(horizon, 'getHorizonDay').mockImplementation(syntheticDay)
  const week = getHorizonWeek(location, date, profile, firstDay)
  const html = (minimum: MinimumWindowMinutes) => renderToStaticMarkup(
    <WeekPlan filter={defaultAvailability} onFilterChange={vi.fn()}
      week={week} location={location} minimum={minimum} onMinimumChange={vi.fn()} onInspectDay={vi.fn()} />,
  )
  return { calls, week, html }
}

it('starts collapsed without calculating the other days', () => {
  const calls = vi.spyOn(horizon, 'getHorizonDay')
  const html = renderToStaticMarkup(<HorizonWeek location={location} startDate={date} firstDay={firstDay}
    profile={profile} onInspectDay={vi.fn()} />)
  expect(html).toContain('aria-expanded="false"')
  expect(html).not.toContain('Minimum continuous sun')
  expect(calls).not.toHaveBeenCalled()
})

it('shows seven local dates and ranks the continuous hour above the 75-minute day', () => {
  const { html } = planner()
  const plan = html(0)
  expect(plan).toContain('Balcony · Europe/Prague · 2026-10-24 – 2026-10-30')
  expect(plan.match(/<li>/g)).toHaveLength(7)
  expect(plan).toContain('1h 15m 0s total')
  expect(plan).toContain('2 windows')
  expect(plan).toContain('Best window · 2026-10-25 · 02:30:00 UTC+02:00 – 02:30:00 UTC+01:00 · 1h 0m 0s')
  expect(plan).toContain('25h day')
  expect(plan).toContain('width:4%')
  expect(plan.match(/aria-label="Inspect /g)).toHaveLength(3)
})

it('includes exact thresholds and keeps all bands and totals when nothing qualifies', () => {
  const { html, calls } = planner()
  expect(html(30).match(/class="eligible"/g)).toHaveLength(3)
  const hour = html(60)
  expect(hour.match(/class="eligible"/g)).toHaveLength(1)
  expect(hour.split('<ol class="week-days">')[1].match(/<button/g)).toHaveLength(1)
  expect(hour).toContain('aria-label="Inspect 2026-10-25 02:30:00 UTC+02:00')
  const twoHours = html(120)
  expect(twoHours).toContain('No window meets this minimum.')
  expect(twoHours).not.toContain('Best of the week')
  expect(twoHours.split('<ol class="week-days">')[1]).not.toContain('<button')
  expect(twoHours.match(/style="left:/g)).toHaveLength(3)
  expect(twoHours).toContain('1h 15m 0s total')
  expect(calls).toHaveBeenCalledTimes(6)
})

it('passes the exact start in the first occurrence of the repeated hour to Today', () => {
  const { week } = planner()
  const onInspectDay = vi.fn((label: string, instant: Date) => createInspectDayTransition(location, label, instant))
  const button = WindowAction({ window: week.best!, zone: location.timezone, onInspectDay })
  button.props.onClick()
  expect(onInspectDay).toHaveReturnedWith({
    view: 'today', timeMode: 'inspect', selectedDate: '2026-10-25', inspectedInstant: new Date(start),
  })
})

it('calculates only six days across opening and changing the minimum twice', () => {
  const calls = vi.spyOn(horizon, 'getHorizonDay').mockImplementation(syntheticDay)
  const counts: number[] = []
  driveState.mockImplementation((value, update) => {
    if (value === false) update(true)
    if (typeof value === 'number') {
      counts.push(calls.mock.calls.length)
      if (counts.length === 2) update(30)
      if (counts.length === 3) update(60)
    }
  })
  const html = renderToStaticMarkup(<HorizonWeek location={location} startDate={date} firstDay={firstDay}
    profile={profile} onInspectDay={vi.fn()} />)
  expect(counts).toEqual([0, 0, 6, 6])
  expect(html.match(/class="eligible"/g)).toHaveLength(1)
  expect(calls).toHaveBeenCalledTimes(6)
})

it('uses the active skyline for every day, including after a flat reset', () => {
  vi.spyOn(horizon, 'getHorizonDay').mockImplementation(syntheticDay)
  driveState.mockImplementation((value, update) => {
    if (value === false) update(true)
  })
  const high = horizon.createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 90 }])
  function render(skyline: horizon.HorizonProfile) {
    return renderToStaticMarkup(<HorizonWeek location={location} startDate={date} profile={skyline}
      firstDay={syntheticDay(location, date, skyline)} onInspectDay={vi.fn()} />)
  }
  const blocked = render(high)
  expect(blocked).toContain('No direct sun windows on the available dates.')
  expect(blocked.match(/0 windows/g)).toHaveLength(7)
  expect(blocked).not.toContain('aria-label="Inspect ')
  expect(render(profile).match(/aria-label="Inspect /g)).toHaveLength(3)
})

function renderIntervals(zone: string, label: string, from: string, durationMs: number, minimum: MinimumWindowMinutes = 0) {
  const site = { ...location, timezone: zone }
  const startMs = Date.parse(from)
  vi.spyOn(horizon, 'getHorizonDay').mockImplementation((station, day, skyline) =>
    actualDay(station, day, skyline, (_, time) => ({
      azimuthDeg: 0, altitudeDeg: +time >= startMs && +time < startMs + durationMs ? 20 : -1,
    })))
  const week = getHorizonWeek(site, label, profile)
  const html = renderToStaticMarkup(
    <WeekPlan filter={defaultAvailability} onFilterChange={vi.fn()}
      week={week} location={site} minimum={minimum} onMinimumChange={vi.fn()} onInspectDay={vi.fn()} />,
  )
  return { week, html }
}

it('positions one elapsed hour across the Prague spring gap on a 23-hour band', () => {
  const { html } = renderIntervals(location.timezone, '2026-03-29', '2026-03-29T00:30:00Z', 3_600_000)
  expect(html).toContain('01:30:00 UTC+01:00 – 03:30:00 UTC+02:00 · 1h 0m 0s')
  expect(html).toContain('23h day')
  expect(html).toContain('left:6.5217')
  expect(html).toContain('width:4.3478')
})

it('splits midnight into two equal windows and labels the exclusive next-day end', () => {
  const { week, html } = renderIntervals('UTC', '2026-12-31', '2026-12-31T23:30:00Z', 3_600_000, 60)
  expect(week.days.slice(0, 2).map(day => day.available && day.totalMs)).toEqual([1_800_000, 1_800_000])
  expect(week.best).toMatchObject({ date: '2026-12-31', durationMs: 1_800_000 })
  expect(html).toContain('23:30:00 UTC+00:00 – 2027-01-01 00:00:00 UTC+00:00')
  expect(html).toContain('No window meets this minimum.')
  expect(html.split('<ol class="week-days">')[1]).not.toContain('<button')
})

it('keeps a quarter-hour offset in the accessible name and includes exactly two hours', () => {
  const { html } = renderIntervals('Asia/Kathmandu', '2026-01-12', '2026-01-12T00:15:00Z', 7_200_000, 120)
  expect(html).toContain('aria-label="Inspect 2026-01-12 06:00:00 UTC+05:45 – 08:00:00 UTC+05:45"')
})

it('explains why a rounded 30 minutes can fall short of the minimum', () => {
  const { html } = renderIntervals('UTC', date, '2026-10-24T08:00:00Z', 1_799_999, 30)
  expect(html).toContain('30m 0s total')
  expect(html).toContain('before rounding')
  expect(html).toContain('Below minimum')
  expect(html.split('<ol class="week-days">')[1]).not.toContain('<button')
})

it('opens on a skipped date without inventing a first day or losing the next one', () => {
  const station = { ...location, timezone: 'Pacific/Apia' }
  const calls = vi.spyOn(horizon, 'getHorizonDay').mockImplementation(syntheticDay)
  driveState.mockImplementation((value, update) => {
    if (value === false) update(true)
  })
  const html = renderToStaticMarkup(<HorizonWeek location={station} startDate="2011-12-30"
    profile={profile} onInspectDay={vi.fn()} />)
  expect(html).toContain('2011-12-30</strong> · Local date unavailable</li>')
  expect(html.match(/<li>/g)).toHaveLength(7)
  expect(calls.mock.calls.map(([, day]) => day)).toEqual([
    '2011-12-31', '2012-01-01', '2012-01-02', '2012-01-03', '2012-01-04', '2012-01-05',
  ])
})

it('reuses the week across time range, weekday and reset changes', () => {
  const calls = vi.spyOn(horizon, 'getHorizonDay').mockImplementation(syntheticDay)
  const counts: number[] = []
  driveState.mockImplementation((value, update) => {
    if (value === false) update(true)
    if (typeof value === 'object' && value !== null && 'mode' in value) {
      counts.push(calls.mock.calls.length)
      if (counts.length === 2) update({ ...defaultAvailability, mode: 'custom' })
      if (counts.length === 3) update({ ...value, weekdays: [6, 7] })
      if (counts.length === 4) update(defaultAvailability)
    }
  })
  const html = renderToStaticMarkup(<HorizonWeek location={location} startDate={date} firstDay={firstDay}
    profile={profile} onInspectDay={vi.fn()} />)
  expect(counts).toEqual([0, 0, 6, 6, 6])
  expect(html.match(/aria-label="Inspect /g)).toHaveLength(3)
  expect(calls).toHaveBeenCalledTimes(6)
})
