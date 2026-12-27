import { DateTime } from 'luxon'
import type { ScheduleCandidate, ScheduleFilter } from '../astronomy/horizonSchedule'
import {
  getScheduleCalendar, serializeScheduleCalendar, type CalendarEvent, type CalendarSkipReason,
  type ScheduleCalendar as Preview,
} from '../astronomy/scheduleCalendar'
import { changeLimits, type ChangeLimit } from '../astronomy/seasonalSchedule'
import type { SeasonalState } from './SeasonalSchedule'

const reasons: Record<CalendarSkipReason, string> = {
  night: 'Night at start',
  shaded: 'Shaded at start',
  'short-window': 'Sun window too short',
  'past-day': 'Would cross the end of the day',
  'missing-time': 'Local time does not exist',
  'unavailable-date': 'Local date unavailable',
  'ambiguous-time': 'Repeated time without a confirmed start',
  'invalid-instant': 'Start time could not be verified',
  'duration-mismatch': 'Requested duration could not be verified',
  'utc-year-out-of-range': 'UTC start or end is outside the calendar year range',
}

export interface CalendarState {
  plan: 'fixed' | 'seasonal'
  from: string
  to: string
  failed?: boolean
}

interface Props {
  filter: ScheduleFilter
  timezone: string
  candidate: ScheduleCandidate
  canUseSeasonal: boolean
  seasonal?: SeasonalState
  state?: CalendarState
  onChange: (state?: CalendarState, limit?: ChangeLimit) => void
}

function download(calendar: Preview) {
  const file = new Blob([serializeScheduleCalendar(calendar, new Date())], { type: 'text/calendar;charset=utf-8' })
  const link = document.createElement('a')
  link.download = 'direct-sun.ics'
  const url = URL.createObjectURL(file)
  try {
    link.href = url
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

function interval(event: CalendarEvent, zone: string) {
  function local(date: Date) {
    const value = DateTime.fromJSDate(date, { zone })
    const clock = value.toFormat(value.second ? 'yyyy-MM-dd HH:mm:ss' : 'yyyy-MM-dd HH:mm')
    // Luxon's ZZ omits the seconds of historical UTC offsets.
    const seconds = Math.round(Math.abs(value.offset) * 60) % 60
    const suffix = seconds ? ':' + String(seconds).padStart(2, '0') : ''
    return `${clock} UTC${value.toFormat('ZZ')}${suffix}`
  }
  return `${local(event.start)} – ${local(event.end)}`
}

export function ScheduleCalendar(props: Props) {
  const { state, onChange, filter } = props
  return <section className="schedule-calendar">
    <h4><button type="button" aria-expanded={!!state} onClick={() =>
      onChange(state ? undefined : { plan: 'fixed', from: filter.from, to: filter.to })}>
      Calendar export (.ics) <span aria-hidden="true">{state ? '−' : '+'}</span>
    </button></h4>
    {state && renderPreview(props, state)}
  </section>
}

function renderPreview({ filter, timezone, candidate, canUseSeasonal, seasonal, onChange }: Props, state: CalendarState) {
  const { from, to, plan } = state
  const { durationMinutes } = filter
  const selected = plan === 'fixed' ? candidate : seasonal?.comparison.plans[seasonal.limit]
  const calendar = selected && getScheduleCalendar(selected, { from, to, timezone, durationMinutes })
  const error = !calendar ? 'Seasonal plan unavailable.' : calendar.error ||
    (from < filter.from || to > filter.to ? `Choose dates within ${filter.from} to ${filter.to}.` : null)
  const { events, skipped } = calendar ?? { events: [], skipped: [] }

  return <>
    <p>Include matching dates on your selected weekdays, including both endpoints.
      Direct sun is geometrically possible. Weather is unknown.</p>
    <div className="sun-controls">
      <label>Calendar plan
        <select value={plan} onChange={event => onChange({
          from, to, plan: event.target.value === 'seasonal' ? 'seasonal' : 'fixed',
        })}>
          <option value="fixed">Fixed · {candidate.time}</option>
          {canUseSeasonal && <option value="seasonal">Seasonal</option>}
        </select>
      </label>
      {plan === 'seasonal' && seasonal && <label>Maximum changes
        <select value={seasonal.limit} onChange={event =>
          onChange({ plan, from, to }, Number(event.target.value) as ChangeLimit)}>
          {changeLimits.map(limit => <option key={limit}>{limit}</option>)}
        </select>
      </label>}
      {(['from', 'to'] as const).map(key => <label key={key}>{key === 'from' ? 'Export from' : 'Export through'}
        <input type="date" required min={filter.from} max={filter.to} value={state[key]}
          onChange={event => onChange({ plan, from, to, [key]: event.target.value })} />
      </label>)}
    </div>
    {error ? <p role="alert">{error}</p> : <>
      <div className="sun-detail" role="status" aria-atomic="true">
        <strong>{events.length} {events.length === 1 ? 'event' : 'events'} · {durationMinutes} min each · {timezone}</strong>
        <div>{skipped.length} skipped</div>
        {events.length ? <>
          <div>First: {interval(events[0], timezone)}</div>
          <div>Last: {interval(events[events.length - 1], timezone)}</div>
        </> : <div>No matching dates in this range.</div>}
      </div>
      {skipped.length > 0 && <details>
        <summary>Skipped dates and reasons ({skipped.length})</summary>
        <ul className="schedule-days">
          {skipped.map(day => <li key={day.date}>{day.date} · {reasons[day.reason]}</li>)}
        </ul>
      </details>}
    </>}
    <button type="button" disabled={!!error || !events.length} onClick={() => {
      if (!calendar || error || !events.length) return
      try {
        download(calendar)
        if (state.failed) onChange({ plan, from, to })
      } catch {
        onChange({ ...state, failed: true })
      }
    }}>Download .ics</button>
    {state.failed && <p role="alert">Could not create the calendar file. Try downloading again.</p>}
  </>
}
