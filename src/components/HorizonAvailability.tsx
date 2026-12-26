import { useId } from 'react'
import { defaultAvailability, type AvailabilityFilter } from '../astronomy/horizonAvailability'

const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const presets = [
  ['All days', defaultAvailability.weekdays],
  ['Weekdays', [1, 2, 3, 4, 5]],
  ['Weekend', [6, 7]],
] as const

export function AvailabilityControls({ filter, onChange, error }: {
  filter: AvailabilityFilter
  onChange: (filter: AvailabilityFilter) => void
  error: string | null
}) {
  const group = useId()
  const { mode, start, end, weekdays } = filter
  return <>
    <fieldset className="week-filter">
      <legend>Days available</legend>
      <div className="week-options">
        {presets.map(([label, days]) => <button key={label} type="button"
          onClick={() => onChange({ ...filter, weekdays: days })}>{label}</button>)}
      </div>
      <div className="week-options">
        {defaultAvailability.weekdays.map(day => {
          const checked = weekdays.includes(day)
          return <label key={day}>
            <input type="checkbox" checked={checked} onChange={() => onChange({
              ...filter, weekdays: checked ? weekdays.filter(value => value !== day) : [...weekdays, day],
            })} />
            {dayNames[day - 1]}
          </label>
        })}
      </div>
    </fieldset>
    <fieldset className="week-filter">
      <legend>Available hours in local time</legend>
      <div className="week-options">
        <label><input type="radio" name={group} checked={mode === 'all-day'}
          onChange={() => onChange({ ...filter, mode: 'all-day' })} />All day</label>
        <label><input type="radio" name={group} checked={mode === 'custom'}
          onChange={() => onChange({ ...filter, mode: 'custom' })} />Custom range</label>
        {mode === 'custom' && <>
          <label>Start (inclusive)
            <input type="time" required value={start} aria-invalid={!!error}
              aria-describedby={error ? group : undefined}
              onChange={event => onChange({ ...filter, start: event.target.value })} />
          </label>
          <label>End (exclusive)
            <input type="time" required value={end} aria-invalid={!!error}
              aria-describedby={error ? group : undefined}
              onChange={event => onChange({ ...filter, end: event.target.value })} />
          </label>
        </>}
      </div>
      {error && <p role="alert" id={group}>{error}</p>}
      {mode === 'custom' && !error && start > end &&
        <p>Each selected date includes {end !== '00:00' && <>midnight to {end} and </>}{start} to midnight. Windows stay separate across dates.</p>}
    </fieldset>
  </>
}
