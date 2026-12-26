import { describe, expect, it } from 'vitest'
import type { HorizonSchedule, ScheduleCandidate, ScheduleOccurrence } from './horizonSchedule'
import { getSeasonalSchedule } from './seasonalSchedule'

// Each character represents one selected UTC date in June, starting on June 1.
function search(scores: Record<string, string>): HorizonSchedule {
  const candidates = Object.entries(scores).sort(([a], [b]) => a.localeCompare(b)).map(([time, pattern]): ScheduleCandidate => {
    const days = Array.from(pattern, (value, index) => {
      const date = '2026-06-' + String(index + 1).padStart(2, '0')
      const hit = value === '1'
      const preferred: ScheduleOccurrence = {
        instant: new Date(date + 'T' + time + 'Z'), offsetMinutes: 0,
        state: hit ? 'direct' : 'night', outcome: hit ? 'match' : 'night', achievedMs: hit ? 45 * 60_000 : 0,
      }
      return { date, outcome: preferred.outcome, achievedMs: preferred.achievedMs, occurrences: [preferred], preferred }
    })
    const totals = { selected: days.length, matches: days.filter(day => day.outcome === 'match').length, unavailable: 0 }
    return { time, days, ...totals, months: [{ month: 6, ...totals }] }
  })
  const top = candidates.filter(item => item.matches).sort((a, b) => b.matches - a.matches).slice(0, 5)
  return { error: null, candidates, top }
}

describe('seasonal starts', () => {
  const week = search({ '08:00': '1100011', '10:00': '0011100' })

  it('finds all four limits and returns to the morning start without a redundant third change', () => {
    const { plans, fixed } = getSeasonalSchedule(week)!
    expect(fixed).toBe(week.top[0])
    expect(plans.map(plan => plan.matches)).toEqual([4, 5, 7, 7])
    expect(plans.map(plan => plan.changes)).toEqual([0, 1, 2, 2])
    expect(plans[2].blocks).toEqual([
      { time: '08:00', from: '2026-06-01', to: '2026-06-02', matches: 2, selected: 2 },
      { time: '10:00', from: '2026-06-03', to: '2026-06-05', matches: 3, selected: 3 },
      { time: '08:00', from: '2026-06-06', to: '2026-06-07', matches: 2, selected: 2 },
    ])
    expect(plans[3].blocks).toEqual(plans[2].blocks)
  })

  it('reports the three gains and two losses of the earlier one-change sequence', () => {
    const plan = getSeasonalSchedule(week)!.plans[1]
    expect(plan).toMatchObject({ gained: 3, lost: 2, netGain: 1, selected: 7 })
    expect(plan.blocks).toMatchObject([
      { time: '08:00', from: '2026-06-01', matches: 2, selected: 2 },
      { time: '10:00', from: '2026-06-03', matches: 3, selected: 5 },
    ])
    expect(plan.days.map(day => day.change)).toEqual([
      'retained', 'retained', 'gained', 'gained', 'gained', 'lost', 'lost',
    ])
    expect(plan.days[2].fixed).toBe(week.candidates[0].days[2])
    expect(plan.days[2].seasonal).toBe(week.candidates[1].days[2])
  })

  it('prioritizes the second start over an earlier switch to a later time', () => {
    const result = search({ '08:00': '110', '10:00': '001', '12:00': '011' })
    expect(getSeasonalSchedule(result)!.plans[1].blocks).toMatchObject([
      { time: '08:00' }, { time: '10:00', from: '2026-06-03' },
    ])
  })

  it('switches on the earliest tied date for identical start sequences', () => {
    const result = search({ '08:00': '110', '10:00': '011' })
    expect(getSeasonalSchedule(result)!.plans[1].blocks[1].from).toBe('2026-06-02')
  })

  it('offers no plan when every start misses', () => {
    expect(getSeasonalSchedule(search({ '08:00': '00', '10:00': '00' }))).toBeNull()
  })
})
