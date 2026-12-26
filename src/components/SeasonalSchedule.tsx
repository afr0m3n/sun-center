import type { HorizonSchedule } from '../astronomy/horizonSchedule'
import {
  getSeasonalSchedule, type ChangeLimit, type SeasonalSchedule as Comparison,
} from '../astronomy/seasonalSchedule'
import { renderScheduleDay } from './ScheduleDayList'

const labels = { gained: 'Gained', lost: 'Lost', missed: 'Still missed', retained: 'Matched by both' }
const pageSize = 10

export interface SeasonalState {
  comparison: Comparison
  expanded: boolean
  limit: ChangeLimit
  show: 'all' | 'gained' | 'lost' | 'missed'
  page: number
}

interface Props {
  result: HorizonSchedule
  timezone: string
  state?: SeasonalState
  onChange: (state: SeasonalState) => void
  onInspectDay: (date: string, instant: Date) => void
}

function count(n: number, unit: string) {
  return `${n} ${unit}${n === 1 ? '' : 's'}`
}

export function SeasonalSchedule({ result, timezone, state, onChange, onInspectDay }: Props) {
  function toggle() {
    if (state) return onChange({ ...state, expanded: !state.expanded })
    const comparison = getSeasonalSchedule(result)
    if (comparison) onChange({ comparison, expanded: true, limit: 2, show: 'all', page: 0 })
  }

  return <section className="seasonal-schedule">
    <h4><button aria-expanded={state?.expanded ?? false} onClick={toggle}>
      Seasonal sun plan <span aria-hidden="true">{state?.expanded ? '−' : '+'}</span>
    </button></h4>
    {state?.expanded && renderPlan(state, timezone, onChange, onInspectDay)}
  </section>
}

function renderPlan(state: SeasonalState, timezone: string, onChange: Props['onChange'], onInspectDay: Props['onInspectDay']) {
  const { comparison: { fixed, plans }, limit, page, show } = state
  const plan = plans[limit]
  const dates = show === 'all' ? plan.days : plan.days.filter(day => day.change === show)
  const pages = Math.ceil(dates.length / pageSize)

  return <>
    <fieldset>
      <legend>Maximum start time changes</legend>
      <div className="seasonal-limits">
        {plans.map(item => <label key={item.limit}>
          <input type="radio" name="seasonal-limit" checked={limit === item.limit}
            onChange={() => onChange({ ...state, limit: item.limit, page: 0 })} />
          <span>{count(item.limit, 'change')}<br />
            <strong>{item.matches}/{item.selected} matches</strong> · +{count(item.netGain, 'day')}</span>
        </label>)}
      </div>
    </fieldset>
    <div className="sun-detail" role="status">
      <strong>{plan.matches} of {plan.selected} dates match · {count(plan.changes, 'change')} used</strong>
      <div>Best fixed start {fixed.time} · {fixed.matches} of {fixed.selected} dates match</div>
      <div>{plan.gained} gained · {plan.lost} lost · Net gain {count(plan.netGain, 'day')}</div>
      <div>Unavailable dates included in total: {fixed.unavailable}</div>
    </div>
    <p>Use these local starts in {timezone} on selected dates only. Both endpoints are included.</p>
    <ol className="seasonal-blocks">
      {plan.blocks.map(block => <li key={block.from}>
        <strong>{block.time}</strong>
        <span>{block.from}{block.from !== block.to && ` to ${block.to}`}</span>
        <span>{block.matches} of {block.selected} match</span>
      </li>)}
    </ol>
    <h4>Seasonal vs. best fixed start</h4>
    <p>Each time shows uninterrupted sun up to the requested duration. For repeated times,
      Preferred marks the first match or the longest attempt.</p>
    <div className="sun-controls">
      <label>Seasonal dates
        <select value={show} onChange={event => onChange({
          ...state, show: event.target.value as SeasonalState['show'], page: 0,
        })}>
          <option value="all">All dates</option>
          <option value="gained">Gained ({plan.gained})</option>
          <option value="lost">Lost ({plan.lost})</option>
          <option value="missed">Still missed ({plan.selected - plan.matches - plan.lost})</option>
        </select>
      </label>
      {pages > 1 && <button disabled={!page} onClick={() => onChange({ ...state, page: page - 1 })}>Previous seasonal dates</button>}
      <span role="status">{dates.length ? `Page ${page + 1} of ${pages} · ${count(dates.length, 'date')}` : 'No seasonal dates to show.'}</span>
      {pages > 1 && <button disabled={page + 1 >= pages} onClick={() => onChange({ ...state, page: page + 1 })}>Next seasonal dates</button>}
    </div>
    <ul className="schedule-days">
      {dates.slice(page * pageSize, (page + 1) * pageSize).map(day => <li key={day.fixed.date}>
        <strong>{day.fixed.date} · {labels[day.change]}</strong>
        <div className="seasonal-attempts">
          <div>{renderScheduleDay(day.fixed, fixed.time, timezone, onInspectDay,
            day.time === fixed.time ? `Both starts ${fixed.time}` : `Fixed ${fixed.time}`)}</div>
          {day.time !== fixed.time && <div>
            {renderScheduleDay(day.seasonal, day.time, timezone, onInspectDay, `Seasonal ${day.time}`)}
          </div>}
        </div>
      </li>)}
    </ul>
  </>
}
