import { tabbable } from 'tabbable'
import { caption, selectorFor, target } from '../../engine/page/dom'
import type { ReplayStep, ViewCommand, ViewKey } from './protocol'

/*
 * Runs inside a displayed page, never inside the engine's own check frames.
 * It reports where Tab stops are, which key was pressed and what holds focus, so the
 * interface can draw on top of an opaque-origin frame. Typed text is never reported.
 */
const channel = 'accessswarm-view-v1'
const keys: readonly string[] = ['Tab', 'Enter', 'Shift', 'Escape', ' ', 'ArrowUp', 'ArrowDown']
const script = document.currentScript
if (script instanceof HTMLScriptElement) start(script)

function start(config: HTMLScriptElement) {
  const token = config.dataset.viewToken
  const parentOrigin = config.dataset.viewParent ?? '*'
  const guarded = config.dataset.viewGuard === 'yes'
  // A picture of a page must not take focus from the person who is looking at it.
  if (config.dataset.viewStill === 'yes') {
    HTMLElement.prototype.focus = () => {}
    // A form sent with an empty field would focus that field. The page still hears about the problem.
    addEventListener('invalid', (event) => event.preventDefault(), true)
    const showModal = HTMLDialogElement.prototype.showModal
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      // A window that is inert while it opens looks the same and focuses nothing.
      this.inert = true
      try { showModal.call(this) } finally { this.inert = false }
    }
  }
  config.remove()
  const post = window.parent.postMessage.bind(window.parent)
  const send = (message: object) => post({ channel, token, message }, parentOrigin)
  let watched: string[] = []
  let last = ''
  let queued = false
  let pressing = false
  /** Phones drop the focused element when a key outside this frame is tapped. */
  let held: HTMLElement | undefined

  const box = (element: Element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return { x: left + scrollX, y: top + scrollY, width, height }
  }

  function stops(): HTMLElement[] {
    const modal = document.querySelector('dialog:modal')
    const root = modal instanceof HTMLElement ? modal : document.body
    if (!root) return []
    return tabbable(root, { includeContainer: root !== document.body })
      .filter((element): element is HTMLElement => element instanceof HTMLElement)
  }

  function report() {
    queued = false
    if (!document.body) return
    const bottoms = [document.body, ...document.querySelectorAll('dialog[open]')]
      .map((element) => element.getBoundingClientRect().bottom + scrollY)
    const message = {
      type: 'layout', height: Math.ceil(Math.max(...bottoms)),
      order: stops().slice(0, 200).map((element) => ({ selector: selectorFor(element), label: caption(element), rect: box(element) })),
      watched: Object.fromEntries(watched.map((selector) => {
        const element = target(selector)
        const shown = element && element.getClientRects().length
        return [selector, shown ? { rect: box(element), text: (element.textContent ?? '').trim().slice(0, 200) } : null]
      })),
    }
    const next = JSON.stringify(message)
    if (next === last) return
    last = next
    send(message)
  }
  function schedule() {
    if (queued) return
    queued = true
    // Animation frames stop in hidden frames, so a timer keeps the first report reliable.
    setTimeout(report, 16)
  }

  function reportFocus(element: EventTarget | null) {
    if (element instanceof Element && element !== document.body) {
      send({ type: 'focus', selector: selectorFor(element), rect: box(element) })
    } else send({ type: 'focus', selector: null, rect: null })
  }

  function giveFile(input: HTMLInputElement, name: string) {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['AccessSwarm demonstration'], name, { type: 'application/pdf' }))
    input.files = transfer.files
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  function strike(element: HTMLElement, key: ViewKey, name: ViewKey = key) {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, composed: true })
    const proceed = element.dispatchEvent(event)
    if (proceed && (key === 'Enter' || key === ' ')) {
      const native = element.matches('button,summary,a[href],input:is([type=button],[type=submit],[type=reset],[type=file])')
        || (key === ' ' && element.matches('input:is([type=checkbox],[type=radio])'))
      if (native) element.click()
      else if (key === 'Enter' && element instanceof HTMLInputElement && element.form) {
        const submit = element.form.querySelector<HTMLElement>('button:not([type=button],[type=reset]),input[type=submit]')
        if (submit) submit.click()
        else element.form.requestSubmit()
      }
    }
    element.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true, cancelable: true, composed: true }))
  }

  function replay(step: ReplayStep) {
    const element = target(step.selector)
    if (!element) return
    if (step.action === 'type' || step.action === 'select') {
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
        element.value = step.value ?? ''
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new Event('change', { bubbles: true }))
      }
    } else if (step.action === 'upload') {
      const input = step.fileInput ? target(step.fileInput) : element
      const files = input instanceof HTMLInputElement && input.type === 'file' ? input
        : document.querySelector<HTMLInputElement>('input[type=file]')
      if (files) giveFile(files, step.value ?? 'project.pdf')
    } else if (step.action === 'escape' || step.action === 'arrow-up') {
      strike(element, step.action === 'escape' ? 'Escape' : 'ArrowUp')
    } else if (step.action !== 'focus') element.click()
    schedule()
  }

  function press(key: 'Tab' | 'ShiftTab' | 'Enter') {
    let active = document.activeElement instanceof HTMLElement ? document.activeElement : document.body
    if (active === document.body && held?.isConnected) {
      active = held
      active.focus()
    }
    if (key === 'Enter') {
      send({ type: 'key', key: 'Enter', shift: false, down: true })
      pressing = true
      try {
        if (active !== document.body) strike(active, 'Enter')
      } finally {
        pressing = false
      }
      setTimeout(() => send({ type: 'key', key: 'Enter', shift: false, down: false }), 180)
      schedule()
      return
    }
    const back = key === 'ShiftTab'
    const order = stops()
    const index = order.indexOf(active)
    const next = back ? order[(index < 0 ? order.length : index) - 1] : order[index + 1]
    send({ type: 'key', key: 'Tab', shift: back, down: true })
    setTimeout(() => send({ type: 'key', key: 'Tab', shift: back, down: false }), 180)
    if (next) next.focus()
    else {
      active.blur()
      held = undefined
      send({ type: 'leave' })
    }
  }

  let escaped = 0
  window.addEventListener('keydown', (event) => {
    if (!event.isTrusted || !keys.includes(event.key)) return
    send({ type: 'key', key: event.key, shift: event.shiftKey, down: true })
    if (event.key !== 'Escape') return
    // A page that swallows Escape cannot keep the visitor: a second press within a second always leaves.
    const again = event.timeStamp - escaped < 1000
    escaped = event.timeStamp
    const open = !!document.querySelector('dialog[open],[role=dialog]:not([hidden])')
    setTimeout(() => { if (again || (!event.defaultPrevented && !open)) send({ type: 'leave' }) })
  }, true)
  window.addEventListener('keyup', (event) => {
    if (event.isTrusted && keys.includes(event.key)) send({ type: 'key', key: event.key, shift: event.shiftKey, down: false })
  }, true)
  document.addEventListener('focusin', (event) => {
    held = event.target instanceof HTMLElement ? event.target : undefined
    reportFocus(event.target)
  })
  window.addEventListener('blur', () => reportFocus(null))
  window.addEventListener('focus', () => reportFocus(document.activeElement))
  document.addEventListener('change', (event) => {
    schedule()
    if (event.target instanceof HTMLInputElement && event.target.type === 'file') {
      const name = event.target.files?.[0]?.name
      if (name) send({ type: 'file', name })
    }
  })
  document.addEventListener('click', (event) => {
    if (pressing && event.target instanceof HTMLInputElement && event.target.type === 'file') {
      event.preventDefault()
      giveFile(event.target, 'project.pdf')
    }
  }, true)
  if (guarded) {
    // Links and forms on a displayed page keep their own handlers and never navigate or send anything.
    window.addEventListener('click', (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href],area[href]') : null
      if (!link) return
      event.preventDefault()
      const place = target(link.getAttribute('href') ?? '')
      if (place) send({ type: 'focus', selector: selectorFor(place), rect: box(place) })
    })
    window.addEventListener('submit', (event) => event.preventDefault())
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || (event.data as { channel?: string })?.channel !== channel) return
    const data = event.data as { token?: string; command: ViewCommand }
    if (data.token !== token) return
    const { command } = data
    if (command.type === 'watch') {
      watched = command.selectors
      schedule()
    } else if (command.type === 'replay') replay(command.step)
    else press(command.key)
  })
  function begin() {
    new MutationObserver(schedule).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
    new ResizeObserver(schedule).observe(document.body)
    window.addEventListener('resize', schedule)
    report()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin, { once: true })
  else begin()
}
