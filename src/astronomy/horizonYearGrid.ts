import type { HorizonYearDay } from './horizonYear'

export const minutes = 1440
export const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const states = {
  direct: 'Direct sun', shaded: 'Blocked by obstacles', night: 'Night', unavailable: 'Unavailable',
}
export const colors = { direct: '#ffcb54', shaded: '#568dc4', night: '#17283e', unavailable: '#ef769a' }

// One pixel per local minute at HH:mm:00. Paint all spans of each layer
// before the next so either occurrence can supply sun on a repeated hour.
export function paintYear(ctx: CanvasRenderingContext2D, days: HorizonYearDay[]) {
  ctx.fillStyle = colors.unavailable
  ctx.fillRect(0, 0, days.length, minutes)
  days.forEach((day, x) => {
    if (!day.available) return
    for (const layer of ['night', 'shaded', 'direct'] as const) {
      ctx.fillStyle = colors[layer]
      for (const span of day.spans) {
        const windows = layer === 'night' ? [span] : layer === 'shaded' ? day.daylight : day.windows
        for (const window of windows) {
          const start = Math.ceil((Math.max(span.start, +window.start) - span.originMs) / 60000)
          const end = Math.ceil((Math.min(span.end, +window.end) - span.originMs) / 60000)
          if (end > start) ctx.fillRect(x, start, 1, end - start)
        }
      }
    }
  })
}
