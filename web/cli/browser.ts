import type { ModelClient } from './model'
import { createServer } from 'vite'
import { chromium } from '@playwright/test'
import type { Browser, FileChooser, FrameLocator, Page } from '@playwright/test'
import { outcomeSchema, taskResultSchema } from '../src/engine/contracts'
import type { Method, Position, Source, Step, Task, TaskResult } from '../src/engine/contracts'
import { walkToControl } from '../src/engine/walker'
import type { Walk } from '../src/engine/walker'
import type { TabStall } from './browser-entry'

const viewport = { width: 1000, height: 850 }

export async function withBrowser<T>(operation: (browser: Browser, url: string) => Promise<T>): Promise<T> {
  const server = await createServer({
    // A source edit during a run must not reload the page under test.
    mode: 'verification', server: { host: '127.0.0.1', port: 0, open: false, hmr: false, watch: null },
  })
  try {
    await server.listen(0)
    const address = server.httpServer?.address()
    if (!address || typeof address === 'string') throw new Error('Could not start the local verification server.')
    const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })
    try {
      return await operation(browser, 'http://127.0.0.1:' + address.port + '/cli/harness.html')
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
}

export async function openHarness(page: Page, url: string): Promise<void> {
  await page.setViewportSize(viewport)
  await page.goto(url)
  await page.waitForFunction(() => !!window.accessSwarmHarness)
}

const clients = new WeakMap<Page, ModelClient>()
const walks = new WeakSet<Page>()
export async function runEngine(page: Page, source: Source, tasks: Task[] | undefined, method: Method, client?: ModelClient,
  order?: Awaited<ReturnType<typeof checkTabOrder>>, timeBudgetMs?: number) {
  const stall = method === 'scanner' ? undefined : order?.stall
  if (stall && !walks.has(page)) {
    const harnessUrl = page.url()
    await page.exposeBinding('repeatTabWalk', async ({ frame }, html: string) => {
      if (frame !== page.mainFrame() || frame.url() !== harnessUrl) throw new Error('Invalid playback origin.')
      return (await checkTabOrder(page, { html, mode: source.mode })).stall
    })
    walks.add(page)
  }
  if (client && !clients.has(page)) {
    const harnessUrl = page.url()
    await page.exposeBinding('requestProposal', ({ frame }, request) => {
      if (frame !== page.mainFrame() || frame.url() !== harnessUrl) throw new Error('Invalid proposal origin.')
      return clients.get(page)?.propose(request)
    })
    clients.set(page, client)
  }
  return outcomeSchema.parse(await page.evaluate(
    ({ source, tasks, method, options }) => window.accessSwarmHarness.run(source, tasks, method, options),
    { source, tasks, method, options: { useModel: !!client, stall, timeBudgetMs } },
  ))
}

function frame(page: Page): FrameLocator {
  return page.frameLocator('#preview iframe')
}

const positionOf = (page: Page, selector?: string): Promise<Position> =>
  page.evaluate((wanted) => window.accessSwarmHarness.position(wanted), selector)

/** A date field or a component keeps the same active element for several real Tab presses. */
const innerStops = 30

export async function checkTabOrder(page: Page, source: Source) {
  await page.evaluate((value) => window.accessSwarmHarness.mount(value), source)
  // Menus may open on focus, so each press is compared with the next stop of the page as it is at that moment.
  const expected: string[] = []
  const actual: string[] = []
  await page.locator('#start').focus()
  let here = await positionOf(page)
  let inside = 0
  let stall: TabStall | undefined
  const visited = new Set<string>()
  while (actual.length < 255) {
    const next = here.stops[here.active === null ? 0 : here.stops.indexOf(here.active) + 1]
    if (next && !expected.includes(next) && (here.active === null || here.stops.includes(here.active))) expected.push(next)
    const origin = here
    await page.keyboard.press('Tab')
    here = await positionOf(page)
    if (here.active === null) break
    if (here.active === origin.active && origin.segmented && inside++ < innerStops) continue
    inside = 0
    if (here.active === origin.active && here.stops.indexOf(here.active) < here.stops.length - 1) {
      // The standard way out, tried on every page alike. It only counts when the page explains it.
      const explained = here.exitHint
      await page.keyboard.press('Escape')
      await page.keyboard.press('Tab')
      here = await positionOf(page)
      const moved = here.active !== origin.active
      if (moved && explained && here.active && !visited.has(here.active)) { visited.add(here.active); actual.push(here.active); continue }
      if (origin.active) {
        actual.push(origin.active)
        stall = { selector: origin.active, ...(moved && !explained && { undisclosed: true }) }
      }
      break
    }
    actual.push(here.active)
    if (visited.has(here.active)) break
    visited.add(here.active)
  }
  return { expected, actual, ...(stall && { stall }), matches: expected.length === actual.length && expected.every((node, index) => node === actual[index]) }
}

