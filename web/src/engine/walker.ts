import type { Position, StepResult } from './contracts'

export type ArrowKey = NonNullable<Position['arrows']>
type Trap = NonNullable<StepResult['trap']>

/** Presses keys on a page. One version sends events inside the preview, the other uses a real keyboard. */
export interface Walker {
  /** Where focus is now, seen from the control the step wants. */
  position(): Promise<Position>
  /** Resolves to true when the page cancelled the key. */
  tab(): Promise<boolean | void>
  escape(): Promise<void>
  arrow(key: ArrowKey): Promise<void>
  /** Continues from the top after Tab has left the page. */
  restart(): Promise<void>
}

export interface Walk { path: string[]; keys: number; trap?: Trap }

const across: Record<ArrowKey, ArrowKey> = { ArrowRight: 'ArrowDown', ArrowDown: 'ArrowRight', ArrowLeft: 'ArrowUp', ArrowUp: 'ArrowLeft' }
const back: Record<ArrowKey, ArrowKey> = { ArrowRight: 'ArrowLeft', ArrowLeft: 'ArrowRight', ArrowDown: 'ArrowUp', ArrowUp: 'ArrowDown' }
/** Towards the control first. Widgets differ in which arrows they answer, and not every right-to-left page swaps two of them. */
const waysFrom = (key: ArrowKey) => [key, across[key], back[key], back[across[key]]]

/** A date field or a component holds several stops of its own, which the document reports as one. */
const innerStops = 30

/*
 * Goes to a control the way a keyboard user would: Tab, plus arrow keys inside radio groups and widgets.
 * When Tab goes round in a circle, press Escape and then Tab at every stop of the circle. That happens on every
 * page and for every method, and the way out only counts if visible text on the page explains it (WCAG 2.1.2).
 * Nothing here knows whether a page has been repaired.
 */
export async function walkToControl(walker: Walker, log: Walk): Promise<boolean> {
  let here = await walker.position()
  if (here.reached) return true
  const seen = new Set<string>()
  let lap: string[] = []
  const visit = (active: string | null) => { if (active) { seen.add(active); lap.push(active) } }
  async function press(action: () => Promise<boolean | void>): Promise<boolean> {
    const before = here.active
    log.keys++
    const cancelled = await action()
    here = await walker.position()
    if (here.active && here.active !== before) log.path.push(here.active)
    return cancelled === true
  }
  async function useArrows(first: ArrowKey): Promise<boolean> {
    const tried = new Set<string>()
    let ways = waysFrom(first)
    for (let count = 0; count < 60 && !here.reached; count++) {
      if (!here.arrows) return false
      if (here.grid) ways = waysFrom(here.arrows)
      const from = here.current ?? here.active
      // Keep to one direction until it ends or goes round, then try the next one from there.
      const way = ways.find((key) => !tried.has(from + ' ' + key))
      if (!way) return false
      ways = ways.slice(ways.indexOf(way))
      tried.add(from + ' ' + way)
      await press(() => walker.arrow(way))
      if ((here.current ?? here.active) === from) ways = ways.slice(1)
    }
    return here.reached
  }

  visit(here.active)
  let arrowsTried: string | null = null
  let inside = 0
  let exits = 0
  const limit = here.stops.length * 3 + innerStops + 12
  for (let count = 0; count < limit; count++) {
    if (here.arrows && here.active !== arrowsTried) {
      const from = here.active
      if (await useArrows(here.arrows)) return true
      arrowsTried = here.active
      if (here.active !== from) visit(here.active)
    }
    const origin = here
    // A plain Tab would type into a field that says "press Escape, then Tab", so follow the visible instruction.
    if (here.escapeFirst) await press(async () => { await walker.escape() })
    if (here.reached) return true
    const cancelled = await press(walker.tab)
    if (here.reached) return true
    if (!here.active) {
      if (++exits > 1) return false
      lap = []
      await walker.restart()
      here = await walker.position()
      continue
    }
    if (here.active === origin.active && origin.segmented && inside++ < innerStops) continue
    inside = 0
    if (!seen.has(here.active)) { visit(here.active); continue }
    const circling = here.active === origin.active || lap.includes(here.active)
    // Tab cannot be blamed for a control that is no tab stop in the first place.
    if (!circling || !here.expected || here.stops.every((stop) => seen.has(stop))) return false
    const trap: Trap = { selector: origin.active ?? here.active, reason: cancelled ? 'cancelled' : 'refocused' }
    let left = false
    for (let turn = 0; turn <= lap.length && !left; turn++) {
      const stop = here
      await press(async () => { await walker.escape() })
      if (here.active === stop.active) await press(walker.tab)
      if (here.active && seen.has(here.active)) continue
      left = true
      if (!stop.exitHint) {
        log.trap = { ...trap, selector: stop.active ?? trap.selector, undisclosed: true }
        return false
      }
    }
    if (!left) { log.trap = trap; return false }
    if (here.reached) return true
    lap = []
    visit(here.active)
  }
  return false
}
