import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { formatDegrees } from '../astronomy/formatting'
import * as projection from '../astronomy/stationMoment'
import { getSunPosition } from '../astronomy/sunPosition'
import type { Location } from '../astronomy/types'
import { LocationsContext } from '../locations/useLocations'
import { StationMoment } from './StationMoment'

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
