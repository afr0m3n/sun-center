import type { HorizonPoint } from './horizon'
import type { HorizonYear } from './horizonYear'
import type { Location } from './types'

export interface YearRequest {
  location: Location
  year: number
  points: readonly HorizonPoint[]
}

export type YearUpdate =
  | { status: 'running', completed: number, total: number }
  | { status: 'ready', result: HorizonYear }
  | { status: 'error' }

// Each invocation owns one worker. Ignore already queued messages even if
// a later request returns to exactly the same station and profile.
export function runHorizonYear(request: YearRequest, update: (message: YearUpdate) => void) {
  let worker: Worker | undefined
  let active = true
  function stop() {
    if (!active) return
    active = false
    worker?.terminate()
  }
  function receive(message: YearUpdate) {
    if (!active) return
    if (message.status !== 'running') stop()
    update(message)
  }
  const fail = () => receive({ status: 'error' })
  try {
    worker = new Worker(new URL('./horizonYear.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<YearUpdate>) => receive(event.data)
    worker.onerror = fail
    worker.onmessageerror = fail
    worker.postMessage(request)
  } catch {
    fail()
  }
  return stop
}
