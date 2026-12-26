import { createCivilDayTimeline, type CivilDayTimeline } from './civilTimeline'
import { getSunPosition } from './sunPosition'
import type { Location, SunPosition } from './types'

export const MAX_HORIZON_POINTS = 360
export const HORIZON_STEP_SECONDS = 30

export interface HorizonPoint {
  readonly azimuthDeg: number
  readonly altitudeDeg: number
}

export interface HorizonProfile {
  readonly points: readonly HorizonPoint[]
  altitudeAt(azimuthDeg: number): number
}

/** Validate editor or stored data once, before sampling or projecting the profile. */
export function createHorizonProfile(input: unknown): HorizonProfile {
  if (!Array.isArray(input) || input.length > MAX_HORIZON_POINTS) {
    throw new Error(`Expected up to ${MAX_HORIZON_POINTS} horizon points.`)
  }
  const points: HorizonPoint[] = []
  const bearings = new Set<number>()
  for (const point of input) {
    const { azimuthDeg, altitudeDeg } = point ?? {}
    if (!Number.isFinite(azimuthDeg) || azimuthDeg < 0 || azimuthDeg > 360) {
      throw new Error('Azimuth must be between 0° and 360°.')
    }
    if (!Number.isFinite(altitudeDeg) || altitudeDeg < 0 || altitudeDeg > 90) {
      throw new Error('Horizon altitude must be between 0° and 90°.')
    }
    const bearing = azimuthDeg === 360 ? 0 : azimuthDeg
    if (bearings.has(bearing)) throw new Error('Azimuths must be unique (0° and 360° are both north).')
    bearings.add(bearing)
    points.push({ azimuthDeg: bearing, altitudeDeg })
  }
  points.sort((a, b) => a.azimuthDeg - b.azimuthDeg)

  function altitudeAt(azimuthDeg: number): number {
    if (points.length < 2) return points[0]?.altitudeDeg ?? 0
    const index = points.findIndex((point) => point.azimuthDeg > azimuthDeg)
    const left = index <= 0 ? points[points.length - 1] : points[index - 1]
    const right = index < 0 ? points[0] : points[index]
    const start = index === 0 ? left.azimuthDeg - 360 : left.azimuthDeg
    const end = index < 0 ? right.azimuthDeg + 360 : right.azimuthDeg
    const fraction = (azimuthDeg - start) / (end - start)
    return left.altitudeDeg + fraction * (right.altitudeDeg - left.altitudeDeg)
  }

  return { points, altitudeAt }
}

/** An instant can fall in a brief shadow between daily samples. */
export function getHorizonObservation(position: SunPosition, horizon: HorizonProfile) {
  return { position, horizon, isDirect: position.altitudeDeg > horizon.altitudeAt(position.azimuthDeg) }
}

export type HorizonObservation = ReturnType<typeof getHorizonObservation>

/** Half-open interval of UTC instants [start, end). */
export interface SunWindow {
  start: Date
  end: Date
}

export interface HorizonTransition {
  instant: Date
  enteringSun: boolean
}

export interface HorizonDay {
  timeline: CivilDayTimeline
  windows: SunWindow[]
  directMinutes: number
  shadedMinutes: number
  transitions: HorizonTransition[]
}

type PositionAt = (location: Location, instant: Date) => Pick<SunPosition, 'altitudeDeg' | 'azimuthDeg'>

function refineChange(low: number, high: number, wasAbove: boolean, aboveAt: (ms: number) => boolean) {
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2)
    if (aboveAt(middle) === wasAbove) low = middle
    else high = middle
  }
  return high
}

/**
 * Sample both horizons together every 30 elapsed seconds. An excursion of
 * 30 s or less can fall between samples. Bisect isolated changes to 1 ms
 * (Date resolution). A single instant of equality does not split a window.
 * Shaded time excludes night and uses the apparent centre, like direct time.
 */
export function getHorizonDay(
  location: Location,
  date: string,
  profile: HorizonProfile,
  positionAt: PositionAt = getSunPosition,
): HorizonDay {
  const timeline = createCivilDayTimeline(location, date)
  const start = timeline.start.getTime()
  const end = timeline.end.getTime()
  const clearance = (ms: number) => {
    const { altitudeDeg, azimuthDeg } = positionAt(location, new Date(ms))
    return { daylight: altitudeDeg, direct: altitudeDeg - profile.altitudeAt(azimuthDeg) }
  }
  const sample = (ms: number) => {
    const value = clearance(ms)
    // Resolve a point contact even when bisection lands on it before a real
    // crossing. Use only in-day neighbours, and keep plateaus in shade.
    const above = (key: keyof typeof value) => value[key] > 0 || (
      value[key] === 0 &&
      (ms === start || clearance(ms - 1)[key] > 0) &&
      (ms === end - 1 || clearance(ms + 1)[key] > 0)
    )
    return { ms, daylight: above('daylight'), direct: above('direct') }
  }
  const samples: ReturnType<typeof sample>[] = []
  for (let ms = start; ms < end - 1; ms += HORIZON_STEP_SECONDS * 1000) samples.push(sample(ms))
  samples.push(sample(end - 1))

  function intervals(key: 'daylight' | 'direct'): SunWindow[] {
    const result: SunWindow[] = []
    let open = start
    let previous = samples[0]
    for (const current of samples) {
      if (previous[key] !== current[key]) {
        const change = refineChange(previous.ms, current.ms, previous[key], (ms) => sample(ms)[key])
        if (current[key]) {
          open = change
        } else {
          result.push({ start: new Date(open), end: new Date(change) })
        }
      }
      previous = current
    }
    if (previous[key]) result.push({ start: new Date(open), end: timeline.end })
    return result
  }

  const windows = intervals('direct')
  const transitions: HorizonTransition[] = []
  for (const window of windows) {
    if (window.start.getTime() > start) transitions.push({ instant: window.start, enteringSun: true })
    if (window.end.getTime() < end) transitions.push({ instant: window.end, enteringSun: false })
  }
  const duration = (items: SunWindow[]) =>
    items.reduce((sum, item) => sum + (item.end.getTime() - item.start.getTime()), 0)
  const directMs = duration(windows)
  const daylightMs = profile.points.length ? duration(intervals('daylight')) : directMs
  return {
    timeline, windows, transitions,
    directMinutes: directMs / 60_000,
    shadedMinutes: (daylightMs - directMs) / 60_000,
  }
}

/** Seek within the already computed day without resampling the solar path. */
export function nextHorizonChange(day: HorizonDay, instant: Date): HorizonTransition | null {
  return day.transitions.find((change) => change.instant > instant) ?? null
}
