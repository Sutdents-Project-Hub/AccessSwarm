import type { ManualCheck } from '../contracts'
import { commonEffects } from '../effect-match'
import { describe, selectorFor } from './dom'
import { beginEffect, click, dispatchEvent, observedEffects, wheelTargets } from './effects'
import { clock, waitUntilQuiet } from './timing'
import { keyEvent } from './walk'

const nativeFocus = HTMLElement.prototype.focus
const style = getComputedStyle.bind(window)
const timeLimitMs = 6000
const keys = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'PageDown', '+', '-']
type Focusable = HTMLElement | SVGElement
const inside = (element: Element, selector: string, limit: number) => [...element.querySelectorAll<HTMLElement>(selector)].slice(0, limit)

/** Turns the wheel over an element and then over the parts inside it. Returns what changed and whether the page kept the event. */
async function turn(points: Element[][], types: string[]): Promise<{ effects: string[]; taken: boolean }> {
  let taken = false
  for (const group of points.filter((entry) => entry.length)) for (const deltaY of [100, -100]) {
    beginEffect()
    for (const point of group) for (const type of types) {
      if (!dispatchEvent.call(point, new WheelEvent(type, { deltaY, bubbles: true, cancelable: true, composed: true }))) taken = true
    }
    await waitUntilQuiet()
    const effects = observedEffects()
    if (effects.length) return { effects, taken }
  }
  return { effects: [], taken }
}

/** True when a key, or a button beside the element, changes the same place as the wheel did. */
async function otherWay(element: Focusable, changed: string[]): Promise<boolean> {
  const same = () => commonEffects(changed, observedEffects()).length > 0
  const stops = [element, ...inside(element, 'button,a[href],input,select,[tabindex]', 4)].filter((stop) => stop.tabIndex >= 0 || stop === document.body)
  for (const stop of stops) for (const key of keys) {
    nativeFocus.call(stop, { preventScroll: true })
    beginEffect()
    keyEvent(stop, 'keydown', key)
    keyEvent(stop, 'keyup', key)
    if (same()) return true
  }
  for (const button of inside(element.parentElement ?? element, 'button', 6)) {
    beginEffect()
    click.call(button)
    await waitUntilQuiet()
    if (same()) return true
  }
  return false
}

/**
 * Looks for results that only a mouse wheel gives. Many ordinary pages listen to the wheel to follow scrolling or to stop it,
 * so a listener alone says nothing. It changes the page, which is why it has to run last.
 */
export async function wheelChecks(): Promise<ManualCheck[]> {
  const checks: ManualCheck[] = []
  const start = clock()
  let untried = 0
  for (const { node, types, passive } of wheelTargets()) {
    const element = (node instanceof HTMLElement || node instanceof SVGElement) && node !== document.body && node !== document.documentElement ? node : undefined
    if (element && (!element.isConnected || element.matches('input,select,textarea'))) continue
    if (clock() - start > timeLimitMs) { if (!passive) untried++; continue }
    const root = element ?? document.body
    const name = element ? '"' + describe(element).slice(0, 80) + '"' : 'The page'
    const leaves = [...root.querySelectorAll('*:not(script,style,template)')].filter((child) => !child.childElementCount).slice(0, 60)
    const { effects, taken } = await turn([[root], leaves], types)
    const changed = effects.filter((effect) => !/^(?:scroll|focus):/.test(effect) && !/^attribute:html(?: > body:nth-of-type\(1\))?:/.test(effect))
    // While something scrolls, classes and styles are decoration. New text is not.
    const follows = passive || !taken && (!element || /auto|scroll/.test(style(element).overflowX + style(element).overflowY))
    const results = follows ? changed.filter((effect) => /^(?:dom|value):/.test(effect)) : changed
    // Nobody can see from outside what a page draws on a canvas.
    const drawn = taken && !effects.length && !!element && (element.matches('canvas') || !!element.querySelector('canvas'))
    // A page-wide listener that lets the page scroll on is there to follow it.
    if (!drawn && (!results.length || (!element && !taken) || await otherWay(root, results))) continue
    checks.push({ reason: 'uncertain', code: 'unsupported-event', ...(element && { selector: selectorFor(element) }),
      description: name + ' reacts to the mouse wheel. Check that a key does the same.' })
  }
  if (untried) checks.push({ reason: 'uncertain', code: 'candidate-limit',
    description: untried + (untried === 1 ? ' more element that listens' : ' more elements that listen') + ' to the mouse wheel ' + (untried === 1 ? 'was' : 'were') + ' not tried.' })
  return checks
}
