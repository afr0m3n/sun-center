import { expect, it, vi } from 'vitest'
import { createHorizonProfile } from '../astronomy/horizon'
import { readHorizonFile, serializeHorizon } from './horizonTransfer'

const station = { latitude: 0, longitude: 0, elevationMeters: 0 }
const desktop = { ...station, id: 'desktop', name: 'Synthetic', timezone: 'UTC', elevationMeters: null }
const mobile = { ...station, id: 'mobile', name: 'Test', timezone: 'Etc/UTC' }
const north = { azimuthDeg: 0, altitudeDeg: 90 }
const documentV1 = { version: 1, station, points: [north] }

function read(text: string) {
  return readHorizonFile(new Blob([text]), mobile)
}

it('transfers only station geometry and angles across local IDs and preserves interpolation', async () => {
  const profile = createHorizonProfile([{ azimuthDeg: 270, altitudeDeg: 0 }, { azimuthDeg: 45, altitudeDeg: 22.5 }])
  const text = serializeHorizon(desktop, profile)
  expect(JSON.parse(text)).toEqual({ version: 1, station, points: profile.points })
  const imported = await read(text)
  expect(imported.points).toEqual(profile.points)
  for (const [bearing, altitude] of [[270, 0], [315, 7.5], [0, 15], [45, 22.5], [135, 13.5]]) {
    expect(imported.altitudeAt(bearing)).toBeCloseTo(altitude)
  }
  for (const bearing of [0, 45, 93.5, 270, 359]) {
    expect(imported.altitudeAt(bearing)).toBe(profile.altitudeAt(bearing))
  }
})

it('accepts a flat horizon at exactly 64 KiB and rejects a larger file before reading', async () => {
  const text = serializeHorizon(desktop, createHorizonProfile([])).padEnd(65536)
  const flat = await read(text)
  expect(flat.points).toEqual([])
  expect(flat.altitudeAt(180)).toBe(0)
  const oversized = new Blob([text, ' '])
  const readBytes = vi.spyOn(oversized, 'arrayBuffer')
  await expect(readHorizonFile(oversized, mobile)).rejects.toThrow(/64 KiB/)
  expect(readBytes).not.toHaveBeenCalled()
})

it('rejects unreadable files, invalid UTF-8, broken JSON and repeated fields', async () => {
  const file = new Blob()
  vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('unavailable'))
  await expect(readHorizonFile(file, mobile)).rejects.toThrow(/Could not read/)
  await expect(readHorizonFile(new Blob([new Uint8Array([0xff])]), mobile)).rejects.toThrow(/UTF-8/)
  await expect(read('{')).rejects.toThrow(/JSON/)
  await expect(read('{"version":2,' + JSON.stringify(documentV1).slice(1))).rejects.toThrow(/Duplicate/)
})

it('requires matching coordinates and effective elevation', async () => {
  const file = new Blob([JSON.stringify(documentV1)])
  for (const change of [{ latitude: 0.001 }, { longitude: -0.001 }, { elevationMeters: 1 }]) {
    await expect(readHorizonFile(file, { ...mobile, ...change })).rejects.toThrow(/do not match/)
  }
})

it('rejects extra fields, missing fields, wrong types, versions and invalid station values', async () => {
  for (const data of [
    null, [], { version: 1, station }, { ...documentV1, history: [] },
    { ...documentV1, version: 2 }, { ...documentV1, version: '1' },
    { ...documentV1, station: mobile }, { ...documentV1, station: { ...station, elevationMeters: null } },
    { ...documentV1, station: { ...station, latitude: '0' } },
    { ...documentV1, points: {} }, { ...documentV1, points: [null] },
    { ...documentV1, points: [{ ...north, name: 'roof' }] },
    { ...documentV1, points: [{ ...north, azimuthDeg: '0' }] },
  ]) {
    await expect(read(JSON.stringify(data))).rejects.toThrow()
  }
  for (const change of [{ latitude: 91 }, { longitude: -181 }, { elevationMeters: 100001 }, { elevationMeters: -501 }]) {
    await expect(read(JSON.stringify({ ...documentV1, station: { ...station, ...change } }))).rejects.toThrow(/Invalid station/)
  }
})

it('applies the existing point limits, including north wraparound and non-finite angles', async () => {
  const points = Array.from({ length: 360 }, (_, azimuthDeg) => ({ azimuthDeg, altitudeDeg: 0 }))
  expect((await read(JSON.stringify({ ...documentV1, points }))).points).toHaveLength(360)
  const tooMany = Array.from({ length: 361 }, (_, i) => ({ azimuthDeg: i / 2, altitudeDeg: 0 }))
  await expect(read(JSON.stringify({ ...documentV1, points: tooMany }))).rejects.toThrow(/360 horizon points/)
  const north360 = { ...north, azimuthDeg: 360 }
  for (const invalid of [[...points, north360], [north, north360], [{ ...north, altitudeDeg: 91 }], [{ ...north, azimuthDeg: -1 }]]) {
    await expect(read(JSON.stringify({ ...documentV1, points: invalid }))).rejects.toThrow()
  }
  await expect(read(JSON.stringify(documentV1).replace('"altitudeDeg":90', '"altitudeDeg":1e999'))).rejects.toThrow(/altitude/)
})
