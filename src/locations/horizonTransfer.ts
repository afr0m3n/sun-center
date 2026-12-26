import { createHorizonProfile, type HorizonProfile } from '../astronomy/horizon'
import type { Location } from '../astronomy/types'

const VERSION = 1
const MAX_BYTES = 64 * 1024

function hasExactKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function validateStation(value: unknown) {
  if (!hasExactKeys(value, ['latitude', 'longitude', 'elevationMeters'])
    || !inRange(value.latitude, -90, 90) || !inRange(value.longitude, -180, 180)
    || !inRange(value.elevationMeters, -500, 100_000)) {
    throw new Error('Invalid station coordinates or elevation.')
  }
  return value
}

export function serializeHorizon(location: Location, profile: HorizonProfile): string {
  const { latitude, longitude, elevationMeters } = location
  const station = validateStation({ latitude, longitude, elevationMeters: elevationMeters ?? 0 })
  // Rebuild points to retain only the validated angles, even for an extended profile.
  const { points } = createHorizonProfile(profile.points)
  return JSON.stringify({ version: VERSION, station, points })
}

function parseHorizon(text: string, location: Location): HorizonProfile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Invalid JSON. Choose a Sun Center horizon file.')
  }
  if (!hasExactKeys(data, ['version', 'station', 'points'])) {
    throw new Error('Invalid horizon file structure.')
  }
  if (data.version !== VERSION) throw new Error('Unsupported horizon file version.')

  const station = validateStation(data.station)
  if (station.latitude !== location.latitude || station.longitude !== location.longitude
    || station.elevationMeters !== (location.elevationMeters ?? 0)) {
    throw new Error('Coordinates or elevation do not match the active station.')
  }
  if (!Array.isArray(data.points) || !data.points.every(point => hasExactKeys(point, ['azimuthDeg', 'altitudeDeg']))) {
    throw new Error('Expected horizon points with only azimuthDeg and altitudeDeg.')
  }
  const profile = createHorizonProfile(data.points)

  // JSON.parse keeps the last duplicate key. In v1 all leaves are numbers and
  // no allowed key contains a colon, so each colon must belong to one field.
  const fields = Object.keys(data).length + Object.keys(station).length + 2 * profile.points.length
  if (text.match(/:/g)?.length !== fields) throw new Error('Duplicate fields in horizon file.')
  return profile
}

/** Read a single local file for preview. The caller owns selection and save state. */
export async function readHorizonFile(file: Blob, location: Location): Promise<HorizonProfile> {
  if (file.size > MAX_BYTES) throw new Error('Choose a horizon file no larger than 64 KiB.')
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
  } catch {
    throw new Error('Could not read the horizon file. Choose it again.')
  }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('The horizon file must be encoded in UTF-8.')
  }
  return parseHorizon(text, location)
}

export function downloadHorizon(location: Location, profile: HorizonProfile) {
  const blob = new Blob([serializeHorizon(location, profile)], { type: 'application/json' })
  const link = document.createElement('a')
  link.download = 'sun-center-horizon.json'
  link.href = URL.createObjectURL(blob)
  try {
    link.click()
  } finally {
    // Let the browser start the download before releasing the file.
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
}
