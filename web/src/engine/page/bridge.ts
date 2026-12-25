import axeSource from 'axe-core/axe.min.js?raw'
import agent from 'virtual:page-agent'
import type { NavigationNotice, PagePort, Source, TaskResult } from '../contracts'
import { preparePage } from './html'
import { channel, requestSchema, responseSchema } from './protocol'
import type { RequestBody, Response } from './protocol'

type Result<C extends RequestBody['command']> = Extract<Response, { command: C }>['result']
type Pending = {
  command: RequestBody['command']
  resolve: (response: Response) => void
  reject: (error: Error) => void
  timeout: ReturnType<typeof setTimeout>
}
const timeoutMs = 8_000
/** Each step may wait up to 1.8 seconds for its result, once per walker action. */
const perStepMs = 2_500
function timeoutFor(body: RequestBody): number {
  if (body.command === 'inspect') return timeoutMs * 4
  if (body.command === 'task') return timeoutMs + body.task.steps.length * perStepMs
  if (body.command === 'press') return timeoutMs + body.steps.length * 2 * perStepMs
  if (body.command === 'observe') return timeoutMs + ((body.setup?.length ?? 0) * 2 + 1) * perStepMs
  return timeoutMs
}

export class PreviewNavigation extends Error {
  constructor(readonly notice: NavigationNotice) {
    super('The preview was restored after ' + notice.description + ' attempted to navigate.')
  }
}


export interface Sandbox {
  frame: HTMLIFrameElement
  exclusions: readonly string[]
  ready: Promise<void>
  request<const B extends RequestBody>(body: B): Promise<Result<B['command']>>
  navigation(): NavigationNotice | undefined
  close(): void
}

const companions = new WeakMap<HTMLElement, string>()
/** Adds markup of the host to every page that a page port checks in this container. See `PreviewOptions.companion`. */
export function accompany(container: HTMLElement, markup: string): void { companions.set(container, markup) }

export function mountSandbox(container: HTMLElement, source: Source, options?: {
  title?: string; onEscape?: () => void; onError?: (error: Error) => void; automatedFocus?: boolean; playbackOnly?: boolean; companion?: string
}): Sandbox {
  let nonce = crypto.randomUUID()
  // Keep each script realm fresh, but load the scanner only in frames that can inspect.
  const setup = options?.playbackOnly ? agent : axeSource + '\n;' + agent
  const prepare = () => preparePage(source, { nonce, agent: setup, parentOrigin: location.origin, companion: options?.companion })
  const page = prepare()
  const frame = document.createElement('iframe')
  frame.title = options?.title ?? 'Page under test'
  frame.setAttribute('sandbox', source.mode === 'user' ? 'allow-scripts' : 'allow-scripts allow-forms')
  if (options?.automatedFocus) {
    frame.tabIndex = -1
    frame.allow = 'focus-without-user-activation *'
  }
  frame.referrerPolicy = 'no-referrer'
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0'
  let closed = false
  let initialLoad = false
  let nextId = 1
  let resolveReady: () => void = () => {}
  let rejectReady: (error: Error) => void = () => {}
  const pending = new Map<number, Pending>()
  let startup: ReturnType<typeof setTimeout>
  let interaction: NavigationNotice | undefined
  let interruption: NavigationNotice | undefined
  let recoveries = 0
  function waitForAgent() {
    const next = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject })
    startup = setTimeout(() => {
      rejectReady(new Error('The imported page stopped responding before it loaded. The preview was closed.'))
      close()
    }, timeoutMs)
    void next.catch(() => {})
    return next
  }
  let ready = waitForAgent()

  function close(): void {
    if (closed) return
    closed = true
    clearTimeout(startup)
    window.removeEventListener('message', receive)
    frame.removeEventListener('load', loaded)
    frame.remove()
    const reason = new Error('Page sandbox closed.')
    rejectReady(reason)
    for (const operation of pending.values()) {
      clearTimeout(operation.timeout)
      operation.reject(reason)
    }
    pending.clear()
  }

  function loaded(): void {
    if (!initialLoad) {
      initialLoad = true
      return
    }
    const notice = interaction ?? { description: 'the page' }
    const reason = new PreviewNavigation(notice)
    interruption = notice
    options?.onError?.(reason)
    clearTimeout(startup)
    rejectReady(reason)
    for (const operation of pending.values()) {
      clearTimeout(operation.timeout)
      operation.reject(reason)
    }
    pending.clear()
    if (++recoveries > 1) {
      close()
      return
    }
    initialLoad = false
    ready = waitForAgent()
    nonce = crypto.randomUUID()
    frame.srcdoc = prepare().html
  }

  function receive(event: MessageEvent): void {
    if (event.origin !== 'null' || event.source !== frame.contentWindow) return
    const parsed = responseSchema.safeParse(event.data)
    if (!parsed.success || parsed.data.nonce !== nonce) return
    const response = parsed.data
    if (response.id === 0) {
      if (response.command === 'ready') {
        clearTimeout(startup)
        resolveReady()
      } else if (response.command === 'escape') options?.onEscape?.()
      else if (response.command === 'interaction') interaction = response.notice
      else if (response.command === 'stalled') {
        const reason = new Error(response.message)
        options?.onError?.(reason)
        rejectReady(reason)
        for (const operation of pending.values()) operation.reject(reason)
        close()
      }
      return
    }
    const operation = pending.get(response.id)
    if (!operation || (response.command !== operation.command && response.command !== 'error')) return
    clearTimeout(operation.timeout)
    pending.delete(response.id)
    if (response.command === 'error') operation.reject(new Error(response.message))
    else operation.resolve(response)
  }

  async function request<const B extends RequestBody>(body: B): Promise<Result<B['command']>> {
    await ready
    if (closed) throw interruption ? new PreviewNavigation(interruption) : new Error('Page sandbox closed.')
    if (body.command === 'focus') frame.focus({ preventScroll: true })
    const id = nextId++
    const message = requestSchema.parse({ channel, nonce, id, ...body })
    const result = await new Promise<Response>((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id)
        reject(new Error('The page stopped responding during ' + body.command + '. The preview was closed.'))
        close()
      }, timeoutFor(body))
      pending.set(id, { command: body.command, timeout, resolve, reject })
      frame.contentWindow?.postMessage(message, '*')
    })
    if (!('result' in result)) throw new Error('Page agent returned no result.')
    return result.result as Result<B['command']>
  }

  window.addEventListener('message', receive)
  frame.addEventListener('load', loaded)
  frame.srcdoc = page.html
  container.append(frame)
  return { frame, exclusions: Object.freeze(page.exclusions), get ready() { return ready }, request, navigation: () => interruption, close }
}

