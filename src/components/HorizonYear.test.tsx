import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { createHorizonProfile } from '../astronomy/horizon'
import { defaultScheduleFilter, getHorizonSchedule } from '../astronomy/horizonSchedule'
import { getHorizonYearDay, type HorizonYear as Year } from '../astronomy/horizonYear'
import type { YearRequest, YearUpdate } from '../astronomy/horizonYearRunner'
import { getSeasonalSchedule } from '../astronomy/seasonalSchedule'
import type { Location } from '../astronomy/types'
import { HorizonYear, type YearController } from './HorizonYear'
import { useHorizonYear } from './useHorizonYear'

const station: Location = { id: 'a', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague' }
const profile = createHorizonProfile([])
const days = ['2026-03-29', '2026-10-25'].map(date => getHorizonYearDay(station, date, profile))
const result: Year = {
  year: 2026, timezone: station.timezone, days, directMs: 3600000, shadedMs: 120000,
  months: [{ month: 3, availableDays: 1, directMs: 3600000, shadedMs: 120000 }],
}
function markup(options: Partial<YearController> = {}, date = days[1].date) {
  const controller: YearController = {
    expanded: true, preview: true, time: '02:30', update: { status: 'ready', result },
    schedule: undefined, setSchedule: vi.fn(), setExpanded: vi.fn(), setTime: vi.fn(), retry: vi.fn(), ...options,
  }
  return renderToStaticMarkup(<HorizonYear controller={controller} station={station.name}
    selectedDate={date} onDateChange={vi.fn()} onInspectDay={vi.fn()} />)
}

it('shows both Inspect offsets for the repeated local reading and one canvas', () => {
  const html = markup()
  expect(html).toContain('Inspect 02:30:00 UTC+02:00')
  expect(html).toContain('Inspect 02:30:00 UTC+01:00')
  expect(html.match(/<canvas/g)).toHaveLength(1)
  expect(html).toContain('25h day')
  expect(html).toContain('Unsaved preview')
  expect(html).toContain('Monthly totals')
  expect(html).toContain('2m 0s')
})

it('leaves the spring gap unavailable', () => {
  const html = markup({}, days[0].date)
  expect(html).toContain('Unavailable')
  expect(html).toContain('23h day')
  expect(html).not.toContain('Inspect')
})

it('hides cached Inspect controls on collapse', () => {
  expect(markup({ expanded: false })).not.toContain('Inspect')
})

it('removes Inspect when clearing the minute', () => {
  expect(markup({ time: '' })).not.toContain('Inspect')
})

it('offers a retry instead of stale results on failure', () => {
  const html = markup({ update: { status: 'error' } })
  expect(html).toContain('Retry')
  expect(html).not.toContain('Inspect')
})

it('shows cancellable progress without partial Inspect actions', () => {
  const html = markup({ update: { status: 'running', completed: 5, total: 365 } })
  expect(html).toContain('5 / 365 days')
  expect(html).toContain('Cancel')
  expect(html).not.toContain('Inspect')
})

class TestWorker {
  static runs: TestWorker[] = []
  terminate = vi.fn()
  onmessage!: (event: { data: YearUpdate }) => void
  onerror!: () => void
  request!: YearRequest
  postMessage(request: YearRequest) {
    this.request = structuredClone(request)
    TestWorker.runs.push(this)
  }
  async emit(data: YearUpdate) {
    await act(async () => this.onmessage({ data }))
  }
}

// Mount a hook-only component. React needs an event target for its root,
// but the probe never creates DOM nodes and uses real effects and cleanup.
function mount() {
  TestWorker.runs = []
  vi.stubGlobal('window', { document: {}, HTMLIFrameElement: class {} })
  vi.stubGlobal('Worker', TestWorker)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const root = createRoot(Object.assign(new EventTarget(), {
    nodeType: 1, tagName: 'DIV', ownerDocument: new EventTarget(),
  }) as unknown as HTMLElement)
  let current: YearController
  function Probe({ location = station, year = 2026, visible = true, preview = false, horizon = profile }) {
    current = useHorizonYear(location, year, horizon, preview, visible)
    return null
  }
  return {
    render: async (props: Parameters<typeof Probe>[0] = {}) => {
      await act(async () => root.render(<Probe {...props} />))
    },
    toggle: async () => { await act(async () => current.setExpanded(!current.expanded)) },
    read: () => current,
    unmount: async () => { await act(async () => root.unmount()) },
    runs: TestWorker.runs,
  }
}

afterEach(() => vi.unstubAllGlobals())

it('starts on demand and reuses a complete year across ticks, cursor changes, collapse and Today', async () => {
  const ui = mount()
  await ui.render()
  expect(ui.runs).toHaveLength(0)
  await ui.toggle()
  const [worker] = ui.runs
  await worker.emit({ status: 'running', completed: 1, total: 365 })
  await ui.render({ location: { ...station }, horizon: createHorizonProfile([]) })
  await worker.emit({ status: 'ready', result })
  await act(async () => ui.read().setTime('02:30'))
  await ui.toggle()
  await ui.toggle()
  await ui.render({ visible: false })
  await ui.render()
  expect(ui.read().time).toBe('02:30')
  expect(ui.read().update?.status).toBe('ready')
  expect(ui.runs).toHaveLength(1)
  expect(worker.terminate).toHaveBeenCalledOnce()
  await ui.unmount()
})

it('ignores late results and errors through station A → B → A and stops on unmount', async () => {
  const ui = mount()
  await ui.render()
  await ui.toggle()
  await ui.render({ location: { ...station, id: 'b' } })
  await ui.render()
  const [old, other, active] = ui.runs
  expect(old.terminate).toHaveBeenCalledOnce()
  expect(other.terminate).toHaveBeenCalledOnce()
  await active.emit({ status: 'running', completed: 10, total: 365 })
  await old.emit({ status: 'ready', result })
  other.onerror()
  expect(ui.read().update).toMatchObject({ status: 'running', completed: 10 })
  await ui.unmount()
  expect(active.terminate).toHaveBeenCalledOnce()
})

it('invalidates cached results for year, timezone and preview points', async () => {
  const ui = mount()
  await ui.render()
  await ui.toggle()
  await ui.runs[0].emit({ status: 'ready', result })
  await ui.render({ year: 2028 })
  expect(ui.read().update).toBeUndefined()
  const location = { ...station, timezone: 'UTC' }
  await ui.render({ year: 2028, location })
  await ui.render({ year: 2028, location, preview: true })
  const horizon = createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 90 }])
  await ui.render({ year: 2028, location, preview: true, horizon })
  expect(ui.runs).toHaveLength(5)
  expect(ui.runs[4].request.points).toEqual(horizon.points)
  await ui.unmount()
})

