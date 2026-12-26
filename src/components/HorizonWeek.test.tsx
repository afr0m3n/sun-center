import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { createInspectDayTransition } from '../astronomy/explorerState'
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
    <WeekPlan week={week} location={location} minimum={minimum} onMinimumChange={vi.fn()} onInspectDay={vi.fn()} />,
  )
  return { calls, week, html }
}

it('starts collapsed without calculating the other days', () => {
  const calls = vi.spyOn(horizon, 'getHorizonDay')
  const html = renderToStaticMarkup(<HorizonWeek location={location} firstDay={firstDay}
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
  expect(hour.match(/<button/g)).toHaveLength(1)
  expect(hour).toContain('aria-label="Inspect 2026-10-25 02:30:00 UTC+02:00')
  const twoHours = html(120)
  expect(twoHours).toContain('No window meets this minimum.')
  expect(twoHours).not.toContain('Best of the week')
  expect(twoHours).not.toContain('<button')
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
  const html = renderToStaticMarkup(<HorizonWeek location={location} firstDay={firstDay}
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
    return renderToStaticMarkup(<HorizonWeek location={location} profile={skyline}
      firstDay={syntheticDay(location, date, skyline)} onInspectDay={vi.fn()} />)
  }
  const blocked = render(high)
  expect(blocked).toContain('No direct sun windows on the available dates.')
  expect(blocked.match(/0 windows/g)).toHaveLength(7)
  expect(blocked).not.toContain('aria-label="Inspect ')
  expect(render(profile).match(/aria-label="Inspect /g)).toHaveLength(3)
})
