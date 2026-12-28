import { memo, useState } from 'react'
import { formatDegrees } from '../astronomy/formatting'
import { getStationMoment } from '../astronomy/stationMoment'
import type { Location } from '../astronomy/types'
import { useLocations } from '../locations/useLocations'

interface StationRowProps {
  location: Location
  instant: Date
  active: boolean
}

const StationRow = memo(function StationRow({ location, instant, active }: StationRowProps) {
  const moment = getStationMoment(location, instant)
  return <li aria-current={active ? 'true' : undefined}>
    <strong>{location.name}{active && <span> · Active</span>}</strong>
    {moment ? <>
      <time dateTime={instant.toISOString()}>{moment.localDate} {moment.localTime} UTC{moment.utcOffset}</time>
      <span>Altitude <b>{formatDegrees(moment.altitudeDeg)}</b></span>
      <span>Azimuth <b>{formatDegrees(moment.azimuthDeg)}</b></span>
    </> : <span>Unavailable</span>}
  </li>
})

export function StationMoment({ instant, isLive }: { instant: Date; isLive: boolean }) {
  const { locations, activeLocation } = useLocations()
  const [expanded, setExpanded] = useState(false)
  if (locations.length < 2) return null

  return <section className="panel station-moment">
    <h2>
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(open => !open)}>
        <span><span aria-hidden="true">{expanded ? '−' : '+'}</span> Saved stations</span>
        <span className={`mode-badge ${isLive ? 'live' : 'inspect'}`}>{isLive ? 'LIVE' : 'INSPECT'}</span>
      </button>
    </h2>
    {expanded && <ul>
      {locations.map(location => <StationRow key={location.id} location={location}
        instant={instant} active={location.id === activeLocation.id} />)}
    </ul>}
  </section>
}
