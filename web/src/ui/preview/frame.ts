import observer from 'virtual:page-observer'
import { viewChannel, viewMessage } from './protocol'
import type { ViewCommand, ViewMessage } from './protocol'

export interface PageSource {
  html: string
  /** `fixture` pages belong to this repository. `user` pages always go through the engine's sandbox. */
  mode: 'fixture' | 'user'
}

export interface PageFrame {
  frame: HTMLIFrameElement
  send(command: ViewCommand): void
  close(): void
}

const policy = [
  "default-src 'none'", "base-uri 'none'", "form-action 'none'", "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'", 'img-src data: blob:', 'font-src data: blob:',
].join('; ')

const observerTag = (token: string, guard: boolean, still: boolean) => '<script data-view-token="' + token + '" data-view-parent="'
  + location.origin + '" data-view-guard="' + (guard ? 'yes' : 'no') + '" data-view-still="' + (still ? 'yes' : 'no') + '">' + observer.replace(/<\/script/gi, '<\\/script') + '</script>'

function connect(frame: HTMLIFrameElement, token: string, listener: (message: ViewMessage) => void, cleanup: () => void): PageFrame {
  function receive(event: MessageEvent) {
    if (event.source !== frame.contentWindow || event.origin !== 'null') return
    const data = event.data as { channel?: unknown; token?: unknown; message?: unknown } | null
    if (data?.channel !== viewChannel || data.token !== token) return
    const parsed = viewMessage.safeParse(data.message)
    if (parsed.success) listener(parsed.data)
  }
  window.addEventListener('message', receive)
  return {
    frame,
    send: (command) => frame.contentWindow?.postMessage({ channel: viewChannel, token, command }, '*'),
    close() {
      window.removeEventListener('message', receive)
      cleanup()
    },
  }
}

/** Shows a page. The caller owns the returned frame and closes it. */
export async function openPage(host: HTMLElement, source: PageSource, options: {
  title: string; still: boolean; onMessage: (message: ViewMessage) => void; onError?: () => void; signal?: AbortSignal
}): Promise<PageFrame | undefined> {
  const token = crypto.randomUUID()
  if (source.mode === 'user') {
    const { mountSandbox } = await import('../../engine/page/bridge')
    if (options.signal?.aborted) return
    const sandbox = mountSandbox(host, { mode: 'user', html: source.html }, {
      title: options.title, onError: options.onError, playbackOnly: true, companion: observerTag(token, false, options.still),
    })
    void sandbox.ready.catch(() => { if (!options.signal?.aborted) options.onError?.() })
    return connect(sandbox.frame, token, options.onMessage, () => sandbox.close())
  }
  const frame = document.createElement('iframe')
  frame.title = options.title
  frame.setAttribute('sandbox', 'allow-scripts allow-forms')
  frame.referrerPolicy = 'no-referrer'
  // Only a page the visitor uses may move focus. A picture of a page would take it from them, or from a running check.
  if (!options.still) frame.allow = 'focus-without-user-activation *'
  const opening = /<head[^>]*>/i
  const head = '<meta http-equiv="Content-Security-Policy" content="' + policy + '">' + observerTag(token, true, options.still)
  frame.srcdoc = opening.test(source.html) ? source.html.replace(opening, (tag) => tag + head) : head + source.html
  const connection = connect(frame, token, options.onMessage, () => frame.remove())
  host.append(frame)
  return connection
}
