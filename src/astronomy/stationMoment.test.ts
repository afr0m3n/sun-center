import { describe, expect, it } from 'vitest'
import { getStationMoment } from './stationMoment'
import { getSunPosition } from './sunPosition'
import type { Location } from './types'

const hill: Location = {
  id: 'hill', name: 'Hill', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague',
}
const island: Location = {
  id: 'island', name: 'Island', latitude: 28, longitude: -16, elevationMeters: 120, timezone: 'Atlantic/Canary',
}

describe('station moment', () => {
  it.each([
    ['2026-10-25T00:30:00.123Z', '+02:00'],
    ['2026-10-25T01:30:00.123Z', '+01:00'],
  ])('preserves the solar position and offset of Prague 02:30 at %s', (iso, utcOffset) => {
    const instant = new Date(iso)
    const { altitudeDeg, azimuthDeg } = getSunPosition(hill, instant)
    expect(getStationMoment(hill, instant)).toEqual({
      localDate: '2026-10-25', localTime: '02:30:00', utcOffset, altitudeDeg, azimuthDeg,
    })
  })

  it('skips the missing spring hour in Prague in one second', () => {
    const before = new Date('2026-03-29T00:59:59Z')
    const after = new Date(before.getTime() + 1000)
    expect(getStationMoment(hill, before)).toMatchObject({ localTime: '01:59:59', utcOffset: '+01:00' })
    expect(getStationMoment(hill, after)).toMatchObject({ localTime: '03:00:00', utcOffset: '+02:00' })
  })

  it('shows different dates in Prague and the Canary Islands at the same instant', () => {
    const instant = new Date('2026-01-31T23:15:45Z')
    const { altitudeDeg, azimuthDeg } = getSunPosition(island, instant)
    expect(getStationMoment(hill, instant)).toMatchObject({
      localDate: '2026-02-01', localTime: '00:15:45', utcOffset: '+01:00',
    })
    expect(getStationMoment(island, instant)).toEqual({
      localDate: '2026-01-31', localTime: '23:15:45', utcOffset: '+00:00', altitudeDeg, azimuthDeg,
    })
  })

  it('includes the minutes of a half-hour offset', () => {
    const ridge = { ...hill, latitude: 22, longitude: 88, timezone: 'Asia/Kolkata' }
    expect(getStationMoment(ridge, new Date('2026-05-01T10:45:00Z'))).toMatchObject({
      localTime: '16:15:00', utcOffset: '+05:30',
    })
  })

  it('returns no observation for an invalid instant', () => {
    expect(getStationMoment(hill, new Date(NaN))).toBeNull()
  })

  it('isolates unavailable time zones and observer errors from valid stations', () => {
    const instant = new Date('2026-01-01T12:00:00Z')
    const stations = [{ ...hill, timezone: 'Invalid/Zone' }, { ...hill, latitude: 91 }, island]
    const moments = stations.map(station => getStationMoment(station, instant))
    expect(moments).toEqual([null, null, expect.objectContaining({ localTime: '12:00:00' })])
  })
})