export function createBrowserPagePort(container: HTMLElement): PagePort {
  const notices = new Map<string, NavigationNotice>()
  const viewportStyle = 'position:fixed;left:0;top:0;opacity:0;width:880px;height:720px;pointer-events:none'
  async function probe<T>(source: Source, check: (sandbox: Sandbox) => Promise<T>, scan = false): Promise<T> {
    const viewport = document.createElement('div')
    viewport.style.cssText = viewportStyle
    const previousFocus = document.activeElement
    container.append(viewport)
    try {
      const sandbox = mountSandbox(viewport, source, { title: 'Temporary accessibility check', automatedFocus: true, playbackOnly: !scan, companion: companions.get(container) })
      try {
        await sandbox.ready
        sandbox.frame.focus({ preventScroll: true })
        return await check(sandbox)
      } finally {
        const notice = sandbox.navigation()
        if (notice) notices.set(notice.selector ?? '', notice)
        sandbox.close()
      }
    } finally {
      viewport.remove()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected && document.activeElement === document.body) {
        previousFocus.focus({ preventScroll: true })
      }
    }
  }

  return {
    inspect: (source, extras) => probe(source, (sandbox) => sandbox.request({ command: 'inspect', extras }), true),
    navigationNotices: () => {
      const result = [...notices.values()]
      notices.clear()
      return result
    },
    async observeClick(source, selector, setup) {
      try {
        return await probe(source, (sandbox) => sandbox.request({ command: 'observe', selector, setup }))
      } catch (error) {
        if (!(error instanceof PreviewNavigation)) throw error
        return { effects: [], controls: [], interrupted: true }
      }
    },
    async pressOnce(source, steps, by) {
      try {
        return await probe(source, (sandbox) => sandbox.request({ command: 'press', steps, by }))
      } catch (error) {
        if (!(error instanceof PreviewNavigation)) throw error
        return []
      }
    },
    async runTask(source, task) {
      try {
        const keys = await probe(source, (sandbox) => sandbox.request({ command: 'task', task }))
        if (keys.pass || task.steps.some((step) => step.success.kind === 'effect')) return keys
        const mouse = await probe(source, (sandbox) => sandbox.request({ command: 'task', task, mouse: true }))
        return { ...keys, steps: keys.steps.map((step, index) => ({
          // No mouse action stands for Escape, so a mouse cannot show whether the page is to blame.
          ...step, ...(step.action !== 'escape' && { mousePass: mouse.steps[index]?.pass === true }),
          ...(mouse.steps[index]?.interaction && { interaction: mouse.steps[index].interaction }),
          ...(mouse.steps[index]?.dynamic && { dynamic: true }),
          ...(mouse.steps[index]?.trigger && { trigger: mouse.steps[index].trigger }),
          ...(mouse.steps[index]?.pattern && { pattern: mouse.steps[index].pattern }),
          ...(mouse.steps[index]?.textEntry && { textEntry: true }),
        })) }
      } catch (error) {
        if (!(error instanceof PreviewNavigation)) throw error
        const result: TaskResult = {
          taskId: task.id, pass: false, focusPath: [], hiddenFocus: [],
          steps: task.steps.map(({ selector, action }) => ({
            selector, action, reached: false, pass: false, detail: error.message, interrupted: error.notice,
          })),
        }
        return result
      }
    },
  }
}
