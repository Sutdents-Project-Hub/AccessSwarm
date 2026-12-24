import { tabbable } from 'tabbable'
import { caption, selectorFor, target } from '../../engine/page/dom'
import { isTextEntry } from '../../engine/page/evidence'
import { keyEvent, positionFor } from '../../engine/page/walk'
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
  /** The file to hand over when a key opens the file window. */
  let offering: string | undefined
  let offered = false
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

  /**
   * What the page itself still does with Escape: a field that needs it before Tab, or an open window.
   * The engine reads the same visible hint when it walks the page.
   */
  function escapeUse(): 'field' | 'window' | undefined {
    if ([...document.querySelectorAll('dialog[open],[role=dialog]')].some((element) => element.getClientRects().length)) return 'window'
    const active = document.activeElement
    return active && isTextEntry(active) && positionFor().escapeFirst ? 'field' : undefined
  }

  function reportFocus(element: EventTarget | null) {
    if (element instanceof Element && element !== document.body) {
      const escape = escapeUse()
      send({ type: 'focus', selector: selectorFor(element), rect: box(element), ...(escape && { escape }) })
    } else send({ type: 'focus', selector: null, rect: null })
  }

  function giveFile(input: HTMLInputElement, name: string) {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['AccessSwarm demonstration'], name, { type: 'application/pdf' }))
    input.files = transfer.files
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  const native = (element: HTMLElement, key: ViewKey) => element.matches(key === 'Enter'
    ? 'button,summary,a[href],input:is([type=button],[type=submit],[type=reset],[type=file])'
    : 'button,summary,input:is([type=button],[type=submit],[type=reset],[type=file],[type=checkbox],[type=radio])')

  /** Goes through a key press as the browser does: down, the character, up. Enter operates a control on the way down, Space on the way up. */
  function strike(element: HTMLElement, key: ViewKey) {
    const from = document.activeElement
    // The page may move focus while the key is down. The rest of the press lands there.
    const focused = () => document.activeElement !== from && document.activeElement instanceof HTMLElement ? document.activeElement : element
    const proceed = keyEvent(element, 'keydown', key)
    const typed = focused()
    if (proceed && (key === 'Enter' || key === ' ') && keyEvent(typed, 'keypress', key) && key === 'Enter') {
      if (native(typed, key)) typed.click()
      else if (typed instanceof HTMLInputElement && typed.form) {
        const submit = typed.form.querySelector<HTMLElement>('button:not([type=button],[type=reset]),input[type=submit]')
        if (submit) submit.click()
        else typed.form.requestSubmit()
      }
    }
    if (proceed && key === 'Escape') {
      const dialog = element.closest('dialog:modal')
      if (dialog instanceof HTMLDialogElement && dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
    }
    const holder = focused()
    if (keyEvent(holder, 'keyup', key) && proceed && key === ' ' && holder === element && native(element, key)) element.click()
  }

  /** Strikes a key. When that opens a file window, the page gets a sample file instead. */
  function strikeWithFile(element: HTMLElement, key: ViewKey, name: string): boolean {
    offering = name
    offered = false
    try { strike(element, key) } finally { offering = undefined }
    return offered
  }

  /** A recorded step names what a mouse would press. Its key belongs to the field behind a label or the button inside. */
  function keyHolder(element: HTMLElement): HTMLElement {
    if (element instanceof HTMLLabelElement && element.control) return element.control
    const inner = element.tabIndex < 0 ? element.querySelector<HTMLElement>('button,a[href],[role=button],[role=link]') : null
    return inner && inner.textContent?.trim() === element.textContent?.trim() ? inner : element
  }

  const replayKeys: Partial<Record<ReplayStep['action'], ViewKey>> = { enter: 'Enter', space: ' ', escape: 'Escape', 'arrow-up': 'ArrowUp' }

  async function until(ready: () => boolean, limit: number) {
    for (let waited = 0; !ready() && waited < limit; waited += 50) await new Promise((resolve) => setTimeout(resolve, 50))
  }

  async function replay(step: ReplayStep) {
    // The step before may still be drawing this control. The engine waits as long.
    await until(() => !!target(step.selector), 1800)
    const element = target(step.selector)
    if (!element) return
    const holder = keyHolder(element)
    const key = replayKeys[step.action]
    if (step.action === 'type' || step.action === 'select') {
      if (holder instanceof HTMLInputElement || holder instanceof HTMLTextAreaElement || holder instanceof HTMLSelectElement) {
        holder.value = step.value ?? ''
        holder.dispatchEvent(new Event('input', { bubbles: true }))
        holder.dispatchEvent(new Event('change', { bubbles: true }))
      }
    } else if (step.action === 'upload') {
      const name = step.value ?? 'project.pdf'
      const input = step.fileInput ? target(step.fileInput) : element
      const files = input instanceof HTMLInputElement && input.type === 'file' ? input
        : document.querySelector<HTMLInputElement>('input[type=file]')
      // Some pages ask for the file a moment later. Only a real key may open the window by then.
      if (!strikeWithFile(holder, 'Enter', name) && files) giveFile(files, name)
    } else if (key === 'Enter' && step.opens && isTextEntry(holder)) {
      // Enter may already have a meaning in a text field, so the check tries the down arrow first.
      let changed = false
      const changes = new MutationObserver(() => { changed = true })
      changes.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
      strike(holder, 'ArrowDown')
      await until(() => changed, 400)
      changes.disconnect()
      if (!changed) strike(holder, 'Enter')
    } else if (key) strike(holder, key)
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
      if (active !== document.body) strikeWithFile(active, 'Enter', 'project.pdf')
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

  let escaped = false
  function leave() {
    escaped = false
    send({ type: 'leave' })
  }
  window.addEventListener('keydown', (event) => {
    if (!event.isTrusted) return
    if (keys.includes(event.key)) send({ type: 'key', key: event.key, shift: event.shiftKey, down: true })
    if (event.key !== 'Escape') { escaped = false; return }
    if (event.repeat) return
    // A page that swallows Escape cannot keep the visitor: the second press in a row always leaves, however slow it is.
    const again = escaped
    escaped = true
    const used = escapeUse()
    setTimeout(() => { if (again || (!event.defaultPrevented && !used)) leave() })
  }, true)
  window.addEventListener('keyup', (event) => {
    if (!event.isTrusted) return
    // A repaired field handles Tab before this script sees it go down.
    if (event.key !== 'Escape') escaped = false
    if (keys.includes(event.key)) send({ type: 'key', key: event.key, shift: event.shiftKey, down: false })
  }, true)
  window.addEventListener('pointerdown', (event) => { if (event.isTrusted) escaped = false }, true)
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
    if (offering !== undefined && event.target instanceof HTMLInputElement && event.target.type === 'file') {
      event.preventDefault()
      offered = true
      giveFile(event.target, offering)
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
    } else if (command.type === 'replay') {
      const { step } = command
      replays = replays.then(() => replay(step)).catch(() => {})
    } else press(command.key)
  })
  let replays = Promise.resolve()
  function begin() {
    new MutationObserver(schedule).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
    new ResizeObserver(schedule).observe(document.body)
    window.addEventListener('resize', schedule)
    report()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin, { once: true })
  else begin()
}
