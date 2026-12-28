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

    return {
      localDate,
      localTime: local.toFormat('HH:mm:ss'),
      utcOffset: local.toFormat('ZZ'),
      altitudeDeg,
      azimuthDeg,
    }
  } catch {
    // A failed observation leaves only this station unavailable.
    return null
  }
}
