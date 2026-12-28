import { DateTime } from 'luxon'
import { getSunPosition } from './sunPosition'
import type { Location } from './types'

export interface StationMoment {
  localDate: string
  localTime: string
  utcOffset: string
  altitudeDeg: number
  azimuthDeg: number
}

/** Project one absolute instant without reconstructing an ambiguous local clock time. */
export function getStationMoment(location: Location, instant: Date): StationMoment | null {
  try {
    const local = DateTime.fromJSDate(instant, { zone: location.timezone })
    const localDate = local.toISODate()
    if (localDate === null) return null

    const { altitudeDeg, azimuthDeg } = getSunPosition(location, instant)
    if (!Number.isFinite(altitudeDeg) || !Number.isFinite(azimuthDeg)) return null

    // Luxon's ZZ truncates historical offsets to whole minutes.
    const seconds = Math.round(Math.abs(local.offset) * 60) % 60
    const utcOffset = local.toFormat('ZZ') + (seconds ? `:${String(seconds).padStart(2, '0')}` : '')

    return {
      localDate,
      localTime: local.toFormat('HH:mm:ss'),
      utcOffset,
      altitudeDeg,
      azimuthDeg,
    }
  } catch {
    // A failed observation leaves only this station unavailable.
    return null
  }
}
