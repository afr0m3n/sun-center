import type { HorizonSchedule, ScheduleCandidate, ScheduleDay } from './horizonSchedule'

export const changeLimits = [0, 1, 2, 3] as const
export type ChangeLimit = typeof changeLimits[number]

export interface SeasonalBlock {
  /** Inclusive labels. Only the selected dates in this range are scheduled. */
  from: string
  to: string
  time: string
  selected: number
  matches: number
}

export interface SeasonalDay {
  time: string
  fixed: ScheduleDay
  seasonal: ScheduleDay
  change: 'gained' | 'lost' | 'retained' | 'missed'
}

export interface SeasonalPlan {
  limit: ChangeLimit
  changes: number
  blocks: SeasonalBlock[]
  selected: number
  matches: number
  gained: number
  lost: number
  netGain: number
  days: SeasonalDay[]
}

export interface SeasonalSchedule {
  fixed: ScheduleCandidate
  /** Indexed by the maximum number of changes, including zero. */
  plans: SeasonalPlan[]
}

// Both indices follow the order supplied by getHorizonSchedule: local clock
// order for candidates and chronological order for selected dates.
interface Path {
  matches: number
  starts: { candidate: number, first: number }[]
}

function better(a: Path, b: Path): Path {
  if (a.matches !== b.matches) return a.matches > b.matches ? a : b
  if (a.starts.length !== b.starts.length) return a.starts.length < b.starts.length ? a : b
  // Compare the entire sequence of times before considering any boundary.
  for (const key of ['candidate', 'first'] as const) {
    for (let i = 0; i < a.starts.length; i++) {
      const diff = a.starts[i][key] - b.starts[i][key]
      if (diff) return diff < 0 ? a : b
    }
  }
  return a
}

function describePlan(path: Path, limit: ChangeLimit, candidates: ScheduleCandidate[], fixed: ScheduleCandidate): SeasonalPlan {
  const days: SeasonalDay[] = []
  let gained = 0
  let lost = 0
  const blocks = path.starts.map(({ candidate, first }, index) => {
    const { time, days: rows } = candidates[candidate]
    const end = path.starts[index + 1]?.first ?? rows.length
    let matches = 0
    for (let i = first; i < end; i++) {
      const hit = rows[i].outcome === 'match'
      const wasHit = fixed.days[i].outcome === 'match'
      const change = hit ? (wasHit ? 'retained' : 'gained') : (wasHit ? 'lost' : 'missed')
      if (hit) matches++
      if (change === 'gained') gained++
      if (change === 'lost') lost++
      days.push({ time, fixed: fixed.days[i], seasonal: rows[i], change })
    }
    return { from: rows[first].date, to: rows[end - 1].date, time, selected: end - first, matches }
  })
  return {
    limit, changes: blocks.length - 1, blocks, selected: days.length, matches: path.matches,
    gained, lost, netGain: gained - lost, days,
  }
}

/** Solve all four limits together. No positive fixed score means no date can match.
 * With at most four starts per path, D dates and C candidates take O(D*C) time,
 * O(C) working space and O(D) output space, sharing the original daily rows. */
export function getSeasonalSchedule({ candidates, top }: HorizonSchedule): SeasonalSchedule | null {
  const fixed = top[0]
  if (!fixed) return null

  // One best prefix per (change limit, final candidate). Extending a prefix
  // with the same suffix preserves all tie breakers for this state.
  let states = changeLimits.map(() => candidates.map((item, candidate): Path => ({
    matches: Number(item.days[0].outcome === 'match'),
    starts: [{ candidate, first: 0 }],
  })))
  for (let day = 1; day < fixed.days.length; day++) {
    const best = states.map(paths => paths.reduce(better))
    states = states.map((paths, limit) => paths.map((continuation, candidate) => {
      const previous = best[limit - 1]
      let prefix = continuation
      // If the lower limit's winner ends here already, continuing it is
      // feasible at this limit and dominates every switch from another time.
      if (previous && previous.starts.at(-1)!.candidate !== candidate) {
        prefix = better(continuation, {
          matches: previous.matches, starts: [...previous.starts, { candidate, first: day }],
        })
      }
      const hit = candidates[candidate].days[day].outcome === 'match'
      return hit ? { matches: prefix.matches + 1, starts: prefix.starts } : prefix
    }))
  }
  const plans = changeLimits.map(limit => describePlan(states[limit].reduce(better), limit, candidates, fixed))
  return { fixed, plans }
}
