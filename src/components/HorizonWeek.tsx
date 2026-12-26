import { DateTime } from 'luxon'
import { memo, useMemo, useState } from 'react'
import { timelineFraction } from '../astronomy/civilTimeline'
import { formatDuration } from '../astronomy/formatting'
import type { HorizonDay, HorizonProfile } from '../astronomy/horizon'
import {
  getHorizonWeek, isEligibleWindow, minimumWindowMinutes,
  type HorizonWeek as Week, type MinimumWindowMinutes, type WeekWindow,
} from '../astronomy/horizonWeek'
import type { Location } from '../astronomy/types'

type InspectDay = (date: string, instant: Date) => void

interface WeekProps {
  location: Location
  profile: HorizonProfile
  startDate: string
  firstDay?: HorizonDay
  onInspectDay: InspectDay
}

export const HorizonWeek = memo(function HorizonWeek({ location, profile, startDate, firstDay, onInspectDay }: WeekProps) {
  const [expanded, setExpanded] = useState(false)
  const [minimum, setMinimum] = useState<MinimumWindowMinutes>(0)
  const week = useMemo(() => expanded
    ? getHorizonWeek(location, startDate, profile, firstDay)
    : null, [expanded, location, profile, startDate, firstDay])
  return <section className="horizon-week">
    <h3><button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      Seven-day direct sun planner <span aria-hidden="true">{expanded ? '−' : '+'}</span>
    </button></h3>
    {week && <WeekPlan location={location} week={week} minimum={minimum}
      onMinimumChange={setMinimum} onInspectDay={onInspectDay} />}
  </section>
})

function range(window: WeekWindow, zone: string) {
  const start = DateTime.fromJSDate(window.start, { zone })
  const end = DateTime.fromJSDate(window.end, { zone })
  const clock = "HH:mm:ss 'UTC'ZZ"
  const endDate = end.toISODate() === window.date ? '' : end.toISODate() + ' '
  return `${start.toFormat(clock)} – ${endDate}${end.toFormat(clock)}`
}

export function WindowAction({ window, zone, onInspectDay }: {
  window: WeekWindow, zone: string, onInspectDay: InspectDay
}) {
  const times = range(window, zone)
  return <button type="button" aria-label={`Inspect ${window.date} ${times}`}
    onClick={() => onInspectDay(window.date, window.start)}>Inspect {times}</button>
}

export function WeekPlan({ location, week, minimum, onMinimumChange, onInspectDay }: {
  location: Location
  week: Week
  minimum: MinimumWindowMinutes
  onMinimumChange: (minutes: MinimumWindowMinutes) => void
  onInspectDay: InspectDay
}) {
  const best = week.best && isEligibleWindow(week.best, minimum) ? week.best : null
  return <>
    <div className="week-controls">
      <strong>{location.name} · {location.timezone} · {week.days[0].date} – {week.days[6].date}</strong>
      <label>Minimum continuous sun
        <select value={minimum} onChange={event => onMinimumChange(minimumWindowMinutes[event.target.selectedIndex])}>
          {minimumWindowMinutes.map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}
        </select>
      </label>
    </div>
    <p role="status">{best
      ? <>Best window · {best.date} · {range(best, location.timezone)} · {formatDuration(best.durationMs / 1000, true)}</>
      : week.best ? 'No window meets this minimum.' : 'No direct sun windows on the available dates.'}</p>
    <p>Inspect a window to jump to its start. End times are excluded. Totals include all windows. The minimum uses exact durations before rounding to seconds.</p>
    <ol className="week-days">
      {week.days.map(day => {
        if (!day.available) return <li key={day.date}><strong>{day.date}</strong> · Local date unavailable</li>
        const { timeline } = day
        return <li key={day.date}>
          <div className="week-summary">
            <strong>{day.date}</strong>
            <span>{timeline.durationSeconds / 3600}h day</span>
            <span>{formatDuration(day.totalMs / 1000, true)} total</span>
            <span>{day.windowCount} {day.windowCount === 1 ? 'window' : 'windows'}</span>
          </div>
          <div className="sun-band" aria-hidden="true">
            {day.windows.map(window => <span key={+window.start}
              className={isEligibleWindow(window, minimum) ? 'eligible' : undefined}
              style={{
                left: `${100 * timelineFraction(timeline, window.start)}%`,
                width: `${100 * window.durationMs / (timeline.durationSeconds * 1000)}%`,
              }} />)}
          </div>
          {day.windows.map(window => {
            const eligible = isEligibleWindow(window, minimum)
            return <div className="week-window" key={+window.start}>
              {eligible
                ? <WindowAction window={window} zone={timeline.timezone} onInspectDay={onInspectDay} />
                : <span>{range(window, timeline.timezone)} · Below minimum</span>}
              <span>{formatDuration(window.durationMs / 1000, true)}</span>
              {window === best ? <strong>Best of the week</strong>
                : window === day.longest && <span>Longest of the day</span>}
            </div>
          })}
        </li>
      })}
    </ol>
    <p>Clear-sky geometry only. Sampling every 30 seconds can miss brief changes.</p>
  </>
}
