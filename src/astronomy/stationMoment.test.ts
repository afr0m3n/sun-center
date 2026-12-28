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

describe('station clock boundaries', () => {
  it('preserves historical offset seconds in Monrovia at the Unix epoch', () => {
    const bay = { ...island, latitude: 6, longitude: -10, timezone: 'Africa/Monrovia' }
    expect(getStationMoment(bay, new Date(0))).toMatchObject({
      localDate: '1969-12-31', localTime: '23:15:30', utcOffset: '-00:44:30',
    })
  })

  it.each([
    ['2026-10-25T00:30:00Z', -46.66, 37.79],
    ['2026-10-25T01:30:00Z', -39.65, 55.53],
  ] as const)('places the Sun northeast below the horizon at Prague 02:30 (%s)', (iso, altitude, azimuth) => {
    // Geometric estimates for 50° N, 14° E. Allow 1° for refraction and rounding.
    const moment = getStationMoment(hill, new Date(iso))
    expect(moment).not.toBeNull()
    expect(Math.abs(moment!.altitudeDeg - altitude)).toBeLessThan(1)
    expect(Math.abs(moment!.azimuthDeg - azimuth)).toBeLessThan(1)
  })

  it('distinguishes the two 01:45 readings only thirty minutes apart on Lord Howe', () => {
    const site = { ...island, latitude: -31.5, longitude: 159, timezone: 'Australia/Lord_Howe' }
    const clock = { localDate: '2026-04-05', localTime: '01:45:00' }
    expect(getStationMoment(site, new Date('2026-04-04T14:45:00Z'))).toMatchObject({ ...clock, utcOffset: '+11:00' })
    expect(getStationMoment(site, new Date('2026-04-04T15:15:00Z'))).toMatchObject({ ...clock, utcOffset: '+10:30' })
  })

  it('skips a whole date in Apia while the same second advances normally in Prague', () => {
    const site = { ...island, latitude: -14, longitude: -172, timezone: 'Pacific/Apia' }
    const before = new Date('2011-12-30T09:59:59Z')
    const after = new Date('2011-12-30T10:00:00Z')
    expect(getStationMoment(site, before)).toMatchObject({
      localDate: '2011-12-29', localTime: '23:59:59', utcOffset: '-10:00',
    })
    expect(getStationMoment(site, after)).toMatchObject({
      localDate: '2011-12-31', localTime: '00:00:00', utcOffset: '+14:00',
    })
    expect(getStationMoment(hill, after)).toMatchObject({
      localDate: '2011-12-30', localTime: '11:00:00', utcOffset: '+01:00',
    })
  })

  it('keeps the sign and minutes of a negative fractional offset across New Year', () => {
    const site = { ...hill, latitude: 48, longitude: -53, timezone: 'America/St_Johns' }
    expect(getStationMoment(site, new Date('2026-01-01T03:29:59Z'))).toMatchObject({
      localDate: '2025-12-31', localTime: '23:59:59', utcOffset: '-03:30',
    })
  })
})
