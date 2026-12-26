import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { createHorizonProfile } from '../astronomy/horizon'
import { horizonKey, readHorizon, type HorizonRecord } from '../locations/horizonStore'
import { serializeHorizon } from '../locations/horizonTransfer'
import { horizonEditor, type EditorState } from '../locations/useHorizon'
import { HorizonEditor } from './HorizonEditor'

const mobile = { id: 'mobile', name: 'Test', latitude: 0, longitude: 0, elevationMeters: 0, timezone: 'UTC' }
const other = { ...mobile, id: 'other' }
const profile = (altitudeDeg: number) => createHorizonProfile([{ azimuthDeg: 0, altitudeDeg }])
const file = (height?: number) => new Blob([serializeHorizon({ ...mobile, id: 'desktop' },
  height === undefined ? createHorizonProfile([]) : profile(height))])

function delayedFile() {
  const blob = file(30)
  const bytes = blob.arrayBuffer()
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  vi.spyOn(blob, 'arrayBuffer').mockImplementation(async () => { await wait; return bytes })
  return { blob, release }
}

function setup(raw: string | null = JSON.stringify(profile(10).points)) {
  const storage = {
    getItem: (key: string) => key === horizonKey(mobile) ? raw : null,
    setItem: vi.fn(),
  }
  vi.stubGlobal('window', { localStorage: storage })
  const changes = new Map<string, HorizonRecord>()
  let state: EditorState = { key: horizonKey(mobile), drafts: new Map() }
  function editor(site = mobile) {
    const key = horizonKey(site)
    const saved = changes.get(key) ?? readHorizon(key, storage)
    return horizonEditor(site, saved, state, next => {
      state = typeof next === 'function' ? next(state) : next
    }, record => changes.set(key, record))
  }
  return { editor, writes: storage.setItem, html: () => renderToStaticMarkup(<HorizonEditor horizon={editor()} />) }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('previews without writing, cancels and saves only under the active local ID', async () => {
  const { editor, writes, html } = setup()
  expect(html()).toContain('coordinates and elevation')
  await editor().importFile(file(30))
  expect(editor().profile.altitudeAt(0)).toBe(30)
  expect(html()).not.toContain('Import horizon')
  editor().cancel()
  expect(editor().profile.altitudeAt(0)).toBe(10)
  await editor().importFile(file(30))
  expect(writes).not.toHaveBeenCalled()
  editor().save(editor().draft!.preview!)
  expect(writes).toHaveBeenCalledExactlyOnceWith(horizonKey(mobile), JSON.stringify(profile(30).points))
  expect(editor().draft).toBeUndefined()
  expect(editor(other).profile.points).toEqual([])
})

it('keeps an empty import flat on repeat preview and distinguishes missing from saved []', async () => {
  const { editor, writes, html } = setup(null)
  expect(editor().canExport).toBe(false)
  await editor().importFile(file())
  expect(html()).toContain('0 points')
  expect(editor().draft?.rows).toEqual([])
  editor().preview()
  expect(editor().draft?.preview?.points).toEqual([])
  expect(writes).not.toHaveBeenCalled()
  editor().save(editor().profile)
  expect(writes).toHaveBeenCalledExactlyOnceWith(horizonKey(mobile), '[]')
  expect(editor().canExport).toBe(true)
  expect(setup('[]').editor().canExport).toBe(true)
})

it('ignores delayed success and failure after station changes, even on return', async () => {
  const { editor, writes } = setup()
  for (const blob of [file(30), new Blob(['{'])]) {
    const pending = editor().importFile(blob)
    editor(other)
    editor()
    await pending
    expect(editor().draft).toBeUndefined()
    expect(editor().transferError).toBeUndefined()
    expect(editor().reading).toBeFalsy()
  }
  expect(writes).not.toHaveBeenCalled()
})

it('honours the last selection even when it fails, and allows cancellation while reading', async () => {
  const { editor, writes } = setup()
  for (const valid of [true, false]) {
    const { blob, release } = delayedFile()
    const first = editor().importFile(blob)
    expect(editor().reading).toBe(true)
    await editor().importFile(valid ? file(40) : new Blob(['{']))
    release()
    await first
    expect(editor().profile.altitudeAt(0)).toBe(valid ? 40 : 10)
    if (!valid) expect(editor().transferError).toMatch(/JSON/)
    editor().cancel()
  }
  const pending = editor().importFile(file(30))
  editor().cancelRead()
  await pending
  expect(editor().draft).toBeUndefined()
  expect(writes).not.toHaveBeenCalled()
})

it('protects unfinished edits from pending and new imports and keeps them local to the station', async () => {
  const { editor, writes } = setup()
  const pending = editor().importFile(file(30))
  editor().edit()
  const rows = [{ azimuth: '42', altitude: '' }]
  editor().update(rows)
  await pending
  await editor().importFile(file(40))
  expect(editor(other).draft).toBeUndefined()
  expect(editor().draft?.rows).toEqual(rows)
  expect(writes).not.toHaveBeenCalled()
})

it('keeps failed saves in memory with a warning and prevents volatile exports', async () => {
  const { editor, writes, html } = setup()
  writes.mockImplementation(() => { throw new Error('full') })
  await editor().importFile(file(30))
  editor().save(editor().profile)
  expect(editor().profile.altitudeAt(0)).toBe(30)
  expect(editor().canExport).toBe(false)
  await editor().importFile(new Blob(['{']))
  expect(html()).toContain('only until you reload')
  expect(html()).toContain('Invalid JSON')
})

it('downloads only the saved profile under a fixed name and revokes the temporary URL', async () => {
  const { editor } = setup()
  vi.useFakeTimers()
  const link = { href: '', download: '', click: vi.fn() }
  vi.stubGlobal('document', { createElement: () => link })
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  editor().edit(profile(60))
  editor().exportFile()
  expect(link.download).toBe('sun-center-horizon.json')
  expect(link.click).toHaveBeenCalledOnce()
  expect(await (create.mock.calls[0][0] as Blob).text()).toBe(serializeHorizon(mobile, profile(10)))
  vi.runAllTimers()
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:test')
})
