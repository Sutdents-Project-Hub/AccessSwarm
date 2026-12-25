/*
 * One waiting rule for mouse, simulated and real keys: poll until the expected result appears, up to 1.8 seconds.
 * The page's own timers are followed, so a check may stop early only when nothing the action started is still pending.
 */
const native = {
  timeout: setTimeout.bind(window), clear: clearTimeout.bind(window),
  interval: setInterval.bind(window), clearInterval: clearInterval.bind(window),
  frame: requestAnimationFrame.bind(window), cancelFrame: cancelAnimationFrame.bind(window),
}
const now = performance.now.bind(performance)
const animations = document.getAnimations?.bind(document)

export const clock = now
export const settle = (delay = 0) => new Promise<void>((resolve) => native.timeout(resolve, delay))
export const waitLimitMs = 1800
/** Browser navigation policy and the frame's load event need a moment, even when no timer is pending. */
const minimumWaitMs = 65
const longestTimerMs = 5000

let action = 0
let running: number | undefined
let backgroundPeriod = 0
const pending = new Set<string>()
/** What the action before this one had not finished yet. */
let earlier = new Set<string>()
const done = (key: string) => { pending.delete(key); earlier.delete(key) }

/** Marks the start of something the user does. Work started by older timers no longer counts as its result. */
export function beginAction() {
  action++
  earlier = new Set([...pending].filter((key) => !key.startsWith('i')))
  pending.clear()
}

function lineage() { return running ?? action }

function follow(callback: (...values: unknown[]) => void, origin: number) {
  return function (this: unknown, ...values: unknown[]) {
    const previous = running
    running = origin
    try { return callback.apply(this, values) } finally { running = previous }
  }
}

export function installTimerTracking() {
  const track = (key: string, origin: number, delay: number) => {
    if (origin === action && delay <= longestTimerMs) pending.add(key)
  }
  window.setTimeout = ((handler: TimerHandler, delay = 0, ...values: unknown[]) => {
    if (typeof handler !== 'function') return native.timeout(handler, delay)
    const origin = lineage()
    let key = ''
    const run = follow(handler as (...values: unknown[]) => void, origin)
    const id = native.timeout((...args: unknown[]) => { done(key); run.apply(window, args) }, delay, ...values)
    key = 't' + id
    track(key, origin, Number(delay) || 0)
    return id
  }) as unknown as typeof window.setTimeout
  window.clearTimeout = (id) => { done('t' + id); native.clear(id) }
  window.setInterval = ((handler: TimerHandler, delay = 0, ...values: unknown[]) => {
    if (typeof handler !== 'function') return native.interval(handler, delay)
    const origin = lineage()
    const id = native.interval(follow(handler as (...values: unknown[]) => void, origin), delay, ...values)
    // A drawing loop from page load may show the result of an action on its next turn.
    if (origin === 0 && Number(delay) <= 1000) backgroundPeriod = Math.max(backgroundPeriod, Number(delay) || 0)
    track('i' + id, origin, Number(delay) || 0)
    return id
  }) as unknown as typeof window.setInterval
  window.clearInterval = (id) => { pending.delete('i' + id); native.clearInterval(id) }
  window.requestAnimationFrame = (callback) => {
    const origin = lineage()
    let key = ''
    const run = follow(callback as (...values: unknown[]) => void, origin)
    const id = native.frame((time) => { done(key); run.call(window, time) })
    key = 'f' + id
    track(key, origin, 16)
    return id
  }
  window.cancelAnimationFrame = (id) => { done('f' + id); native.cancelFrame(id) }
}

function moving(): boolean {
  try {
    return (animations?.() ?? []).some((animation) => animation.playState === 'running'
      && Number(animation.effect?.getComputedTiming().endTime ?? Infinity) <= waitLimitMs)
  } catch { return false }
}

const idle = () => !pending.size && !moving()

/** Returns as soon as the predicate holds. Gives up when the action has nothing left to finish, or at the limit. */
export async function waitFor(predicate: () => boolean, limit = waitLimitMs): Promise<boolean> {
  const start = now()
  const minimum = Math.max(minimumWaitMs, backgroundPeriod && backgroundPeriod + 30)
  if (predicate()) return true
  while (true) {
    await settle(15)
    if (predicate()) return true
    const elapsed = now() - start
    if (elapsed >= limit) return false
    if (elapsed < minimum || !idle()) continue
    // The last timer may have queued a microtask or an observer callback.
    await settle(0)
    if (idle()) return predicate()
  }
}

/** Waits for the results of an action whose outcome is not known in advance. */
export const waitUntilQuiet = (limit = waitLimitMs) => waitFor(() => false, limit)

/** Lets the timers of the action before this one run out, so that their results are not taken for this one's. */
export async function waitForEarlier(limit = waitLimitMs): Promise<void> {
  const start = now()
  while (earlier.size && now() - start < limit) await settle(15)
}

export function finishTransitions() {
  for (const animation of animations?.() ?? []) {
    if (animation instanceof CSSTransition) try { animation.finish() } catch { /* An infinite one never ends. */ }
  }
}

/** Gives content that fades in the time to become reachable, like the pause between two key presses. */
export const waitForTransitions = () => waitFor(() => !(animations?.() ?? []).some((animation) =>
  animation instanceof CSSTransition && animation.playState === 'running'), 600)
