import { createHorizonProfile } from './horizon'
import { getHorizonYear } from './horizonYear'
import type { YearRequest, YearUpdate } from './horizonYearRunner'

const send = (message: YearUpdate) => self.postMessage(message)

self.onmessage = ({ data }: MessageEvent<YearRequest>) => {
  const { location, year, points } = data
  try {
    const result = getHorizonYear(location, year, createHorizonProfile(points), (_, completed, total) => {
      if (completed === 1 || completed % 5 === 0) send({ status: 'running', completed, total })
    })
    send({ status: 'ready', result })
  } catch {
    send({ status: 'error' })
  }
}
