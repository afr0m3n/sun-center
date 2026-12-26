import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { createHorizonProfile, type HorizonProfile } from '../astronomy/horizon'
import type { Location } from '../astronomy/types'
import { getBrowserStorage } from '../theme/theme'
import { horizonKey, readHorizon, writeHorizon, type HorizonRecord } from './horizonStore'
import { downloadHorizon, readHorizonFile } from './horizonTransfer'

interface Draft {
  rows: { azimuth: string; altitude: string }[]
  preview?: HorizonProfile
  error?: string
  imported?: boolean
}

export interface EditorState {
  key: string
  drafts: Map<string, Draft>
  reading?: boolean
  transferError?: string
}

function rowsFor(profile: HorizonProfile) {
  return profile.points.map(p => ({ azimuth: String(p.azimuthDeg), altitude: String(p.altitudeDeg) }))
}

export function useHorizon(location: Location) {
  const key = horizonKey(location)
  const [changes, setChanges] = useState(() => new Map<string, HorizonRecord>())
  const saved = useMemo(() => changes.get(key) ?? readHorizon(key, getBrowserStorage()), [changes, key])
  const [state, setState] = useState<EditorState>(() => ({ key, drafts: new Map() }))
  return horizonEditor(location, saved, state, setState, record => {
    setChanges(previous => new Map(previous).set(key, record))
  })
}

export function horizonEditor(location: Location, saved: HorizonRecord, state: EditorState,
  setState: Dispatch<SetStateAction<EditorState>>, onSave: (record: HorizonRecord) => void) {
  const key = horizonKey(location)
  const { drafts } = state
  const draft = drafts.get(key)
  // Keep unfinished rows local to each station, but never resume an old file read.
  if (state.key !== key) setState({ key, drafts })

  function setDraft(next?: Draft) {
    const updated = new Map(drafts)
    if (next) updated.set(key, next)
    else updated.delete(key)
    setState({ key, drafts: updated })
  }

  async function importFile(file: Blob) {
    if (draft) return
    // Each selection owns a unique state object, even across A → B → A.
    const pending = { key, drafts, reading: true }
    setState(pending)
    try {
      const preview = await readHorizonFile(file, location)
      const imported = { rows: rowsFor(preview), preview, imported: true }
      setState(current => current === pending ? { key, drafts: new Map(drafts).set(key, imported) } : current)
    } catch (error) {
      setState(current => current === pending ? { key, drafts, transferError: (error as Error).message } : current)
    }
  }

  function exportFile() {
    if (!saved.persisted) return
    try {
      downloadHorizon(location, saved.profile)
    } catch {
      setState({ key, drafts, transferError: 'Could not download the saved horizon. Try again.' })
    }
  }

  function edit(example?: HorizonProfile) {
    const rows = rowsFor(example ?? saved.profile)
    setDraft({ preview: example, rows: rows.length ? rows : [{ azimuth: '', altitude: '' }] })
  }
  function preview() {
    if (!draft) return
    const { rows, imported } = draft
    try {
      const profile = createHorizonProfile(rows.map(({ azimuth, altitude }) => ({
        azimuthDeg: azimuth === '' ? NaN : Number(azimuth),
        altitudeDeg: altitude === '' ? NaN : Number(altitude),
      })))
      setDraft({ rows, imported, preview: profile })
    } catch (error) {
      setDraft({ rows, imported, error: (error as Error).message })
    }
  }
  function save(profile: HorizonProfile) {
    onSave(writeHorizon(key, profile, getBrowserStorage()))
    setDraft()
  }
  return {
    stationKey: key, profile: draft?.preview ?? saved.profile, warning: saved.warning, draft,
    reading: state.reading, transferError: state.transferError, canExport: !!saved.persisted,
    importFile, exportFile, cancelRead: () => setState({ key, drafts }),
    edit, preview, save, cancel: () => setDraft(),
    update: (rows: Draft['rows']) => setDraft({ rows, imported: draft?.imported }),
  }
}
