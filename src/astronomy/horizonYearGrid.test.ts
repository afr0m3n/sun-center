import { expect, it } from 'vitest'
import { createHorizonProfile } from './horizon'
import { getHorizonYearDay, type HorizonYearDay } from './horizonYear'
import { colors, minutes, paintYear } from './horizonYearGrid'

const station = { id: 'a', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague' }
function column(day: HorizonYearDay) {
  const pixels = Array<string>(minutes)
  const context = {
    fillStyle: '',
    fillRect(_x: number, y: number, _width: number, height: number) {
      pixels.fill(this.fillStyle, y, y + height)
    },
  }
  paintYear(context as CanvasRenderingContext2D, [day])
  return pixels
}

it('leaves exactly the spring gap unpainted over the unavailable layer', () => {
  const pixels = column(getHorizonYearDay(station, '2026-03-29', createHorizonProfile([])))
  expect(pixels.slice(120, 180)).toEqual(Array(60).fill(colors.unavailable))
  expect(pixels.filter(color => color === colors.unavailable)).toHaveLength(60)
})

it('preserves direct sun from the first fold when the second is shaded', () => {
  const day = getHorizonYearDay(station, '2026-10-25', createHorizonProfile([]))
  if (!day.available) throw new Error(day.date)
  const start = new Date('2026-10-25T00:30:00Z')
  const pixels = column({
    ...day,
    windows: [{ start, end: new Date(+start + 60000) }],
    daylight: [{ start, end: new Date(+start + 3700000) }],
  })
  expect(pixels.slice(149, 152)).toEqual([colors.shaded, colors.direct, colors.shaded])
})

it('distinguishes obstacles from night under a 90° profile', () => {
  const roof = createHorizonProfile([{ azimuthDeg: 0, altitudeDeg: 90 }])
  const pixels = column(getHorizonYearDay(station, '2026-06-21', roof))
  expect(pixels[0]).toBe(colors.night)
  expect(pixels[720]).toBe(colors.shaded)
  expect(pixels).not.toContain(colors.direct)
})

it('keeps the entire skipped date unavailable', () => {
  expect(column({ date: '2011-12-30', available: false })).toEqual(Array(minutes).fill(colors.unavailable))
})

it('paints exactly 02:00 through 02:29 as unavailable during the Lord Howe jump', () => {
  const island = { ...station, timezone: 'Australia/Lord_Howe', latitude: -31.5, longitude: 159 }
  const pixels = column(getHorizonYearDay(island, '2026-10-04', createHorizonProfile([])))
  expect(pixels.slice(119, 151)).toEqual([colors.night, ...Array(30).fill(colors.unavailable), colors.night])
  expect(pixels.filter(pixel => pixel === colors.unavailable)).toHaveLength(30)
})

it('samples at the exact minute even when both window edges are one millisecond past it', () => {
  const day = getHorizonYearDay({ ...station, timezone: 'UTC' }, '2026-06-21', createHorizonProfile([]))
  if (!day.available) throw new Error(day.date)
  const windows = [{
    start: new Date('2026-06-21T18:00:00.001Z'),
    end: new Date('2026-06-21T18:01:00.001Z'),
  }]
  const pixels = column({ ...day, windows })
  expect(pixels.slice(1080, 1083)).toEqual([colors.shaded, colors.direct, colors.shaded])
})
