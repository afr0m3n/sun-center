import { Settings } from 'luxon'
import { describe, expect, it } from 'vitest'
import { clampCivilTimelineInspectionInstant, formatCivilTimelineInstant, timelineFraction } from './civilTimeline'
import { createHorizonProfile, getHorizonDay, nextHorizonChange } from './horizon'
import { getSunPosition } from './sunPosition'
import type { Location } from './types'

const site: Location = {
  id: 'test', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague',
}
const date = '2026-06-21'
const midnight = Date.parse('2026-06-20T22:00:00Z')
const point = (azimuthDeg: number, altitudeDeg: number) => ({ azimuthDeg, altitudeDeg })
const flat = createHorizonProfile([])

describe('horizon profile', () => {
  it('sorts a copy and interpolates across north', () => {
    const input = [point(2, 20), point(358, 4), point(180, 0)]
    const profile = createHorizonProfile(input)
    expect(input[1].azimuthDeg).toBe(358)
    expect(profile.points.map((p) => p.azimuthDeg)).toEqual([2, 180, 358])
    expect([359, 0, 1, 360].map(profile.altitudeAt)).toEqual([8, 12, 16, 12])
    expect(profile.altitudeAt(180)).toBe(0)
  })

  it('defaults to zero and treats one point as a constant', () => {
    expect(flat.altitudeAt(90)).toBe(0)
    const constant = createHorizonProfile([point(360, 12)])
    expect(constant.points).toEqual([point(0, 12)])
    expect(constant.altitudeAt(270)).toBe(12)
  })

  it('rejects duplicate bearings, malformed data and out-of-range values', () => {
    const full = Array.from({ length: 360 }, (_, i) => point(i, 90))
    expect(createHorizonProfile(full).points).toHaveLength(360)
    for (const invalid of [
      null, [null], [point(0, 1), point(360, 2)], [point(3, 5), point(3, 5)],
      [point(-1, 0)], [point(361, 0)], [point(0, -1)], [point(0, 91)],
      [point(NaN, 0)], [point(0, Infinity)], [...full, point(0.5, 0)],
    ]) expect(() => createHorizonProfile(invalid)).toThrow()
  })
})