it('cancels on collapse, retries after an error and stops when leaving Year', async () => {
  const ui = mount()
  await ui.render()
  await ui.toggle()
  await ui.toggle()
  expect(ui.runs[0].terminate).toHaveBeenCalledOnce()
  await ui.toggle()
  await act(async () => ui.runs[1].onerror())
  expect(ui.read().update?.status).toBe('error')
  await act(async () => ui.read().retry())
  await ui.runs[1].emit({ status: 'ready', result })
  expect(ui.read().update).toBeUndefined()
  await ui.render({ visible: false })
  expect(ui.runs[2].terminate).toHaveBeenCalledOnce()
  await ui.unmount()
})

it('keeps an out-of-range date from inspecting any other day', () => {
  const html = markup({}, '20260-01-01')
  expect(html).toContain('Choose a date in 2026')
  expect(html).not.toContain('Inspect')
})

it.each([
  { ...station, latitude: 51 },
  { ...station, longitude: 15 },
  { ...station, elevationMeters: 100 },
])('recalculates after the station moves to %o', async location => {
  const ui = mount()
  try {
    await ui.render()
    await ui.toggle()
    await ui.runs[0].emit({ status: 'ready', result })
    await ui.render({ location })
    expect(ui.runs).toHaveLength(2)
    expect(ui.read().update).toBeUndefined()
    expect(ui.runs[1].request.location).toMatchObject({
      latitude: location.latitude, longitude: location.longitude, elevationMeters: location.elevationMeters ?? 0,
    })
  } finally {
    await ui.unmount()
  }
})

it.each([
  { ...station, name: 'Renamed garden' },
  { ...station, elevationMeters: 0 },
])('retains the computed year for an equivalent station %o', async location => {
  const ui = mount()
  try {
    await ui.render()
    await ui.toggle()
    await ui.runs[0].emit({ status: 'ready', result })
    await ui.render({ location })
    expect(ui.runs).toHaveLength(1)
    expect(ui.read().update?.status).toBe('ready')
  } finally {
    await ui.unmount()
  }
})

it('discards preview Inspect targets during a reset and after a failed recalculation', async () => {
  const ui = mount()
  try {
    const horizon = createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 90 }])
    await ui.render({ preview: true, horizon })
    await ui.toggle()
    await ui.runs[0].emit({ status: 'ready', result })
    expect(markup(ui.read())).toContain('Inspect 18:00:00')
    await ui.render()
    expect(ui.runs[1].request.points).toEqual([])
    expect(markup(ui.read())).not.toContain('Inspect')
    await act(async () => ui.runs[1].onerror())
    await ui.runs[0].emit({ status: 'ready', result })
    expect(markup(ui.read())).toContain('Retry')
    expect(markup(ui.read())).not.toContain('Inspect')
  } finally {
    await ui.unmount()
  }
})

