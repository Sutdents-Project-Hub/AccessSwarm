import type { ManualCheck } from '../contracts'
import { describe, selectorFor } from './dom'
import { otherGestureTargets } from './effects'
import { visible } from './visibility'

const shadowHosts = new Set<Element>()
export function installShadowDiscovery() {
  const attach = Element.prototype.attachShadow
  Element.prototype.attachShadow = function (options) {
    shadowHosts.add(this)
    return attach.call(this, options)
  }
}

const gestureNames: Record<string, string> = {
  dblclick: 'a double click', contextmenu: 'a right click', auxclick: 'a middle click', touchstart: 'touch', touchend: 'touch',
}

/** Parts of the page the automatic checks cannot see into. Any of them rules out an unconditional pass. */
export function blindSpots(): ManualCheck[] {
  const checks: ManualCheck[] = []
  const hosts = new Map<string, Element>()
  for (const element of [...shadowHosts, ...document.querySelectorAll('body *')]) {
    if (element.isConnected && (shadowHosts.has(element) || element.localName.includes('-')) && !hosts.has(element.localName)) hosts.set(element.localName, element)
  }
  for (const [name, element] of hosts) {
    checks.push({ reason: 'uncertain', code: 'custom-element', selector: selectorFor(element),
      description: 'Controls inside <' + name + '> were not tested. Try them with the keyboard.' })
  }
  for (const { element, types } of otherGestureTargets().slice(0, 12)) {
    const gesture = [...new Set(types.map((type) => gestureNames[type]))].join(' or ')
    checks.push({ reason: 'uncertain', code: 'unsupported-event', ...(element && { selector: selectorFor(element) }),
      description: (element ? '"' + describe(element).slice(0, 80) + '"' : 'The page') + ' reacts to ' + gesture + '. Check that a key does the same.' })
  }
  for (const element of [...document.querySelectorAll('[draggable=true]')].filter(visible)) {
    const ordered = element.previousElementSibling?.matches('[draggable=true]') || element.nextElementSibling?.matches('[draggable=true]')
    if (ordered) continue
    checks.push({ reason: 'uncertain', code: 'unsupported-event', selector: selectorFor(element),
      description: '"' + describe(element).slice(0, 80) + '" can be dragged. Check that a key does the same.' })
  }
  return checks
}
