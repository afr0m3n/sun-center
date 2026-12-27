import {
  defaultScheduleFilter, getHorizonSchedule, scheduleDurations,
  type HorizonSchedule as SearchResult, type ScheduleCandidate, type ScheduleFilter,
} from '../astronomy/horizonSchedule'
import type { HorizonYear } from '../astronomy/horizonYear'
import { months } from '../astronomy/horizonYearGrid'
import { renderScheduleDay } from './ScheduleDayList'
import { ScheduleCalendar, type CalendarState } from './ScheduleCalendar'
import { getSeasonalSchedule } from '../astronomy/seasonalSchedule'
import { SeasonalSchedule, type SeasonalState } from './SeasonalSchedule'

const weekdays = [1, 2, 3, 4, 5, 6, 7] as const
const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const pageSize = 10

export interface ScheduleState {
  expanded: boolean
  filter: ScheduleFilter
  result?: SearchResult
  candidate?: ScheduleCandidate
  seasonal?: SeasonalState
  calendar?: CalendarState
  page: number
  show: 'All dates' | 'Matches' | 'Misses'
}

interface Props {
  year: HorizonYear
  state?: ScheduleState
  onChange: (state: ScheduleState) => void
  onInspectDay: (date: string, instant: Date) => void
}

export function HorizonSchedule({ year, state, onChange, onInspectDay }: Props) {
  const defaults = defaultScheduleFilter(year.year)
  const current: ScheduleState = state ?? { expanded: false, filter: defaults, page: 0, show: 'All dates' }
  const { expanded, filter, result, candidate, page, show } = current
  function edit(changes: Partial<ScheduleFilter>) {
    onChange({ expanded, filter: { ...filter, ...changes }, page: 0, show: 'All dates' })
  }
  function seasonalPlan(): SeasonalState | undefined {
    if (current.seasonal) return current.seasonal
    const comparison = result && getSeasonalSchedule(result)
    if (comparison) return { comparison, expanded: false, limit: 2, show: 'all', page: 0 }
  }
  function clearDownloadError(plan: CalendarState['plan']) {
    const { calendar } = current
    return calendar?.plan === plan && calendar.failed ? { ...calendar, failed: false } : calendar
  }
  function select(next: ScheduleCandidate) {
    const calendar = next === candidate ? current.calendar : clearDownloadError('fixed')
    onChange({ ...current, candidate: next, calendar, page: 0 })
  }
  const days = candidate?.days ?? []
  const dates = show === 'All dates' ? days : days.filter(day =>
    show === 'Matches' ? day.outcome === 'match' : day.outcome !== 'match')
  const pages = Math.ceil(dates.length / pageSize)

  return <section className="sun-schedule">
    <h3><button aria-expanded={expanded} onClick={() => onChange({ ...current, expanded: !expanded })}>
      Regular sun planner <span aria-hidden="true">{expanded ? '−' : '+'}</span>
    </button></h3>
    {expanded && <>
      <p>Find a regular start for uninterrupted direct sun in {year.timezone}. Both date and start ranges
        include their endpoints. Starts are every 15 minutes within one local day.</p>
      <form noValidate onSubmit={event => {
        event.preventDefault()
        const result = getHorizonSchedule(year, filter)
        onChange({ expanded, filter, result, candidate: result.top[0] ?? result.candidates[0], page: 0, show: 'All dates' })
      }}>
        <div className="sun-controls">
          {(['from', 'to'] as const).map(key => <label key={key}>{key === 'from' ? 'First date' : 'Last date'}
            <input type="date" required min={defaults.from} max={defaults.to} value={filter[key]}
              onChange={event => edit({ [key]: event.target.value })} />
          </label>)}
        </div>
        <fieldset>
          <legend>Days of the week</legend>
          <div className="sun-controls">
            {weekdays.map(day => {
              const checked = filter.weekdays.includes(day)
              return <label key={day}>
                <input type="checkbox" checked={checked} onChange={() => edit({
                  weekdays: checked ? filter.weekdays.filter(value => value !== day) : [...filter.weekdays, day],
                })} />
                {names[day - 1]}
              </label>
            })}
            <button type="button" onClick={() => edit({ weekdays })}>All days</button>
          </div>
        </fieldset>
        <div className="sun-controls">
          {(['earliest', 'latest'] as const).map(key => <label key={key}>{key === 'earliest' ? 'Earliest start' : 'Latest start'}
            <input type="time" required value={filter[key]} onChange={event => edit({ [key]: event.target.value })} />
          </label>)}
          <label>Duration
            <select value={filter.durationMinutes} onChange={event =>
              edit({ durationMinutes: Number(event.target.value) as ScheduleFilter['durationMinutes'] })}>
              {scheduleDurations.map(value => <option key={value} value={value}>{value} min</option>)}
            </select>
          </label>
        </div>
        <div className="sun-controls">
          <button type="submit">Find best starts</button>
          <button type="button" onClick={() => edit(defaults)}>Reset to weekends</button>
        </div>
        {result?.error && <p role="alert">{result.error}</p>}
      </form>
      {result && candidate && <>
        {result.top.length ? <>
          <h4>Best starts · matches out of selected dates</h4>
          <div className="sun-controls">
            {result.top.map(item => <button key={item.time} aria-pressed={candidate === item}
              onClick={() => select(item)}>{item.time} · {item.matches}/{item.selected}</button>)}
          </div>
          <SeasonalSchedule state={current.seasonal} timezone={year.timezone}
            onToggle={() => {
              const seasonal = seasonalPlan()
              if (seasonal) onChange({ ...current, seasonal: { ...seasonal, expanded: !seasonal.expanded } })
            }}
            onChange={seasonal => {
              const calendar = seasonal.limit === current.seasonal?.limit ? current.calendar : clearDownloadError('seasonal')
              onChange({ ...current, seasonal, calendar })
            }} onInspectDay={onInspectDay} />
        </> : <p>No start matches the requested duration on any selected date.</p>}
        <div className="sun-controls">
          <label>Compare any start
            <select value={candidate.time} onChange={event => select(result.candidates.find(item => item.time === event.target.value)!)}>
              {result.candidates.map(item => <option key={item.time} value={item.time}>{item.time}</option>)}
            </select>
          </label>
        </div>
        <div className="sun-detail" role="status">
          <strong>{candidate.time} · {filter.durationMinutes} min · {candidate.matches} of {candidate.selected} dates match</strong>
          <div>Unavailable dates included in total: {candidate.unavailable}</div>
        </div>
        <ScheduleCalendar filter={filter} timezone={year.timezone} candidate={candidate}
          canUseSeasonal={result.top.length > 0} seasonal={current.seasonal} state={current.calendar}
          onChange={(calendar, limit) => {
            let seasonal = calendar?.plan === 'seasonal' ? seasonalPlan() : current.seasonal
            if (seasonal && limit !== undefined) seasonal = { ...seasonal, limit, page: 0 }
            onChange({ ...current, seasonal, calendar })
          }} />
        <details>
          <summary>Monthly matches for {candidate.time}</summary>
          <ul className="schedule-months">
            {candidate.months.map(item => <li key={item.month}>
              <strong>{months[item.month - 1]}</strong> · {item.matches} of {item.selected} match · {item.unavailable} unavailable
            </li>)}
          </ul>
        </details>
        <h4>Daily results at {candidate.time}</h4>
        <p>Times show continuous sun from the start, capped at {filter.durationMinutes} min.
          Repeated times count once per date. Preferred marks the first match or the longest attempt.</p>
        <div className="sun-controls">
          <label>Show
            <select value={show} onChange={event => onChange({
              ...current, page: 0, show: event.target.value as ScheduleState['show'],
            })}>
              <option>All dates</option><option>Matches</option><option>Misses</option>
            </select>
          </label>
          {pages > 1 && <button disabled={!page} onClick={() => onChange({ ...current, page: page - 1 })}>Previous</button>}
          <span role="status">{dates.length ? `Page ${page + 1} of ${pages} · ${dates.length} dates` : 'No dates to show.'}</span>
          {pages > 1 && <button disabled={page + 1 >= pages} onClick={() => onChange({ ...current, page: page + 1 })}>Next</button>}
        </div>
        <ul className="schedule-days">
          {dates.slice(page * pageSize, (page + 1) * pageSize).map(day => <li key={day.date}>
            {renderScheduleDay(day, candidate.time, year.timezone, onInspectDay)}
          </li>)}
        </ul>
      </>}
    </>}
  </section>
}
