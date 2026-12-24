import { tabbable } from 'tabbable'
import { accompany } from '../../engine/page/bridge'

/*
 * The engine moves real browser focus into its hidden check frames. On a long run that would
 * swallow the visitor's own key presses, so the frames hand them back and this module applies
 * them to the control the visitor was on. Scripted key events from the engine are untouched.
 */
const channel = 'accessswarm-keys-v1'
const forwarder = `<script>(()=>{document.currentScript.remove();addEventListener('keydown',(e)=>{
if(!e.isTrusted||!['Tab','Enter',' ','Escape'].includes(e.key))return;e.preventDefault();e.stopImmediatePropagation();
if(!e.repeat)parent.postMessage({channel:'${channel}',key:e.key,shift:e.shiftKey},'*')},true)})()</script>`

/** The frames get the forwarder from `keepKeyboard`, so the page itself stays as it was. */
export const withKeyReturn = (html: string) => html

export function keepKeyboard(container: HTMLElement, onEscape: () => void) {
  accompany(container, forwarder)
  let held = document.activeElement instanceof HTMLElement ? document.activeElement : document.body
  const mark = (element: HTMLElement, visible: boolean) => {
    delete held.dataset.held
    held = element
    if (visible) held.dataset.held = ''
  }
  mark(held, held.matches(':focus-visible'))
  function focused(event: FocusEvent) {
    if (event.target instanceof HTMLElement && !container.contains(event.target)) mark(event.target, event.target.matches(':focus-visible'))
  }
  function receive(event: MessageEvent) {
    const data = event.data as { channel?: unknown; key?: unknown; shift?: unknown } | null
    if (data?.channel !== channel) return
    if (![...container.querySelectorAll('iframe')].some((frame) => frame.contentWindow === event.source)) return
    if (data.key === 'Escape') onEscape()
    else if (data.key === 'Tab') {
      const stops = tabbable(document.body).filter((element) => !container.contains(element))
      const index = stops.indexOf(held)
      const next = stops[(index + (data.shift ? -1 : 1) + stops.length) % stops.length]
      if (!(next instanceof HTMLElement)) return
      next.scrollIntoView({ block: 'nearest' })
      mark(next, true)
    } else if (held.matches('button,a[href],summary,input[type=checkbox]') || (data.key === 'Enter' && held.matches('[role=button]'))) held.click()
  }
  document.addEventListener('focusin', focused)
  window.addEventListener('message', receive)
  return {
    /** Puts focus back between checks, after the engine has removed a frame. */
    restore() {
      if (held.isConnected && document.activeElement !== held
        && (document.activeElement === document.body || !document.activeElement)) held.focus({ preventScroll: true })
    },
    release() {
      document.removeEventListener('focusin', focused)
      window.removeEventListener('message', receive)
      delete held.dataset.held
      this.restore()
    },
  }
}