describe('daily direct sun', () => {
  it('refines four crossings between samples and clips both outer windows at midnight', () => {
    const profile = createHorizonProfile([point(0, 0), point(90, 30), point(180, 0), point(270, 30)])
    // One revolution per day. Each slope takes 720 seconds per degree of height.
    const day = getHorizonDay(site, date, profile, (_, t) => point((t.getTime() - midnight) / 240_000, 10.01))
    const offset = 720 * 10.01
    const roots = [offset, 43200 - offset, 43200 + offset, 86400 - offset]
    expect(day.transitions.map((change) => change.enteringSun)).toEqual([false, true, false, true])
    day.transitions.forEach(({ instant }, i) => {
      expect(Math.abs(instant.getTime() - midnight - roots[i] * 1000)).toBeLessThanOrEqual(1)
    })
    expect(day.windows).toHaveLength(3)
    expect(day.windows[0].start).toEqual(day.timeline.start)
    expect(day.windows[2].end).toEqual(day.timeline.end)
    expect(day.directMinutes).toBeCloseTo(4 * offset / 60, 4)
    expect(day.shadedMinutes).toBeCloseTo(1440 - 4 * offset / 60, 4)
    expect(nextHorizonChange(day, day.windows[0].end)).toEqual(day.transitions[1])
    expect(nextHorizonChange(day, day.windows[2].start)).toBeNull()
  })

  it('neither opens nor splits a window for an isolated touch on a sample', () => {
    const profile = createHorizonProfile([point(0, 30)])
    for (const sign of [-1, 1]) {
      const day = getHorizonDay(site, date, profile, (_, t) =>
        point(0, 30 + sign * Math.min(1, Math.abs(t.getTime() - midnight - 3600000) / 60000)))
      expect(day.transitions).toEqual([])
      expect(day.windows).toHaveLength(sign > 0 ? 1 : 0)
      expect(day.directMinutes).toBe(sign > 0 ? 1440 : 0)
    }
  })

  it('ignores a tangent halfway through a bracket before a crossing at 25 s', () => {
    const day = getHorizonDay(site, date, createHorizonProfile([point(0, 10)]), (_, instant) => {
      const t = Math.min(30, (instant.getTime() - midnight) / 1000)
      return point(0, 10 + (25 - t) * (t - 15) ** 2 / 1000)
    })
    expect(day.transitions).toEqual([{ instant: new Date(midnight + 25000), enteringSun: false }])
  })

  it('handles edge touches, sustained equality, night and a last-second crossing', () => {
    const profile = createHorizonProfile([point(0, 15)])
    const path = (height: (ms: number) => number) =>
      getHorizonDay(site, date, profile, (_, t) => point(0, height(t.getTime() - midnight)))
    const edges = path(ms => ms === 0 || ms === 86399999 ? 15 : 16)
    expect(edges.transitions).toEqual([])
    expect(edges.directMinutes).toBe(1440)
    expect(path(() => 15)).toMatchObject({ windows: [], shadedMinutes: 1440 })
    expect(path(() => -1)).toMatchObject({ windows: [], shadedMinutes: 0 })
    const last = path(ms => ms < 86399500 ? 16 : 14)
    expect(clampCivilTimelineInspectionInstant(last.timeline, last.transitions[0].instant))
      .toEqual(new Date(midnight + 86399500))
  })

  it.each([['2026-03-29', 23], ['2026-10-25', 25]] as const)('uses elapsed hours on %s', (dayDate, hours) => {
    const day = getHorizonDay(site, dayDate, flat, () => point(180, 1))
    expect(day.directMinutes).toBe(hours * 60)
    expect(day.shadedMinutes).toBe(0)
    expect(day.transitions).toEqual([])
  })

  it('ends a day with a skipped midnight at the next local day start', () => {
    const station = { ...site, timezone: 'America/Santiago' }
    const day = getHorizonDay(station, '2026-09-06', flat, () => point(180, 1))
    expect(day.directMinutes).toBe(1380)
    expect(day.windows).toEqual([{
      start: new Date('2026-09-06T04:00:00Z'),
      end: new Date('2026-09-07T03:00:00Z'),
    }])
    expect(formatCivilTimelineInstant(day.timeline, day.timeline.start)).toBe('01:00')
    expect(formatCivilTimelineInstant(day.timeline, day.timeline.end)).toBe('00:00')
  })

  describe.each([
    ['America/Havana', '2026-10-31', '2026-11-01', '2026-11-01T04:00:00Z'],
    ['Atlantic/Azores', '2026-10-24', '2026-10-25', '2026-10-25T00:00:00Z'],
  ])('repeated midnight in %s', (timezone, previousDate, dayDate, firstMidnight) => {
    it.each(['2026-06-26', '2026-12-26'])('joins consecutive days when run on %s', (runDate) => {
      const originalNow = Settings.now
      try {
        Settings.now = () => Date.parse(runDate + 'T12:00:00Z')
        Settings.resetCaches()
        const station = { ...site, timezone }
        const previous = getHorizonDay(station, previousDate, flat, () => point(180, 1))
        const day = getHorizonDay(station, dayDate, flat, () => point(180, 1))
        expect(day.directMinutes).toBe(1500)
        expect(day.timeline.start).toEqual(new Date(firstMidnight))
        expect(previous.timeline.end).toEqual(day.timeline.start)
      } finally {
        Settings.now = originalNow
        Settings.resetCaches()
      }
    })
  })

  it('keeps the two autumn 02:30 instants distinct', () => {
    const start = Date.parse('2026-10-25T00:30:00Z')
    const day = getHorizonDay(site, '2026-10-25', flat, (_, t) =>
      point(0, t.getTime() >= start && t.getTime() < start + 3600000 ? 1 : -1))
    expect(day.transitions.map(({ instant }) => formatCivilTimelineInstant(day.timeline, instant)))
      .toEqual(['02:30 UTC+02:00', '02:30 UTC+01:00'])
    expect(day.transitions.map(({ instant }) => timelineFraction(day.timeline, instant))).toEqual([0.1, 0.14])
    expect(day.directMinutes).toBe(60)
  })

  it('matches finer midpoint sums for both direct sun and above-zero shade', () => {
    const covered = getHorizonDay(site, date, createHorizonProfile([point(0, 90)]))
    const partial = getHorizonDay(site, date, createHorizonProfile([point(0, 20)]))
    expect(covered.windows).toEqual([])
    expect(covered.directMinutes).toBe(0)
    expect(partial.windows).toHaveLength(1)
    const example = getHorizonDay(site, date, createHorizonProfile([
      point(80, 0), point(100, 65), point(120, 0), point(240, 0), point(260, 65), point(280, 0),
    ]))
    expect(example.windows).toHaveLength(3)
    let exampleSeconds = 0
    let daylightSeconds = 0
    let directSeconds = 0
    for (let seconds = 2.5; seconds < 86400; seconds += 5) {
      const { altitudeDeg, azimuthDeg } = getSunPosition(site, new Date(midnight + seconds * 1000))
      // Independent triangular skyline, without using the profile interpolator.
      const distance = Math.min(Math.abs(azimuthDeg - 100), Math.abs(azimuthDeg - 260))
      if (altitudeDeg > Math.max(0, 65 * (1 - distance / 20))) exampleSeconds += 5
      if (altitudeDeg > 0) daylightSeconds += 5
      if (altitudeDeg > 20) directSeconds += 5
    }
    // Each of the two edges per threshold can cost half a 5 s bin, plus 1 ms refinement.
    const tolerance = 2 * (2.5 + 0.001)
    expect(Math.abs(example.directMinutes * 60 - exampleSeconds)).toBeLessThanOrEqual(3 * tolerance)
    expect(Math.abs(example.shadedMinutes * 60 - (daylightSeconds - exampleSeconds))).toBeLessThanOrEqual(4 * tolerance)
    expect(Math.abs(covered.shadedMinutes * 60 - daylightSeconds)).toBeLessThanOrEqual(tolerance)
    expect(Math.abs(partial.directMinutes * 60 - directSeconds)).toBeLessThanOrEqual(tolerance)
    expect(Math.abs(partial.shadedMinutes * 60 - (daylightSeconds - directSeconds))).toBeLessThanOrEqual(2 * tolerance)
  })
})
