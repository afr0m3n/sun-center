import { useEffect, useRef } from 'react'
import type { HorizonYearDay } from '../astronomy/horizonYear'
import { minutes, months, colors, states, paintYear } from '../astronomy/horizonYearGrid'

interface MapProps {
  days: HorizonYearDay[]
  index: number
  time: string
  onSelect: (date: string, time: string) => void
}

export function HorizonYearMap({ days, index, time, onSelect }: MapProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = ref.current?.getContext('2d')
    if (context) paintYear(context, days)
  }, [days])
  const [hours, mins] = time.split(':').map(Number)
  const minute = hours * 60 + mins
  function select(x: number, y: number) {
    const day = days[Math.max(0, Math.min(days.length - 1, Math.floor(x)))]
    const value = Math.max(0, Math.min(minutes - 1, Math.floor(y)))
    const pad = (n: number) => String(n).padStart(2, '0')
    onSelect(day.date, pad(Math.floor(value / 60)) + ':' + pad(value % 60))
  }

  return <>
    <div className="sun-map">
      {days.map((day, i) => day.date.endsWith('-01') && <span className="sun-month" key={day.date}
        style={{ left: i / days.length * 100 + '%' }}>{months[Number(day.date.slice(5, 7)) - 1]}</span>)}
      {[0, 6, 12, 18, 24].map(hour => <span className="sun-hour" key={hour}
        style={{ top: hour / 24 * 100 + '%' }}>{String(hour).padStart(2, '0')}:00</span>)}
      <canvas ref={ref} width={days.length} height={minutes} tabIndex={0} role="application"
        aria-label="Direct sun by date and local time" aria-describedby="sun-map-help sun-map-selection"
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect()
          select((event.clientX - rect.left) / rect.width * days.length, (event.clientY - rect.top) / rect.height * minutes)
        }}
        onKeyDown={event => {
          const step = event.shiftKey ? 60 : 1
          switch (event.key) {
            case 'ArrowLeft': select(index - 1, minute); break
            case 'ArrowRight': select(index + 1, minute); break
            case 'ArrowUp': select(index, minute - step); break
            case 'ArrowDown': select(index, minute + step); break
            case 'Home': select(0, minute); break
            case 'End': select(days.length - 1, minute); break
            default: return
          }
          event.preventDefault()
        }} />
      <i className="sun-column" style={{ left: (index + .5) / days.length * 100 + '%' }} />
      <i className="sun-row" style={{ top: (minute + .5) / minutes * 100 + '%' }} />
    </div>
    <div className="sun-legend">{(Object.keys(colors) as Array<keyof typeof colors>).map(key =>
      <span key={key}><i style={{ backgroundColor: colors[key] }} />{states[key]}</span>)}</div>
    <p id="sun-map-help">Tap the map or use ← → for days and ↑ ↓ for minutes. Hold Shift with ↑ ↓ for hours.
      The map is approximate. Repeated times show sun if either occurrence has it. Check exact readings below.</p>
  </>
}
