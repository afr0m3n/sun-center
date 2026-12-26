import { createHorizonProfile, type HorizonProfile } from '../astronomy/horizon'
import type { Location } from '../astronomy/types'
import type { StorageAdapter } from './locationStore'

export function horizonKey(location: Location) {
  const { id, latitude, longitude, elevationMeters } = location
  return 'sun-center.horizon.v1:' + JSON.stringify([id, latitude, longitude, elevationMeters ?? 0])
}

export interface HorizonRecord {
  profile: HorizonProfile
  persisted?: boolean
  warning?: string
}

export function readHorizon(key: string, storage: StorageAdapter | null): HorizonRecord {
  const profile = createHorizonProfile([])
  let raw
  try {
    if (!storage) return { profile, warning: 'Storage unavailable. Using a flat horizon.' }
    raw = storage.getItem(key)
  } catch {
    return { profile, warning: 'Cannot read storage. Using a flat horizon.' }
  }
  if (raw === null) return { profile }
  try {
    return { profile: createHorizonProfile(JSON.parse(raw)), persisted: true }
  } catch {
    return { profile, warning: 'Invalid saved horizon. Using a flat horizon until you save or reset.' }
  }
}

export function writeHorizon(key: string, profile: HorizonProfile, storage: StorageAdapter | null): HorizonRecord {
  try {
    if (storage) {
      storage.setItem(key, JSON.stringify(profile.points))
      return { profile, persisted: true }
    }
  } catch {
    // Keep this revision in memory even if storage is full or access was revoked.
  }
  return { profile, warning: 'Could not save this change. It applies only until you reload.' }
}
