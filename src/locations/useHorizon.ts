import { useMemo, useState } from 'react'
import { createHorizonProfile, type HorizonProfile } from '../astronomy/horizon'
import type { Location } from '../astronomy/types'
import { getBrowserStorage } from '../theme/theme'
import { horizonKey, readHorizon, writeHorizon, type HorizonRecord } from './horizonStore'

interface Draft {
  key: string
  rows: { azimuth: string; altitude: string }[]
  preview?: HorizonProfile
  error?: string
}

export function useHorizon(location: Location) {
  const key = horizonKey(location)
  const [changes, setChanges] = useState(() => new Map<string, HorizonRecord>())
  const saved = useMemo(() => changes.get(key) ?? readHorizon(key, getBrowserStorage()), [changes, key])
  const [draft, setDraft] = useState<Draft | null>(null)
  // Discard another site's unfinished edit before rendering the new station.
  if (draft && draft.key !== key) setDraft(null)
  const active = draft?.key === key ? draft : null

  function edit(example?: HorizonProfile) {
    const rows = (example ?? saved.profile).points.map(p => ({ azimuth: String(p.azimuthDeg), altitude: String(p.altitudeDeg) }))
    setDraft({ key, preview: example, rows: rows.length ? rows : [{ azimuth: '', altitude: '' }] })
  }
  function preview() {
    if (!active) return
    const { rows } = active
    try {
      const profile = createHorizonProfile(rows.map(({ azimuth, altitude }) => ({
        azimuthDeg: azimuth === '' ? NaN : Number(azimuth),
        altitudeDeg: altitude === '' ? NaN : Number(altitude),
      })))
      setDraft({ key, rows, preview: profile })
    } catch (error) {
      setDraft({ key, rows, error: (error as Error).message })
    }
  }
  function save(profile: HorizonProfile) {
    const record = writeHorizon(key, profile, getBrowserStorage())
    setChanges(previous => new Map(previous).set(key, record))
    setDraft(null)
  }
  return {
    profile: active?.preview ?? saved.profile, warning: saved.warning, draft: active,
    edit, preview, save, cancel: () => setDraft(null),
    update: (rows: Draft['rows']) => setDraft({ key, rows }),
  }
}
