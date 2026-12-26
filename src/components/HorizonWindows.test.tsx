import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { createHorizonProfile, getHorizonDay, getHorizonObservation } from '../astronomy/horizon'
import { getSunEvents } from '../astronomy/sunEvents'
import { getSunPosition } from '../astronomy/sunPosition'
import { HorizonWindows } from './HorizonWindows'
import { SunPath } from './SunPath'
import { TimeExplorer } from './TimeExplorer'

const site = { id: 'a', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague' }

it('exposes both repeated clocks with offsets and an elapsed-time band', () => {
  const start = Date.parse('2026-10-25T00:30:00Z')
  const day = getHorizonDay(site, '2026-10-25', createHorizonProfile([]), (_, t) => ({
    azimuthDeg: 0, altitudeDeg: +t >= start && +t < start + 3600000 ? 1 : -1,
  }))
  const html = renderToStaticMarkup(<HorizonWindows day={day} onInspect={() => {}} />)
  expect(html).toContain('left:10%;width:4%')
  expect(html).toContain('Direct sun windows · Europe/Prague')
  expect(html).toContain('Inspect window start 2026-10-25 02:30:00 UTC+02:00')
  expect(html).toContain('Inspect window end 2026-10-25 02:30:00 UTC+01:00')
})

it('projects a 45° mask halfway to the zenith without intercepting the path or shifting events', () => {
  const date = '2026-06-21'
  const horizon = createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 45 }])
  const day = getHorizonDay(site, date, horizon)
  const html = renderToStaticMarkup(<SunPath location={site} date={date}
    observation={getHorizonObservation(getSunPosition(site, day.timeline.start), horizon)} onInspect={() => {}} />)
  expect(html).toContain('M230,135 ')
  expect(html).toContain('pointer-events="none"')
  const { sunrise, sunset } = getSunEvents(site, date)
  expect(sunrise?.toISOString().slice(0, 19)).toBe('2026-06-21T02:54:41')
  expect(sunset?.toISOString().slice(0, 19)).toBe('2026-06-21T19:16:54')
  expect(day.windows[0].start.getTime()).toBeGreaterThan(sunrise!.getTime())
  expect(day.windows[0].end.getTime()).toBeLessThan(sunset!.getTime())
})

it('agrees with Sun Path during a short noon shadow between daily samples', () => {
  const date = '2026-06-21'
  const horizon = createHorizonProfile([
    { azimuthDeg: 179.95, altitudeDeg: 0 },
    { azimuthDeg: 180, altitudeDeg: 85 },
    { azimuthDeg: 180.05, altitudeDeg: 0 },
  ])
  const day = getHorizonDay(site, date, horizon)
  const noon = getSunEvents(site, date).solarNoon!
  expect(day.windows.some(({ start, end }) => start <= noon && noon < end)).toBe(true)
  for (const [offset, panel, path] of [[0, 'No direct sun', 'Obscured'], [30000, 'In direct sun', 'Visible']] as const) {
    const observation = getHorizonObservation(getSunPosition(site, new Date(+noon + offset)), horizon)
    const html = renderToStaticMarkup(<>
      <HorizonWindows day={day} observation={observation} onInspect={() => {}} />
      <SunPath location={site} date={date} observation={observation} onInspect={() => {}} />
    </>)
    expect(html).toContain(`<p>${panel} ·`)
    expect(html).toContain(`<p>${path} · altitude`)
  }
})

it('labels the actual first hour of the day when midnight is skipped', () => {
  const station = { ...site, latitude: -33, longitude: -71, timezone: 'America/Santiago' }
  const date = '2026-09-06'
  const day = getHorizonDay(station, date, createHorizonProfile([]))
  const html = renderToStaticMarkup(<TimeExplorer day={day} events={getSunEvents(station, date)}
    instant={day.timeline.start} isLive={false} onNow={() => {}} onInspect={() => {}} />)
  expect(html).toContain('class="timeline-endpoints"><span>01:00</span>')
  expect(html).toContain('23h elapsed')
})
