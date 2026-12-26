import { afterEach, expect, it, vi } from 'vitest'
import { runHorizonYear } from './horizonYearRunner'

const request = {
  location: { id: 'a', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague' },
  year: 2026, points: [],
}

afterEach(() => vi.unstubAllGlobals())

it('reports a worker startup failure without leaving a pending calculation', () => {
  vi.stubGlobal('Worker', class {
    constructor() { throw new Error('Worker unavailable') }
  })
  const update = vi.fn()
  const cancel = runHorizonYear(request, update)
  cancel()
  expect(update.mock.calls).toEqual([[{ status: 'error' }]])
})

it('terminates once if sending the request throws before progress', () => {
  const terminate = vi.fn()
  vi.stubGlobal('Worker', class {
    terminate = terminate
    postMessage() { throw new Error('Cannot clone request') }
  })
  const update = vi.fn()
  const cancel = runHorizonYear(request, update)
  cancel()
  expect(update.mock.calls).toEqual([[{ status: 'error' }]])
  expect(terminate).toHaveBeenCalledOnce()
})

it('discards queued progress after an unreadable response, even during error handling', () => {
  const terminate = vi.fn()
  let failed!: () => void
  let progress!: () => void
  vi.stubGlobal('Worker', class {
    terminate = terminate
    onmessageerror!: () => void
    onmessage!: (event: MessageEvent) => void
    postMessage() {
      failed = this.onmessageerror
      progress = () => this.onmessage(new MessageEvent('message', {
        data: { status: 'running', completed: 1, total: 365 },
      }))
    }
  })
  const update = vi.fn().mockImplementationOnce(() => progress())
  const cancel = runHorizonYear(request, update)
  failed()
  progress()
  cancel()
  expect(update.mock.calls).toEqual([[{ status: 'error' }]])
  expect(terminate).toHaveBeenCalledOnce()
})
