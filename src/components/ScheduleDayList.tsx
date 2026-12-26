import { DateTime } from 'luxon'
import type { ScheduleDay } from '../astronomy/horizonSchedule'

const outcomes: Record<ScheduleDay['outcome'], string> = {
  match: 'Match',
  night: 'Night at start',
  shaded: 'Shaded at start',
  'short-window': 'Sun window too short',
  'past-day': 'Would cross the end of the day',
  'missing-time': 'Local time does not exist',
  'unavailable-date': 'Local date unavailable',
}

// Keep a near miss distinct from a full minute, even at a 1 ms boundary.
function elapsed(ms: number) {
  const minutes = Math.floor(ms / 60_000)
  const seconds = ms % 60_000 / 1000
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`
}

export function renderScheduleDay(
  day: ScheduleDay, time: string, timezone: string,
  onInspectDay: (date: string, instant: Date) => void, heading = day.date,
) {
  return <>
    <strong>{heading} · {outcomes[day.outcome]} · {elapsed(day.achievedMs)}</strong>
    {day.occurrences.map(item => {
      const offset = DateTime.fromJSDate(item.instant, { zone: timezone }).toFormat('ZZ')
      const label = `${time} UTC${offset}`
      return <div key={+item.instant} className="sun-controls">
        {day.occurrences.length > 1 && <span>
          {day.preferred === item && 'Preferred · '}{outcomes[item.outcome]} · {elapsed(item.achievedMs)}
        </span>}
        <button aria-label={`Inspect ${day.date} ${label} in Today`}
          onClick={() => onInspectDay(day.date, item.instant)}>Inspect {label}</button>
      </div>
    })}
  </>
}