function reachable(page: Page, step: Step, log: Walk): Promise<boolean> {
  return walkToControl({
    position: () => positionOf(page, step.selector),
    tab: () => page.keyboard.press('Tab'),
    escape: () => page.keyboard.press('Escape'),
    arrow: (key) => page.keyboard.press(key),
    restart: () => page.locator('#start').focus(),
  }, log)
}

interface FileChooserCapture {
  listener?: (fileChooser: FileChooser) => void
}

const chooserCaptures = new WeakMap<Page, FileChooserCapture>()

function captureFileChoosers(page: Page): FileChooserCapture {
  const existing = chooserCaptures.get(page)
  if (existing) return existing
  const capture: FileChooserCapture = {}
  // Keep interception enabled across frame creation and replacement.
  page.on('filechooser', (fileChooser) => capture.listener?.(fileChooser))
  chooserCaptures.set(page, capture)
  return capture
}

async function uploadWithKey(page: Page, step: Step): Promise<boolean> {
  const capture = captureFileChoosers(page)
  const chooser = new Promise<FileChooser>((resolve) => { capture.listener = resolve })
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    await page.keyboard.press('Enter')
    const open = await Promise.race([
      chooser,
      new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), 1800) }),
    ])
    if (!open) return false
    const name = step.value ?? 'sample.txt'
    await open.setFiles({
      name, mimeType: name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'text/plain',
      buffer: Buffer.from('AccessSwarm keyboard fixture\n'),
    })
    return true
  } finally {
    clearTimeout(timeout)
    delete capture.listener
  }
}

/** Keys for a native date or time field, in the order the browser shows its parts. */
async function dateKeys(page: Page, type: string, value: string): Promise<string[]> {
  return page.evaluate(({ type, value }) => {
    const [, week] = /-W(\d+)$/.exec(value) ?? []
    if (week) return [week, value.slice(0, 4)]
    const hasTime = type === 'time' || type === 'datetime-local'
    const moment = new Date(type === 'time' ? '2026-01-01T' + value : type === 'month' ? value + '-01T00:00' : type === 'date' ? value + 'T00:00' : value)
    const parts = new Intl.DateTimeFormat(navigator.language, {
      ...(type !== 'time' && { year: 'numeric', month: type === 'month' ? 'long' : '2-digit', ...(type !== 'month' && { day: '2-digit' }) }),
      ...(hasTime && { hour: '2-digit', minute: '2-digit' }),
    } as Intl.DateTimeFormatOptions).formatToParts(moment).filter((part) => part.type !== 'literal')
    // The year accepts six digits, so it does not move on by itself.
    return parts.flatMap((part, index) => part.type === 'year' && index < parts.length - 1 ? [part.value, 'ArrowRight'] : [part.value])
  }, { type, value })
}

