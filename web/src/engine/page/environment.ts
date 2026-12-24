import type { ManualCheck } from '../contracts'

/*
 * Stand-ins for browser features that an opaque sandbox refuses. Every frame starts empty,
 * so nothing is shared between checks or with the visitor's own storage.
 */
function memoryStorage(): Storage {
  const data = new Map<string, string>()
  const methods = {
    getItem: (key: string) => data.get(String(key)) ?? null,
    setItem: (key: string, value: string) => { data.set(String(key), String(value)) },
    removeItem: (key: string) => { data.delete(String(key)) },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
  }
  return new Proxy(methods as unknown as Storage, {
    get: (target, key) => key === 'length' ? data.size
      : Reflect.has(target, key) ? Reflect.get(target, key) : typeof key === 'string' ? data.get(key) : undefined,
    set: (_, key, value) => { data.set(String(key), String(value)); return true },
    deleteProperty: (_, key) => { data.delete(String(key)); return true },
    has: (target, key) => Reflect.has(target, key) || data.has(String(key)),
    ownKeys: () => [...data.keys()],
    getOwnPropertyDescriptor: (_, key) => data.has(String(key))
      ? { value: data.get(String(key)), configurable: true, enumerable: true, writable: true } : undefined,
  })
}

function installCookies() {
  const jar = new Map<string, string>()
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => [...jar].map(([name, value]) => name + '=' + value).join('; '),
    set(entry: unknown) {
      const [pair, ...attributes] = String(entry).split(';')
      const split = pair.indexOf('=')
      const name = pair.slice(0, Math.max(split, 0)).trim()
      const expired = attributes.some((attribute) => {
        const [key, value = ''] = attribute.split('=')
        return key.trim().toLowerCase() === 'max-age' ? Number(value) <= 0
          : key.trim().toLowerCase() === 'expires' && Date.parse(value) <= Date.now()
      })
      if (expired) jar.delete(name)
      else jar.set(name, pair.slice(split + 1).trim())
    },
  })
}

export type Problem = ManualCheck & { code: NonNullable<ManualCheck['code']> }
const problems = new Map<string, Problem>()

export function noteProblem(problem: Omit<Problem, 'reason'>) {
  const key = problem.code + (problem.selector ?? '') + problem.description
  if (problems.size < 24 && !problems.has(key)) problems.set(key, { ...problem, reason: 'uncertain' })
}
export const pageProblems = (): Problem[] => [...problems.values()]

const words = (value: unknown) => String(value instanceof Error ? value.message : value ?? 'Unknown error').replace(/\s+/g, ' ').slice(0, 200)

function watchFailures(listen: typeof EventTarget.prototype.addEventListener) {
  const failed = (message: string) => {
    if (/^ResizeObserver loop/.test(message) || /did not yield|synchronous loop budget/.test(message)) return
    if (/Failed to fetch|NetworkError|Load failed/.test(message)) network()
    else noteProblem({ code: 'script-error', description: 'A page script failed in the preview: ' + message })
  }
  const network = () => noteProblem({ code: 'blocked-request',
    description: 'The page asked the network for data or code. The preview blocks that, so parts of the page were not tested.' })
  listen.call(window, 'error', (event: Event) => {
    if (event instanceof ErrorEvent) failed(words(event.message))
    else if (event.target instanceof HTMLScriptElement) failed('A module could not be loaded.')
  }, true)
  listen.call(window, 'unhandledrejection', (event: Event) => {
    if (event instanceof PromiseRejectionEvent) failed(words(event.reason))
  })
  listen.call(document, 'securitypolicyviolation', (event: Event) => {
    const { effectiveDirective: directive, blockedURI } = event as SecurityPolicyViolationEvent
    // Refused code from a string raises an error of its own when a page depends on it.
    if (!/eval$/.test(blockedURI) && /^(?:connect|script|worker|frame|child)-src/.test(directive)) network()
  })
}

export function installEnvironment(options: {
  listen: typeof EventTarget.prototype.addEventListener
  intent: (type: string, value: string) => void
  navigate: (destination: string) => void
}) {
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(window, name, { value: memoryStorage(), configurable: true })
  }
  installCookies()
  // The sandbox answers every confirm with "no", which hides the rest of a workflow. Answer yes and record it.
  window.alert = (message?: unknown) => options.intent('dialog', 'alert ' + words(message))
  window.confirm = (message?: string) => { options.intent('dialog', 'confirm ' + words(message)); return true }
  window.prompt = (message?: string, preset?: string) => { options.intent('dialog', 'prompt ' + words(message)); return preset || 'Sample answer' }
  for (const method of ['pushState', 'replaceState'] as const) {
    const change = history[method].bind(history)
    history[method] = (state: unknown, title: string, url?: string | URL | null) => {
      if (url != null && !String(url).startsWith('#')) options.navigate(String(url))
      change(state, title, url != null && String(url).startsWith('#') ? url : undefined)
    }
  }
  watchFailures(options.listen)
}
