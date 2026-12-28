import { Children, isValidElement, useState, type ComponentProps, type ElementType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import { formatDegrees } from '../astronomy/formatting'
import * as projection from '../astronomy/stationMoment'
import { getSunPosition } from '../astronomy/sunPosition'
import type { Location } from '../astronomy/types'
import * as stations from '../locations/useLocations'
import { LocationsContext } from '../locations/useLocations'
import { StationMoment } from './StationMoment'
import { TimeExplorer } from './TimeExplorer'

// The server renderer has no click events. Open the disclosure on a second render pass.
const disclosure = vi.hoisted(() => ({ open: false }))
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return {
    ...react,
    useState(initial: unknown) {
      const state = react.useState(initial)
      if (disclosure.open && state[0] === false) state[1](true)
      return state
    },
  }
})

afterEach(() => {
  disclosure.open = false
  vi.restoreAllMocks()
})

const hill: Location = {
  id: 'hill', name: 'Hill', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague',
}
const island: Location = {
  id: 'island', name: 'Island', latitude: 28, longitude: -16, elevationMeters: 120, timezone: 'Atlantic/Canary',
}
const midnight = new Date('2026-01-31T23:15:45Z')

function render(instant = midnight, isLive = true, locations = [hill, island], activeLocation = locations[0]) {
  const value = {
    locations, activeLocation, selectLocation: vi.fn(), addLocation: vi.fn(), updateLocation: vi.fn(), deleteLocation: vi.fn(),
  }
  return renderToStaticMarkup(<LocationsContext value={value}>
    <StationMoment instant={instant} isLive={isLive} />
  </LocationsContext>)
}

it('leaves no space or calculations for a single saved station', () => {
  const project = vi.spyOn(projection, 'getStationMoment')
  disclosure.open = true
  expect(render(midnight, true, [hill])).toBe('')
  expect(project).not.toHaveBeenCalled()
})

it('starts closed and skips projections in both time modes', () => {
  const project = vi.spyOn(projection, 'getStationMoment')
  expect(render()).toContain('aria-expanded="false"')
  expect(render(midnight, false)).not.toContain('<li')
  expect(project).not.toHaveBeenCalled()
})

it('shows both local dates for one live instant without announcing ticks', () => {
  disclosure.open = true
  const html = render()
  expect(html).toContain('aria-expanded="true"')
  expect(html).toContain('LIVE')
  expect(html).toContain('2026-02-01 00:15:45 UTC+01:00')
  expect(html).toContain('2026-01-31 23:15:45 UTC+00:00')
  expect(html).not.toMatch(/aria-live|role="status"|Direct sun/)
})

it('recalculates the solar readings when inspecting the other occurrence of 02:30', () => {
  disclosure.open = true
  const first = new Date('2026-10-25T00:30:00Z')
  const second = new Date('2026-10-25T01:30:00Z')
  const before = render(first, false)
  const after = render(second, false)
  expect(before).toContain('02:30:00 UTC+02:00')
  expect(after).toContain('02:30:00 UTC+01:00')
  expect(after).toContain('INSPECT')
  for (const station of [hill, island]) {
    const position = getSunPosition(station, second)
    expect(before).toContain(formatDegrees(getSunPosition(station, first).altitudeDeg))
    expect(after).toContain(formatDegrees(position.altitudeDeg))
    expect(after).toContain(formatDegrees(position.azimuthDeg))
  }
})

it('marks the active station by id and keeps a failed observation local to its row', () => {
  disclosure.open = true
  const missing = { ...hill, timezone: 'Invalid/Zone' }
  const html = render(midnight, true, [missing, island], { ...island })
  expect(html).toContain('Unavailable')
  expect(html).toContain('23:15:45 UTC+00:00')
  expect(html.match(/aria-current="true"/g)).toHaveLength(1)
  expect(html).toMatch(/aria-current="true"><strong>Island/)
})

it('uses the current station list and edited zone at a fixed inspection instant', () => {
  disclosure.open = true
  const ridge = { ...hill, id: 'ridge', name: 'Ridge' }
  const added = render(midnight, false, [hill, island, ridge], ridge)
  expect(added.match(/00:15:45 UTC\+01:00/g)).toHaveLength(2)
  expect(added).toContain('Ridge')
  const moved = { ...ridge, name: 'East peak', latitude: 22, longitude: 88, timezone: 'Asia/Kolkata' }
  const edited = render(midnight, false, [island, moved], island)
  expect(edited).not.toMatch(/Hill|Ridge|UTC\+01:00/)
  expect(edited).toContain('East peak')
  expect(edited).toContain('2026-02-01 04:45:45 UTC+05:30')
  expect(edited).toContain(formatDegrees(getSunPosition(moved, midnight).azimuthDeg))
})

