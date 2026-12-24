import type { ModelClient } from './model'
import { createServer } from 'vite'
import { chromium } from '@playwright/test'
import type { Browser, FileChooser, FrameLocator, Page } from '@playwright/test'
import { outcomeSchema, taskResultSchema } from '../src/engine/contracts'
import type { Method, Source, Step, Task, TaskResult } from '../src/engine/contracts'

const viewport = { width: 1000, height: 850 }

export async function withBrowser<T>(operation: (browser: Browser, url: string) => Promise<T>): Promise<T> {
  const server = await createServer({ mode: 'verification', server: { host: '127.0.0.1', port: 0, open: false } })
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
  order?: Awaited<ReturnType<typeof checkTabOrder>>) {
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
    ({ source, tasks, method, enabled, stall }) => window.accessSwarmHarness.run(source, tasks, method, enabled, stall),
    { source, tasks, method, enabled: !!client, stall },
  ))
}

function frame(page: Page): FrameLocator {
  return page.frameLocator('#preview iframe')
}

async function activeControl(page: Page) {
  return frame(page).locator('html').evaluate((root) => {
    const element = root.ownerDocument.activeElement
    if (!element || element === root.ownerDocument.body || element === root) return null
    const exit = element.getAttribute('data-tab-exit') === 'Escape'
    const id = element.id
    if (id && /^[A-Za-z_][\w-]*$/.test(id) && root.querySelectorAll('#' + id).length === 1) return { selector: '#' + id, exit }
    const parts: string[] = []
    let node = element
    while (node.parentElement) {
      const tag = node.localName
      const sameTag = [...node.parentElement.children].filter((sibling) => sibling.localName === tag)
      parts.unshift(tag + ':nth-of-type(' + (sameTag.indexOf(node) + 1) + ')')
      node = node.parentElement
    }
    parts.unshift(node.localName)
    return { selector: parts.join(' > '), exit }
  })
}

export async function checkTabOrder(page: Page, source: Source) {
  const initial = (await page.evaluate((value) => window.accessSwarmHarness.mount(value), source)).map((node) => node.selector)
  const expected = source.mode === 'fixture' ? initial : []
  const actual: string[] = []
  await page.locator('#start').focus()
  let exit: boolean | undefined
  let current: string | null = null
  const visited = new Set<string>()
  const limit = source.mode === 'fixture' ? initial.length + 5 : 255
  for (let i = 0; i < limit; i++) {
    if (source.mode === 'user') {
      const order = current === null ? initial : await page.evaluate(async () =>
        (await window.accessSwarmHarness.path()).map((node) => node.selector))
      const index = current === null ? -1 : order.indexOf(current)
      const next = order[index + 1]
      if (next && !expected.includes(next)) expected.push(next)
    }
    if (exit) await page.keyboard.press('Escape')
    await page.keyboard.press('Tab')
    const active = await activeControl(page)
    exit = active?.exit
    const selector = active?.selector ?? null
    if (selector === null && !(await page.locator('#preview iframe').evaluate((node) => node === document.activeElement))) break
    if (selector === null) continue
    if (visited.has(selector)) {
      actual.push(selector)
      break
    }
    visited.add(selector)
    actual.push(selector)
    current = selector
  }
  const last = actual.at(-1)
  const stall = last && actual.at(-2) === last && initial.indexOf(last) >= 0 && initial.indexOf(last) < initial.length - 1
    ? last : undefined
  return { expected, actual, ...(stall && { stall }), matches: expected.length === actual.length && expected.every((node, index) => node === actual[index]) }
}

async function reachable(page: Page, step: Step, path: string[]): Promise<boolean> {
  const getFrame = frame(page)
  const visited = new Set<string | null>()
  const limit = Math.min(250, (await getFrame.locator('body *').count()) + 4)
  let active = await activeControl(page)
  for (let count = 0; count < limit; count++) {
    const selector = active?.selector ?? null
    if (selector === step.selector) return true
    if (visited.has(selector)) return false
    if (selector !== null) visited.add(selector)
    if (active?.exit) await page.keyboard.press('Escape')
    await page.keyboard.press('Tab')
    active = await activeControl(page)
    if (active) path.push(active.selector)
    else if (!visited.size && count > 1) return false
  }
  return false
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
      new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), 1000) }),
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

async function useKey(page: Page, step: Step & { action: Exclude<Step['action'], 'upload'> }): Promise<void> {
  if (step.action === 'focus') return
  if (step.action === 'type') {
    await page.keyboard.press('ControlOrMeta+a')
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
        await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key, unmodifiedText: key })
        await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key })
        if (await select.inputValue() === step.value) return
      }
    } finally {
      await session.detach()
    }
    await page.keyboard.press('Home')
    for (let count = 0; count < index; count++) await page.keyboard.press('ArrowDown')
    if (await select.inputValue() !== step.value) await page.keyboard.press('Enter')
    return
  }
  const key = { enter: 'Enter', space: 'Space', escape: 'Escape', 'arrow-up': 'ArrowUp' }[step.action]
  await page.keyboard.press(key)
}

export async function replayWithKeys(page: Page, source: Source, task: Task): Promise<TaskResult> {
  if (task.steps.some((step) => step.action === 'upload')) captureFileChoosers(page)
  await page.evaluate((value) => window.accessSwarmHarness.mount(value), source)
  await page.locator('#start').focus()
  const focusPath: string[] = []
  const steps: TaskResult['steps'] = []
  for (const step of task.steps) {
    const reached = await reachable(page, step, focusPath)
    let chooserOpened = true
    if (reached) {
      if (source.mode === 'user' || step.success.kind === 'effect') {
        await page.evaluate((selector) => window.accessSwarmHarness.begin(selector), step.selector)
      }
      if (step.action === 'upload') chooserOpened = await uploadWithKey(page, step)
      else await useKey(page, { ...step, action: step.action })
    }
    const observed = reached && await page.evaluate((predicate) => window.accessSwarmHarness.check(predicate), step.success)
    const interruption = source.mode === 'user'
      ? await page.evaluate(() => window.accessSwarmHarness.interruption()) : undefined
    const pass = observed && !interruption
    steps.push({
      selector: step.selector, action: step.action, reached, pass,
      ...(interruption && { interrupted: interruption }),
      detail: interruption ? 'The preview was restored after navigation.' : pass ? 'Observed the expected result with real keyboard input.' : !reached
        ? 'Tab did not reach the control.' : !chooserOpened
          ? 'Enter did not open an observable native file chooser.' : 'The key did not produce the expected result.',
    })
    if (interruption) break
  }
  return taskResultSchema.parse({
    taskId: task.id, steps, focusPath, hiddenFocus: [],
    pass: steps.length === task.steps.length && steps.every((step) => step.pass) && (JSON.stringify(task.success) === JSON.stringify(task.steps.at(-1)?.success)
      || await page.evaluate((predicate) => window.accessSwarmHarness.check(predicate), task.success)),
  })
}
