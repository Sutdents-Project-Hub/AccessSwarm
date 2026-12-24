import type { PagePort, Stopped } from './contracts'

export const defaultTimeBudgetMs = 300_000

/** Thrown instead of starting or finishing page work once a run has to end. */
export class RunStopped extends Error {
  constructor(readonly reason: Stopped['reason']) {
    super(reason === 'aborted' ? 'The run was cancelled.' : 'The run used up its time budget.')
    this.name = 'RunStopped'
  }
}

export interface Budget {
  port: PagePort
  /** Runs other slow work, such as a model request, under the same limits. */
  limited<T>(operation: () => Promise<T>): Promise<T>
  /** Share of the total time already used, from 0 to 1. A cancelled run counts as used up. */
  used(): number
  reason(): Stopped['reason'] | undefined
}

/** Wraps a page port so that every call ends early when the caller cancels or the time is up. */
export function withBudget(port: PagePort, totalMs: number, signal?: AbortSignal): Budget {
  const started = performance.now()
  const elapsed = () => performance.now() - started
  // A timer can fire a moment before the clock agrees, so remember that it did.
  let expired = false
  const reason = () => signal?.aborted ? 'aborted' as const : expired || elapsed() >= totalMs ? 'time-budget' as const : undefined
  async function limited<T>(operation: () => Promise<T>): Promise<T> {
    const ended = reason()
    if (ended) throw new RunStopped(ended)
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancel: () => void = () => {}
    const stopped = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { expired = true; reject(new RunStopped('time-budget')) }, Math.max(0, totalMs - elapsed()))
      cancel = () => reject(new RunStopped('aborted'))
      signal?.addEventListener('abort', cancel, { once: true })
    })
    try {
      // The frame behind an abandoned operation closes itself when its own request ends.
      return await Promise.race([operation(), stopped])
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
  }
  return {
    limited,
    port: {
      inspect: (source, extras) => limited(() => port.inspect(source, extras)),
      runTask: (source, task) => limited(() => port.runTask(source, task)),
      ...(port.observeClick && { observeClick: (source, selector, setup) => limited(() => port.observeClick!(source, selector, setup)) }),
      ...(port.pressOnce && { pressOnce: (source, steps, by) => limited(() => port.pressOnce!(source, steps, by)) }),
      ...(port.navigationNotices && { navigationNotices: () => port.navigationNotices!() }),
    },
    used: () => reason() ? 1 : elapsed() / totalMs,
    reason,
  }
}
