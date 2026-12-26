import { useEffect, useMemo, useState } from 'react'
import type { HorizonProfile } from '../astronomy/horizon'
import { defaultHorizonTime } from '../astronomy/horizonYear'
import { runHorizonYear, type YearRequest, type YearUpdate } from '../astronomy/horizonYearRunner'
import type { Location } from '../astronomy/types'
import type { ScheduleState } from './HorizonSchedule'

// Keep the last completed calculation across collapse and trips to Today.
// The request contains only JSON data, including the active preview points.
export function useHorizonYear(location: Location, year: number, profile: HorizonProfile, preview: boolean, visible: boolean) {
  // Match horizonKey's station identity. Only the UI needs the display name.
  const key = useMemo(() => {
    const { id, latitude, longitude, elevationMeters, timezone } = location
    return JSON.stringify({
      location: { id, latitude, longitude, elevationMeters: elevationMeters ?? 0, timezone, name: '' },
      year, points: profile.points, preview,
    })
  }, [location, year, profile, preview])
  const request = useMemo<YearRequest>(() => JSON.parse(key), [key])
  const [expanded, setExpanded] = useState(false)
  const [time, setTime] = useState(defaultHorizonTime)
  const [state, setState] = useState<{ request: YearRequest, update?: YearUpdate, schedule?: ScheduleState }>({ request })
  const open = expanded && visible
  const update = state.request === request ? state.update : undefined
  // Invalidate before rendering buttons, including on an A → B → A switch.
  if (state.request !== request || (!open && update && update.status !== 'ready')) {
    setState({ request })
  }
  const running = open && (!update || update.status === 'running')
  useEffect(() => {
    if (!running) return
    return runHorizonYear(request, message => {
      setState(current => current.request === request ? { request, update: message } : current)
    })
  }, [request, running])

  return {
    expanded, setExpanded, time, setTime, update, preview,
    schedule: state.schedule,
    setSchedule: (schedule: ScheduleState) => setState(current =>
      current.request === request && current.update === update ? { ...current, schedule } : current),
    retry: () => setState({ request }),
  }
}
