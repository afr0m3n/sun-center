import { expect, it } from 'vitest'
import { createHorizonProfile } from '../astronomy/horizon'
import { horizonKey, readHorizon, writeHorizon } from './horizonStore'

const site = { id: 'a', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague' }
const key = horizonKey(site)
const roof = createHorizonProfile([{ azimuthDeg: 90, altitudeDeg: 23 }])

it('isolates changed coordinates, height and ID, preserving profiles on rename and selective reset', () => {
  const records = new Map<string, string>()
  const storage = { getItem: (id: string) => records.get(id) ?? null, setItem: (id: string, value: string) => records.set(id, value) }
  writeHorizon(key, roof, storage)
  expect(horizonKey({ ...site, name: 'Terrace', elevationMeters: 0 })).toBe(key)
  for (const change of [{ latitude: 51 }, { longitude: 15 }, { elevationMeters: 1 }, { id: 'b' }]) {
    const other = horizonKey({ ...site, ...change })
    expect(readHorizon(other, storage).profile.points).toEqual([])
    writeHorizon(other, roof, storage)
    writeHorizon(other, createHorizonProfile([]), storage)
    expect(readHorizon(other, storage).profile.points).toEqual([])
    expect(readHorizon(key, storage).profile.points).toEqual(roof.points)
  }
})

it('rejects damaged profiles and flags volatile writes', () => {
  const fail = (): never => { throw new Error('denied') }
  for (const raw of ['{', 'null', '[{}]', '[{"azimuthDeg":2,"altitudeDeg":91}]']) {
    const record = readHorizon(key, { getItem: () => raw, setItem: fail })
    expect(record.warning).toMatch(/Invalid/)
    expect(record.profile.points).toEqual([])
  }
  for (const storage of [null, { getItem: fail, setItem: fail }]) {
    expect(readHorizon(key, storage).warning).toBeTruthy()
    expect(writeHorizon(key, roof, storage)).toMatchObject({ profile: roof, warning: expect.any(String) })
  }
})