it('keeps an unbroken station name and the exact instant in each row during both rollbacks', () => {
  disclosure.open = true
  const name = 'NorthRidge'.repeat(12)
  for (const [iso, prague, canary] of [
    ['2026-10-25T00:30:00.123Z', '+02:00', '+01:00'],
    ['2026-10-25T01:30:00.123Z', '+01:00', '+00:00'],
  ]) {
    const html = render(new Date(iso), false, [{ ...hill, name }, island])
    const rows = html.match(/<li\b.*?<\/li>/g)!
    expect(rows).toHaveLength(2)
    const ridge = rows.find(row => row.includes(name))
    const coast = rows.find(row => row.includes('Island'))
    expect(ridge).toContain('2026-10-25 02:30:00 UTC' + prague)
    expect(coast).toContain('2026-10-25 01:30:00 UTC' + canary)
    for (const row of rows) expect(row).toContain('dateTime="' + iso + '"')
  }
})

// Drive the real handlers across render passes, as in HorizonAvailability.test.tsx.
function propsFor<T extends ElementType>(root: ReactNode, type: T): ComponentProps<T>[] {
  const matches: ComponentProps<T>[] = []
  Children.forEach(root, child => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return
    if (child.type === type) matches.push(child.props as ComponentProps<T>)
    else matches.push(...propsFor(child.props.children, type))
  })
  return matches
}

it('keeps the panel open across inspection and NOW, then stops projecting after collapse', () => {
  const project = vi.spyOn(projection, 'getStationMoment')
  const live = new Date('2026-10-25T00:30:00Z')
  const inspected = new Date('2026-10-25T01:30:00Z')
  const resumed = new Date('2026-10-25T00:30:10Z')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(live)
  const value = {
    locations: [hill, island], activeLocation: hill,
    selectLocation: vi.fn(), addLocation: vi.fn(), updateLocation: vi.fn(), deleteLocation: vi.fn(),
  }
  const snapshots: ReactNode[] = []
  function Scenario() {
    const [step, advance] = useState(0)
    const today = App()
    const [explorer] = propsFor(today, TimeExplorer)
    const panels = propsFor(today, StationMoment)
    expect(panels).toHaveLength(1)
    const panel = StationMoment(panels[0])
    const [toggle] = propsFor(panel, 'button')
    snapshots.push(panel)
    if (step === 0 || step === 3) toggle.onClick!({} as React.MouseEvent<HTMLButtonElement>)
    if (step === 1 || step === 4) explorer.onInspect(inspected)
    if (step === 2) {
      vi.setSystemTime(resumed)
      explorer.onNow()
    }
    if (step < 5) advance(step + 1)
    return null
  }
  try {
    renderToStaticMarkup(<LocationsContext value={value}><Scenario /></LocationsContext>)
    const frames = snapshots.map(panel => renderToStaticMarkup(panel))
    expect(frames).toHaveLength(6)
    expect(frames[1]).toContain('02:30:00 UTC+02:00')
    expect(frames[2]).toContain('INSPECT')
    expect(frames[2]).toContain('02:30:00 UTC+01:00')
    expect(frames[3]).toContain('LIVE')
    expect(frames[3]).toContain('01:30:10 UTC+01:00')
    for (const index of [0, 4, 5]) expect(frames[index]).toContain('aria-expanded="false"')
    expect(project.mock.calls).toEqual([live, inspected, resumed].flatMap(time => [[hill, time], [island, time]]))
  } finally {
    vi.useRealTimers()
  }
})

it('hides the panel on switching to a station that skipped the selected date', () => {
  const apia = { ...island, latitude: -14, longitude: -172, timezone: 'Pacific/Apia' }
  const value = {
    locations: [hill, apia], activeLocation: hill,
    selectLocation: vi.fn(), addLocation: vi.fn(), updateLocation: vi.fn(), deleteLocation: vi.fn(),
  }
  const locations = vi.spyOn(stations, 'useLocations').mockReturnValue(value)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2011-12-28T12:00:00Z'))
  function Scenario() {
    const [step, advance] = useState(0)
    const today = App()
    const [date] = propsFor(today, 'input').filter(input => input.type === 'date')
    const panels = propsFor(today, StationMoment)
    if (step === 0) {
      date.onChange!({ target: { value: '2011-12-30' } } as React.ChangeEvent<HTMLInputElement>)
      advance(1)
    } else if (step === 1) {
      expect(date.value).toBe('2011-12-30')
      expect(panels).toHaveLength(1)
      expect(panels[0].isLive).toBe(false)
      locations.mockReturnValue({ ...value, activeLocation: apia })
      advance(2)
    } else {
      expect(date.value).toBe('2011-12-30')
      expect(panels).toHaveLength(0)
      return propsFor(today, 'p').find(p => p.role === 'alert')?.children
    }
    return null
  }
  try {
    expect(renderToStaticMarkup(<Scenario />)).toContain('Local date unavailable · 2011-12-30 · Pacific/Apia')
  } finally {
    vi.useRealTimers()
  }
})
