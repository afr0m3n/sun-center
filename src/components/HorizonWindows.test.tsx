import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { createHorizonProfile, getHorizonDay } from '../astronomy/horizon'
import { getSunEvents } from '../astronomy/sunEvents'
import { HorizonWindows } from './HorizonWindows'
import { SunPath } from './SunPath'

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
  const html = renderToStaticMarkup(<SunPath location={site} date={date} instant={day.timeline.start}
    horizon={horizon} onInspect={() => {}} />)
  expect(html).toContain('M230,135 ')
  expect(html).toContain('pointer-events="none"')
  const { sunrise, sunset } = getSunEvents(site, date)
  expect(sunrise?.toISOString().slice(0, 19)).toBe('2026-06-21T02:54:41')
  expect(sunset?.toISOString().slice(0, 19)).toBe('2026-06-21T19:16:54')
  expect(day.windows[0].start.getTime()).toBeGreaterThan(sunrise!.getTime())
  expect(day.windows[0].end.getTime()).toBeLessThan(sunset!.getTime())
})
