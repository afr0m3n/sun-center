import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import { createHorizonProfile } from '../astronomy/horizon'
import { getHorizonYearDay } from '../astronomy/horizonYear'
import { LocationsContext } from '../locations/useLocations'

// Keep App, YearView, the map and Today time explorer mounted through React.
// Leave unrelated graphs, preferences and editor controls out of this test.
vi.mock('../theme/ThemeControl', () => ({ ThemeControl: () => null }))
vi.mock('../locations/LocationSelector', () => ({ LocationSelector: () => null }))
vi.mock('./AnnualChart', () => ({ AnnualChart: () => null }))
vi.mock('./SunPath', () => ({ SunPath: () => null }))
vi.mock('./AltitudeChart', () => ({ AltitudeChart: () => null }))
vi.mock('./TodayYearScrubber', () => ({ TodayYearScrubber: () => null }))
vi.mock('./HorizonEditor', () => ({ HorizonEditor: () => null }))
vi.mock('./HorizonWeek', () => ({ HorizonWeek: () => null }))
vi.mock('../astronomy/yearStatistics', () => ({
  getYearSolarStatistics: () => ({
    year: 2026,
    days: dates.map(date => ({ date, seasonalContext: {} })),
    seasons: {
      springEquinox: new Date('2026-03-20'), summerSolstice: new Date('2026-06-21'),
      autumnEquinox: new Date('2026-09-23'), winterSolstice: new Date('2026-12-21'),
    },
  }),
}))

const dates = ['2026-03-29', '2026-10-25']
const station = { id: 'a', name: 'Garden', latitude: 50, longitude: 14, elevationMeters: null, timezone: 'Europe/Prague' }
const locations = {
  activeLocation: station, locations: [station], selectLocation: vi.fn(),
  addLocation: vi.fn(), updateLocation: vi.fn(), deleteLocation: vi.fn(),
}

// Node has EventTarget but no DOM. Supply only the host operations needed by
// React DOM and dispatch to its delegated listeners with the chosen target.
class TestNode extends EventTarget {
  nodeType = 1
  nodeName: string
  tagName: string
  ownerDocument = doc
  children: TestNode[] = []
  attributes = new Map<string, string>()
  style = {}
  nodeValue = ''
  focus = vi.fn()
  constructor(name: string) {
    super()
    this.nodeName = this.tagName = name.toUpperCase()
  }
  appendChild(node: TestNode) { this.children.push(node) }
  removeChild(node: TestNode) { this.children.splice(this.children.indexOf(node), 1) }
  insertBefore(node: TestNode, before: TestNode) { this.children.splice(this.children.indexOf(before), 0, node) }
  setAttribute(name: string, value: string) { this.attributes.set(name, value) }
  removeAttribute(name: string) { this.attributes.delete(name) }
  getContext() { return null }
  getBoundingClientRect() { return { left: 10, top: 20, width: 300, height: 240 } }
  get textContent(): string { return this.nodeValue + this.children.map(node => node.textContent).join('') }
  set textContent(value: string) { this.nodeValue = value; this.children = [] }
  all(): TestNode[] { return [this, ...this.children.flatMap(node => node.all())] }
}

const doc = Object.assign(new EventTarget(), {
  createElement: (name: string): TestNode => new TestNode(name),
  createTextNode: (text: string): TestNode => Object.assign(new TestNode('#text'), { nodeType: 3, nodeValue: text }),
  getElementById: vi.fn(),
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('selects by map and keyboard, inspects both Prague instants in Today and returns without recomputing', async () => {
  vi.setSystemTime(new Date('2026-03-29T10:00Z'))
  const container = new TestNode('div')
  const find = (tag: string, label = '') => {
    const node = container.all().find(n => n.tagName === tag && n.textContent.startsWith(label))
    if (!node) throw new Error('Missing ' + tag + ' ' + label)
    return node
  }
  doc.getElementById.mockImplementation(id => container.all().find(n => n.attributes.get('id') === id))
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', { document: doc, HTMLIFrameElement: class {}, setInterval: vi.fn(), clearInterval: vi.fn() })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const days = dates.map(date => getHorizonYearDay(station, date, createHorizonProfile([])))
  const result = { year: 2026, timezone: station.timezone, days, months: [], directMs: 0, shadedMs: 0 }
  const calculate = vi.fn()
  vi.stubGlobal('Worker', class {
    onmessage!: (event: MessageEvent) => void
    terminate() {}
    postMessage() {
      calculate()
      queueMicrotask(() => this.onmessage(new MessageEvent('message', { data: { status: 'ready', result } })))
    }
  })
  const root = createRoot(container as unknown as HTMLElement)
  async function send(target: TestNode, type: string, fields = {}) {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'target', { value: target })
    Object.assign(event, fields)
    await act(async () => { container.dispatchEvent(event) })
  }
  const click = (label: string) => send(find('BUTTON', label), 'click')
  try {
    await act(async () => root.render(<LocationsContext.Provider value={locations}><App /></LocationsContext.Provider>))
    await click('year')
    expect(calculate).not.toHaveBeenCalled()
    await click('Annual direct sun map')
    const canvas = find('CANVAS')
    // First column, 150 minutes down a 240px map, inside the spring gap.
    await send(canvas, 'click', { clientX: 85, clientY: 45.05 })
    expect(container.textContent).toContain('2026-03-29 · 02:30:00 · Unavailable')
    expect(container.textContent).not.toContain('Inspect 02:30')
    await send(canvas, 'keydown', { key: 'ArrowRight' })
    for (const [offset, elapsed] of [['+02:00', 9000], ['+01:00', 12600]]) {
      await click('Inspect 02:30:00 UTC' + offset)
      const slider = container.all().find(n => n.attributes.get('aria-label') === 'Inspect time within selected civil day')
      expect(slider?.attributes.get('aria-valuetext')).toBe('2026-10-25 02:30:00 UTC' + offset)
      expect(slider).toHaveProperty('value', String(elapsed))
      await click('Back to annual direct sun map')
      expect(container.textContent).toContain('2026-10-25 · 02:30:00')
      expect(doc.getElementById('horizon-year').focus).toHaveBeenCalled()
    }
    await click('Reset to 18:00')
    expect(container.textContent).not.toContain('Inspect 02:30')
    expect(container.textContent).toContain('Inspect 18:00:00 UTC+01:00')
    await click('Annual direct sun map')
    expect(container.textContent).not.toContain('Inspect 18:00')
    expect(calculate).toHaveBeenCalledOnce()
  } finally {
    await act(async () => root.unmount())
  }
})
