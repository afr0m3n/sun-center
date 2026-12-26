import { DateTime } from 'luxon'
import { timelineFraction } from '../astronomy/civilTimeline'
import { formatDuration } from '../astronomy/formatting'
import { nextHorizonChange, type HorizonDay, type HorizonObservation } from '../astronomy/horizon'

interface WindowProps {
  day: HorizonDay
  onInspect: (instant: Date) => void
}

function clock(day: HorizonDay, time: Date) {
  return DateTime.fromJSDate(time, { zone: day.timeline.timezone }).toFormat("HH:mm:ss 'UTC'ZZ")
}

export function SunBand({ day, onInspect }: WindowProps) {
  const { timeline } = day
  return <div className="sun-band" role="group" aria-label="Direct sun windows">
    {day.windows.map(({ start, end }) => {
      const left = timelineFraction(timeline, start)
      const width = (end.getTime() - start.getTime()) / (timeline.durationSeconds * 1000)
      return <button key={start.getTime()} style={{ left: `${100 * left}%`, width: `${100 * width}%` }}
        aria-label={`Inspect direct sun from ${timeline.date} ${clock(day, start)}`} onClick={() => onInspect(start)} />
    })}
  </div>
}

export function HorizonWindows({ day, observation, onInspect }: WindowProps & { observation?: HorizonObservation }) {
  const instant = observation?.position.timestamp
  const { timeline, windows } = day
  const next = instant && nextHorizonChange(day, instant)
  function target(time: Date, label: string) {
    const selected = instant?.getTime() === time.getTime()
    return <button className={`data-target${selected ? ' selected' : ''}`}
      aria-current={selected ? 'time' : undefined}
      aria-label={`Inspect ${label} ${timeline.date} ${clock(day, time)}`}
      onClick={() => onInspect(time)}>{clock(day, time)}</button>
  }
  return <div className="horizon-windows">
    <div className="horizon-summary">
      <strong>{timeline.date}</strong>
      <span>Direct sun · {formatDuration(day.directMinutes * 60, true)}</span>
      <span>Shaded · {formatDuration(day.shadedMinutes * 60, true)}</span>
    </div>
    {observation ? <p>{observation.isDirect ? 'In direct sun' : 'No direct sun'} · {next
      ? <>Next detected {next.enteringSun ? 'start' : 'end'} {target(next.instant, 'next change')}</>
      : 'No more changes detected today'}</p> : <SunBand day={day} onInspect={onInspect} />}
    {windows.length ? <div className="table-wrap"><table>
      <caption>Direct sun windows · {timeline.timezone}</caption>
      <thead><tr><th scope="col">From</th><th scope="col">Until (excluded)</th><th scope="col">Duration</th></tr></thead>
      <tbody>{windows.map(({ start, end }) => <tr key={start.getTime()}>
        <td>{target(start, 'window start')}{+start === +timeline.start && ' (day start)'}</td>
        <td>{+end === +timeline.end ? `Next day ${clock(day, end)}` : target(end, 'window end')}</td>
        <td>{formatDuration((+end - +start) / 1000, true)}</td>
      </tr>)}</tbody>
    </table></div> : <p>No direct sun windows on this date.</p>}
  </div>
}
