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

describe('seasonal ranking and reconstruction', () => {
  it('returns no plan for an empty search', () => {
    expect(getSeasonalSchedule(search({}))).toBeNull()
  })

  it('uses the earliest successful time on a single date for every limit', () => {
    const result = search({ '08:00': '0', '08:15': '1', '08:30': '1' })
    for (const plan of getSeasonalSchedule(result)!.plans) {
      expect(plan).toMatchObject({
        changes: 0, selected: 1, matches: 1, netGain: 0,
        blocks: [{ time: '08:15', from: '2026-06-01', to: '2026-06-01' }],
      })
    }
  })

  it('keeps the fixed time across shared misses when all candidates score identically', () => {
    const result = search({ '08:00': '10101', '08:15': '10101', '08:30': '10101' })
    for (const plan of getSeasonalSchedule(result)!.plans) {
      expect(plan.blocks).toMatchObject([{ time: '08:00', selected: 5, matches: 3 }])
      expect(plan.days.map(day => day.change)).toEqual(['retained', 'missed', 'retained', 'missed', 'retained'])
    }
  })

  it('finds a profitable return even when a single change cannot improve the fixed score', () => {
    const { plans } = getSeasonalSchedule(search({ '08:00': '101', '10:00': '010' }))!
    expect(plans.map(plan => plan.matches)).toEqual([2, 2, 3, 3])
    expect(plans.map(plan => plan.changes)).toEqual([0, 0, 2, 2])
  })

  it('breaks compound ties by the whole sequence of starts before switch dates', () => {
    // Successful times by date: A, AB, B, BC, C, A.
    const { plans } = getSeasonalSchedule(search({ '08:00': '110001', '09:00': '011100', '10:00': '000110' }))!
    expect(plans.map(plan => plan.matches)).toEqual([3, 4, 5, 6])
    expect(plans[2].days.map(day => day.time)).toEqual(['08:00', '09:00', '09:00', '09:00', '08:00', '08:00'])
    expect(plans[3].days.map(day => day.time)).toEqual(['08:00', '09:00', '09:00', '10:00', '10:00', '08:00'])
  })

  it('agrees with every daily assignment on all four-date, three-start match matrices', () => {
    const times = ['08:00', '08:15', '08:30']
    // Enumerate 81 complete assignments independently of the optimizer. Single-digit
    // indices let ordinary string order encode the three secondary ranking rules.
    const assignments = Array.from({ length: 3 ** 4 }, (_, n) => {
      const daily = Array.from(n.toString(3).padStart(4, '0'), Number)
      const starts = daily.filter((time, i) => time !== daily[i - 1])
      const boundaries = daily.map((_, i) => i).filter(i => i && daily[i] !== daily[i - 1])
      return { daily, changes: boundaries.length, rank: boundaries.length + starts.join('') + boundaries.join('') }
    }).sort((a, b) => a.rank.localeCompare(b.rank))

    for (let mask = 0; mask < 2 ** 12; mask++) {
      const bits = mask.toString(2).padStart(12, '0')
      const scores = times.map((_, i) => bits.slice(4 * i, 4 * i + 4))
      const result = search(Object.fromEntries(times.map((time, i) => [time, scores[i]])))
      const actual = getSeasonalSchedule(result)
      if (!mask) {
        expect(actual).toBeNull()
        continue
      }
      const ranked = assignments.map(({ daily, changes }) => ({
        daily, changes, hits: daily.reduce((sum, time, i) => sum + Number(scores[time][i]), 0),
      })).sort((a, b) => b.hits - a.hits) // Stable sort preserves tie order.
      const fixed = ranked.find(item => !item.changes)!
      const outcomes: Record<string, string> = { '00': 'missed', '01': 'gained', '10': 'lost', '11': 'retained' }
      const expected = [0, 1, 2, 3].map(limit => {
        const { daily, changes, hits } = ranked.find(item => item.changes <= limit)!
        const labels = daily.map((time, i) => {
          const pair = scores[fixed.daily[i]][i] + scores[time][i]
          return outcomes[pair]
        })
        const gained = labels.filter(label => label === 'gained').length
        const lost = labels.filter(label => label === 'lost').length
        return {
          limit, changes, times: daily.map(t => times[t]), labels, gained, lost,
          matches: hits, blockHits: hits, dayHits: hits, netGain: hits - fixed.hits, balance: hits - fixed.hits,
        }
      })
      expect(actual?.plans.map(plan => ({
        limit: plan.limit, changes: plan.changes, times: plan.days.map(day => day.time),
        labels: plan.days.map(day => day.change), gained: plan.gained, lost: plan.lost,
        matches: plan.matches, blockHits: plan.blocks.reduce((sum, block) => sum + block.matches, 0),
        dayHits: plan.days.filter(day => day.seasonal.outcome === 'match').length,
        netGain: plan.netGain, balance: plan.gained - plan.lost,
      })), scores.join('/')).toEqual(expected)
    }
  })
})