it('retains the submitted planner across Today and clears it on a simultaneous station and horizon change', async () => {
  const ui = mount()
  try {
    await ui.render()
    await ui.toggle()
    const [worker] = ui.runs
    await worker.emit({ status: 'ready', result })
    const filter = { ...defaultScheduleFilter(2026), earliest: '02:30', latest: '02:30' }
    const search = getHorizonSchedule(result, filter)
    const schedule = {
      expanded: true, filter, result: search, candidate: search.candidates[0], page: 0, show: 'Misses' as const,
    }
    const { setSchedule } = ui.read()
    await act(async () => setSchedule({ expanded: true, filter: defaultScheduleFilter(2026), page: 0, show: 'All dates' }))
    await act(async () => setSchedule(schedule))
    await ui.render({ visible: false })
    await ui.render()
    expect(ui.runs).toHaveLength(1)
    expect(markup(ui.read())).toContain('Inspect 2026-10-25 02:30 UTC+01:00 in Today')
    expect(ui.read().time).toBe('18:00')
    await ui.render({
      location: { ...station, id: 'b' }, preview: true,
      horizon: createHorizonProfile([{ azimuthDeg: 90, altitudeDeg: 60 }]),
    })
    await worker.emit({ status: 'ready', result })
    await act(async () => setSchedule(schedule))
    expect(ui.runs).toHaveLength(2)
    expect(ui.read().schedule).toBeUndefined()
    expect(markup(ui.read())).not.toContain('Inspect')
  } finally {
    await ui.unmount()
  }
})

it('keeps the seasonal choice across Today and rejects stale plans after a preview change', async () => {
  const ui = mount()
  try {
    await ui.render()
    await ui.toggle()
    const [old] = ui.runs
    await ui.render({ preview: true })
    const active = ui.runs[1]
    await active.emit({ status: 'ready', result })
    const filter = defaultScheduleFilter(2026)
    const search = getHorizonSchedule(result, filter)
    const comparison = getSeasonalSchedule(search)!
    const schedule = {
      expanded: true, filter, result: search, candidate: search.top[0], page: 0, show: 'All dates' as const,
      seasonal: { comparison, expanded: true, limit: 1 as const, show: 'lost' as const, page: 0 },
    }
    const { setSchedule } = ui.read()
    await act(async () => setSchedule(schedule))
    await ui.render({ preview: true, visible: false })
    await old.emit({ status: 'ready', result })
    await ui.render({ preview: true })
    expect(ui.runs).toHaveLength(2)
    expect(ui.read().schedule?.seasonal).toBe(schedule.seasonal)
    expect(markup(ui.read())).toContain('No seasonal dates to show.')
    await ui.render()
    await act(async () => setSchedule(schedule))
    expect(ui.read().schedule).toBeUndefined()
    expect(markup(ui.read())).not.toContain('Seasonal sun plan')
  } finally {
    await ui.unmount()
  }
})

it('restores page two of gained dates on return from Today without another annual run', async () => {
  // June in Prague is UTC+02:00. Eleven 08:00 dates followed by eleven 10:00 dates.
  const june: Year['days'] = Array.from({ length: 22 }, (_, i) => {
    const date = '2026-06-' + String(i + 1).padStart(2, '0')
    const start = new Date(date + 'T00:00+02:00')
    const end = new Date(+start + 86_400_000)
    const at = +start + (i < 11 ? 8 : 10) * 3_600_000
    const directMs = 45 * 60_000
    const windows = [{ start: new Date(at), end: new Date(at + directMs) }]
    return {
      date, available: true, timeline: { date, timezone: station.timezone, start, end, durationSeconds: 86400 },
      spans: [{ start: +start, end: +end, offset: 120, originMs: +start }],
      windows, daylight: windows, directMs, shadedMs: 0,
    }
  })
  const year = { ...result, days: june, months: [], directMs: 22 * 45 * 60_000, shadedMs: 0 }
  const ui = mount()
  try {
    await ui.render()
    await ui.toggle()
    await ui.runs[0].emit({ status: 'ready', result: year })
    const filter = { ...defaultScheduleFilter(2026), weekdays: [1, 2, 3, 4, 5, 6, 7] as const }
    const search = getHorizonSchedule(year, filter)
    const comparison = getSeasonalSchedule(search)!
    await act(async () => ui.read().setSchedule({
      expanded: true, filter, result: search, candidate: search.top[0], page: 0, show: 'All dates',
      seasonal: { comparison, expanded: true, limit: 1, show: 'gained', page: 1 },
    }))
    await ui.render({ visible: false })
    await ui.render()
    const html = markup(ui.read(), '2026-06-22')
    expect(html).toContain('Page 2 of 2 · 11 dates')
    expect(html).toContain('2026-06-22 · Gained')
    expect(html).toContain('Inspect 2026-06-22 10:00 UTC+02:00 in Today')
    expect(html).not.toContain('2026-06-21 · Gained')
    expect(ui.read().schedule?.seasonal?.comparison).toBe(comparison)
    expect(ui.runs).toHaveLength(1)
  } finally {
    await ui.unmount()
  }
})
