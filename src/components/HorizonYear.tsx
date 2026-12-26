import { DateTime } from 'luxon'
import { useMemo } from 'react'
import { formatDuration } from '../astronomy/formatting'
import { defaultHorizonTime, directSunAtTime, horizonOccurrences, type HorizonYear as Year } from '../astronomy/horizonYear'
import { months, states } from '../astronomy/horizonYearGrid'
import { HorizonSchedule } from './HorizonSchedule'
import { HorizonYearMap } from './HorizonYearMap'
import type { useHorizonYear } from './useHorizonYear'

export type YearController = ReturnType<typeof useHorizonYear>
interface Props {
  controller: YearController
  station: string
  selectedDate: string
  onDateChange: (date: string) => void
  onInspectDay: (date: string, instant: Date) => void
}

export function HorizonYear(props: Props) {
  const { expanded, setExpanded, preview, update, retry } = props.controller
  return <section className="panel horizon-year" id="horizon-year" tabIndex={-1}>
    <span className="section-kicker">{preview ? 'Unsaved preview' : 'Local horizon'} · {props.station}</span>
    <h2><button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      Annual direct sun map <span aria-hidden="true">{expanded ? '−' : '+'}</span>
    </button></h2>
    {expanded && (update?.status === 'ready'
      ? <YearReadout {...props} year={update.result} />
      : update?.status === 'error'
        ? <p role="alert">Could not calculate this year. <button onClick={retry}>Retry</button></p>
        : <div className="sun-controls">
          <span role="status">Calculating locally… {update && `${update.completed} / ${update.total} days`}</span>
          <progress aria-label="Annual calculation" value={update?.completed} max={update?.total} />
          <button onClick={() => setExpanded(false)}>Cancel</button>
        </div>)}
  </section>
}

const duration = (ms: number) => formatDuration(ms / 1000, true)

function YearReadout({ controller, year, selectedDate, onDateChange, onInspectDay }: Props & { year: Year }) {
  const { time, setTime } = controller
  const { days, timezone: zone } = year
  const index = days.findIndex(day => day.date === selectedDate)
  const day = days[index]
  const matches = useMemo(() => directSunAtTime(days, time), [days, time])
  if (!day) return <p role="status">Date unavailable. Choose a date in {year.year}.</p>
  const occurrences = horizonOccurrences(day, time)
  const local = (instant: Date) => DateTime.fromJSDate(instant, { zone })
  function boundary(instant: Date) {
    const value = local(instant)
    return (value.toISODate() === selectedDate ? '' : value.toISODate() + ' ') + value.toFormat("HH:mm:ss.SSS 'UTC'ZZ")
  }
  return <>
    <div className="sun-controls">
      <strong>{year.year} · {zone}</strong>
      <span>{duration(year.directMs)} direct</span>
      <span>{duration(year.shadedMs)} blocked</span>
    </div>
    <HorizonYearMap days={days} index={index} time={time || defaultHorizonTime}
      onSelect={(date, clock) => { onDateChange(date); setTime(clock) }} />
    <div className="sun-controls">
      <label>Date <input type="date" min={days[0].date} max={days.at(-1)!.date} value={selectedDate}
        onChange={event => {
          const value = event.target.value
          if (days.some(item => item.date === value)) onDateChange(value)
        }} /></label>
      <label>Local time <input type="time" value={time} onChange={event => setTime(event.target.value)} /></label>
      <button onClick={() => setTime(defaultHorizonTime)}>Reset to 18:00</button>
    </div>
    {time && <p role="status">Direct sun at {time}:00 on <strong>{matches.count} days</strong>.
      {matches.first && <> First <button onClick={() => onDateChange(matches.first!)}>{matches.first}</button>
        {' '}Last <button onClick={() => onDateChange(matches.last!)}>{matches.last}</button> · Dates may have gaps.</>}</p>}
    <div className="sun-detail">
      <strong id="sun-map-selection" aria-live="polite">{day.date} · {time ? time + ':00' : 'Choose a local time'}
        {time && !occurrences.length && ' · Unavailable'}</strong>
      {occurrences.map(({ instant, state }) => <div className="sun-controls" key={+instant}>
        <span>{states[state]}</span>
        <button onClick={() => onInspectDay(day.date, instant)}>Inspect {time}:00 UTC{local(instant).toFormat('ZZ')}</button>
      </div>)}
      {day.available ? <>
        <p>{day.timeline.durationSeconds / 3600}h day · {duration(day.directMs)} direct · {duration(day.shadedMs)} blocked</p>
        {day.windows.length ? <details>
          <summary>Direct sun windows ({day.windows.length}) · End excluded</summary>
          {day.windows.map(window => <p key={+window.start}>{boundary(window.start)} – {boundary(window.end)}</p>)}
        </details> : <p>No direct sun on this date.</p>}
      </> : <p>Local date unavailable.</p>}
    </div>
    <details>
      <summary>Monthly totals · {year.year}</summary>
      <table>
        <thead><tr><th>Month</th><th>Days used</th><th>Direct</th><th>Blocked</th></tr></thead>
        <tbody>{year.months.map(month => <tr key={month.month}>
          <td>{months[month.month - 1]}</td><td>{month.availableDays}</td>
          <td>{duration(month.directMs)}</td><td>{duration(month.shadedMs)}</td>
        </tr>)}</tbody>
      </table>
      <p>Totals exclude unavailable dates. Blocked time counts only sunlight lost to obstacles above 0°.</p>
    </details>
    <HorizonSchedule year={year} state={controller.schedule} onChange={controller.setSchedule} onInspectDay={onInspectDay} />
  </>
}