async function useKey(page: Page, step: Step & { action: Exclude<Step['action'], 'upload'> }, log: Walk): Promise<void> {
  const press = (key: string) => { log.keys++; return page.keyboard.press(key) }
  if (step.action === 'focus') return
  if (step.action === 'type') {
    const type = await frame(page).locator(step.selector).evaluate((element) => element instanceof HTMLInputElement ? element.type : '')
    if (['date', 'time', 'month', 'week', 'datetime-local'].includes(type)) {
      for (let count = 0; count < 6; count++) await page.keyboard.press('ArrowLeft')
      for (const part of await dateKeys(page, type, step.value ?? '')) {
        if (part === 'ArrowRight') await press(part)
        else { log.keys += part.length; await page.keyboard.type(part) }
      }
      return
    }
    await press('ControlOrMeta+a')
    log.keys += [...step.value ?? ''].length
    await page.keyboard.type(step.value ?? '')
    return
  }
  if (step.action === 'select') {
    const select = frame(page).locator(step.selector)
    if (await select.inputValue() === step.value) return
    const options = await select.evaluate((element) => element instanceof HTMLSelectElement
      ? [...element.options].filter((option) => !option.disabled && !option.closest('optgroup[disabled]'))
        .map((option) => ({ label: option.label.trim(), value: option.value }))
      : [])
    const index = options.findIndex((option) => option.value === (step.value ?? ''))
    if (index < 0) return
    // keyboard.type uses insertText for non-US characters, bypassing Chromium's select type-ahead.
    const session = await page.context().newCDPSession(page)
    try {
      for (const key of options[index].label) {
        log.keys++
        await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key, unmodifiedText: key })
        await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key })
        if (await select.inputValue() === step.value) return
      }
    } finally {
      await session.detach()
    }
    await press('Home')
    for (let count = 0; count < index; count++) await press('ArrowDown')
    if (await select.inputValue() !== step.value) await press('Enter')
    return
  }
  const key = { enter: 'Enter', space: 'Space', escape: 'Escape', 'arrow-up': 'ArrowUp' }[step.action]
  await press(key)
}

export async function replayWithKeys(page: Page, source: Source, task: Task): Promise<TaskResult> {
  if (task.steps.some((step) => step.action === 'upload')) captureFileChoosers(page)
  await page.evaluate((value) => window.accessSwarmHarness.mount(value), source)
  await page.locator('#start').focus()
  const log: Walk = { path: [], keys: 0 }
  const steps: TaskResult['steps'] = []
  const check = (predicate: Step['success'], immediate = false) =>
    page.evaluate(([wanted, now]) => window.accessSwarmHarness.check(wanted, now), [predicate, immediate] as const)
  const trapFound = () => log.trap
  for (const step of task.steps) {
    const keysBefore = log.keys
    delete log.trap
    await page.evaluate((selector) => window.accessSwarmHarness.begin(selector), step.selector)
    const already = await check(step.success, true)
    const reached = await reachable(page, step, log)
    let chooserOpened = true
    // Focus or arrow keys can produce the result on their own. Pressing again could undo it.
    if (reached && (already || !await check(step.success, true))) {
      const list = step.action === 'enter' && step.success.kind !== 'submitted' && (await positionOf(page, step.selector)).textEntry
      if (list) { log.keys++; await page.keyboard.press('ArrowDown') }
      if (step.action === 'upload') { log.keys++; chooserOpened = await uploadWithKey(page, step) }
      else if (!list || !await check(step.success)) await useKey(page, { ...step, action: step.action }, log)
    }
    const observed = reached && await check(step.success)
    const interruption = source.mode === 'user'
      ? await page.evaluate(() => window.accessSwarmHarness.interruption()) : undefined
    const pass = observed && !interruption
    const trap = trapFound()
    steps.push({
      selector: step.selector, action: step.action, reached, pass, ...(trap && { trap }),
      ...(interruption && { interrupted: interruption }), keys: log.keys - keysBefore,
      detail: interruption ? 'The preview was restored after navigation.' : pass ? 'Observed the expected result with real keyboard input.'
        : trap?.undisclosed ? 'Escape then Tab leaves ' + trap.selector + ', but nothing visible says so.'
        : !reached ? 'Tab did not reach the control.' : !chooserOpened
          ? 'Enter did not open an observable native file chooser.' : 'The key did not produce the expected result.',
    })
    if (interruption) break
  }
  return taskResultSchema.parse({
    taskId: task.id, steps, focusPath: log.path, hiddenFocus: [], effort: { keys: log.keys, stops: log.path.length },
    pass: steps.length === task.steps.length && steps.every((step) => step.pass) && (JSON.stringify(task.success) === JSON.stringify(task.steps.at(-1)?.success)
      || await check(task.success)),
  })
}
