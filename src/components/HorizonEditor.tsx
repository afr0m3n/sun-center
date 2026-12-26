import { useRef } from 'react'
import { createHorizonProfile, MAX_HORIZON_POINTS } from '../astronomy/horizon'
import type { useHorizon } from '../locations/useHorizon'

const example = createHorizonProfile([
  { azimuthDeg: 80, altitudeDeg: 0 }, { azimuthDeg: 100, altitudeDeg: 65 }, { azimuthDeg: 120, altitudeDeg: 0 },
  { azimuthDeg: 240, altitudeDeg: 0 }, { azimuthDeg: 260, altitudeDeg: 65 }, { azimuthDeg: 280, altitudeDeg: 0 },
])

function focusPreview(message: HTMLParagraphElement | null) {
  message?.focus()
}

export function HorizonEditor({ horizon }: { horizon: ReturnType<typeof useHorizon> }) {
  const { draft, warning, edit, update, preview, cancel, save } = horizon
  const picker = useRef<HTMLInputElement>(null)
  return <div className="horizon-editor">
    {warning && <p role="alert">{warning}</p>}
    {!draft ? <>
      <div className="horizon-actions">
        <button onClick={() => edit()}>Edit horizon</button>
        <button onClick={() => edit(example)}>Preview example</button>
        <span>{horizon.profile.points.length} {horizon.profile.points.length === 1 ? 'point' : 'points'} · active station</span>
      </div>
      <div className="horizon-transfer">
        <p id="horizon-privacy">The JSON file contains your station’s coordinates and elevation. Share it privately.</p>
        <div className="horizon-actions">
          <button disabled={!horizon.canExport} aria-describedby="horizon-privacy"
            onClick={horizon.exportFile}>Export saved horizon</button>
          <input key={horizon.stationKey} hidden ref={picker} type="file" accept=".json,application/json" onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void horizon.importFile(file)
          }} />
          <button aria-describedby="horizon-import" onClick={() => {
            horizon.cancelRead()
            picker.current?.click()
          }}>Import horizon</button>
          {horizon.reading && <button onClick={horizon.cancelRead}>Cancel import</button>}
        </div>
        <p id="horizon-import">Choose one matching station file (up to 64 KiB) to preview before saving.</p>
        {horizon.reading && <p role="status">Reading horizon file…</p>}
        {horizon.transferError && <p role="alert">{horizon.transferError}</p>}
      </div>
    </> : <>
      {draft.imported && <p role="status" tabIndex={-1} ref={focusPreview}>Imported horizon · {draft.rows.length === 1 ? '1 point' : `${draft.rows.length} points`}.
        {' '}Save horizon replaces this station’s profile. Cancel keeps the previous profile.</p>}
      {draft.preview === example && <p>Illustration only · two fictional obstacles.</p>}
      <p>Compass azimuth 0–360° from north, altitude 0–90° above level. One point covers all directions.
        Add level points on both sides of an obstacle. Up to {MAX_HORIZON_POINTS} unique bearings.</p>
      {draft.rows.map((row, i) => <div className="horizon-row" key={i}>
        {(['azimuth', 'altitude'] as const).map(field => <label key={field}>
          {field === 'azimuth' ? 'Azimuth' : 'Altitude'} {i + 1} (°)
          <input type="number" step="any" min={0} max={field === 'azimuth' ? 360 : 90} value={row[field]}
            onChange={event => update(draft.rows.map((item, index) =>
              index === i ? { ...item, [field]: event.target.value } : item))} />
        </label>)}
        <button aria-label={`Remove point ${i + 1}`} onClick={() => update(draft.rows.filter((_, index) => index !== i))}>Remove</button>
      </div>)}
      {draft.error && <p role="alert">{draft.error}</p>}
      <div className="horizon-actions">
        <button disabled={draft.rows.length >= MAX_HORIZON_POINTS}
          onClick={() => update([...draft.rows, { azimuth: '', altitude: '' }])}>+ Add point</button>
        <button onClick={preview}>Preview</button>
        <button disabled={!draft.preview} onClick={() => draft.preview && save(draft.preview)}>Save horizon</button>
        <button onClick={cancel}>Cancel</button>
        {!draft.imported && <button onClick={() => save(createHorizonProfile([]))}>Reset this station</button>}
      </div>
    </>}
  </div>
}
