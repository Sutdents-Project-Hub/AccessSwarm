import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import type { Browser } from '@playwright/test'
import { configuredModel, costLimit } from '../cli/model'
import type { ModelClient } from '../cli/model'
import { checkTabOrder, openHarness, replayWithKeys, runEngine, withBrowser } from '../cli/browser'
import { siteSchema } from '../src/engine/contracts'
import type { Barrier, Method, Site, Source, TaskResult } from '../src/engine/contracts'
import { effortNotes } from '../src/engine/effort'
import { hasEvidence, verificationStatusFor } from '../src/engine/verification'
import { additionalAxeViolations } from '../src/engine/review-evidence'
import { findingKey, issueKey } from '../src/engine/explorer'
import { developmentSites, originalSites } from '../src/sites'
import { workflows } from '../src/sites/workflows'

const require = createRequire(import.meta.url)
const requirePlaywright = createRequire(require.resolve('@playwright/test/package.json'))
const installedVersion = (load: NodeJS.Require, name: string) =>
  z.object({ version: z.string() }).parse(load(name + '/package.json')).version

async function sourceHash() {
  const hash = createHash('sha256')
  const root = 'src/engine'
  const paths = (await readdir(root, { recursive: true })).filter((path) => path.endsWith('.ts')).sort()
  const runtime = ['bench/index.ts', 'api/propose.ts', 'cli/model.ts', 'cli/model-check.ts', 'cli/browser-entry.ts', 'cli/browser.ts', 'cli/harness.html', 'cli/index.ts']
  for (const path of [...paths.map((path) => join(root, path)), ...runtime]) {
    hash.update(path + '\n')
    hash.update(await readFile(path))
  }
  return hash.digest('hex')
}

const others = 'bench/others'

async function loadUnseen(directory: string): Promise<Site[]> {
  const paths = (await readdir(directory)).filter((path) => path.endsWith('.json')).sort()
  if (paths.length !== 12) throw new Error('This benchmark requires exactly 12 independent fixtures.')
  const sites = await Promise.all(paths.map(async (path) =>
    siteSchema.parse(JSON.parse(await readFile(join(directory, path), 'utf8'))),
  ))
  const ids = new Set(developmentSites.map((site) => site.id))
  for (const site of sites) {
    if (ids.has(site.id)) throw new Error('Duplicate or development fixture in held-out set: ' + site.id)
    ids.add(site.id)
    // Pages by others include an accessible one that should come back unchanged.
    if (!site.seeded.length && directory !== others) throw new Error('Held-out fixture has no ground truth: ' + site.id)
  }
  return sites
}

/** Pages from the outside review. They were written against known weaknesses and have been seen, so they only guide development. */
async function loadReview(): Promise<Site[]> {
  const directory = 'bench/review'
  const paths = (await readdir(directory)).filter((path) => path.endsWith('.json')).sort()
  return Promise.all(paths.map(async (path) => siteSchema.parse(JSON.parse(await readFile(join(directory, path), 'utf8')))))
}

const methodsFor = (client?: ModelClient): Method[] => client ? ['swarm'] : ['scanner', 'single-pass-best', 'single-pass', 'swarm']
const count = (numerator: number, denominator: number) => ({ numerator, denominator })

async function runSite(browser: Browser, url: string, site: Site, client?: ModelClient) {
  const page = await browser.newPage()
  await openHarness(page, url)
  try {
    const source: Source = { html: site.html, mode: 'fixture' }
    const seedKeys = site.seeded.map(findingKey)
    const score = (entries: Barrier[]) => {
      const keys = new Set(entries.map(findingKey))
      return seedKeys.filter((key) => keys.has(key))
    }
    const originalKeyboard = []
    for (const task of site.tasks) originalKeyboard.push(await replayWithKeys(page, source, task))
    const originalOrder = await checkTabOrder(page, source)
    const keyboardEvidence = new Map([[source.html, { keyboard: originalKeyboard, order: originalOrder }]])
    const reports = []
    for (const method of methodsFor(client)) {
      const started = performance.now()
      const outcome = await runEngine(page, source, site.tasks, method, client, originalOrder)
      const engineMs = Math.round(performance.now() - started)
      const candidate = { ...source, html: outcome.html }
      const previousEvidence = keyboardEvidence.get(candidate.html)
      let evidence = previousEvidence
      if (!evidence) {
        const keyboard: TaskResult[] = []
        for (const task of site.tasks) keyboard.push(await replayWithKeys(page, candidate, task))
        evidence = { keyboard, order: await checkTabOrder(page, candidate) }
        keyboardEvidence.set(candidate.html, evidence)
      }
      const { keyboard, order } = evidence
      const findings = outcome.events.flatMap((event) => event.type === 'explorer.completed' ? event.data.barriers
        : event.type === 'board.changed' && event.data.discovered ? [event.data.discovered] : [])
      const detected = score(findings)
      const positions = new Set(findings.map((entry) => entry.selector))
      const located = site.seeded.filter((entry) => positions.has(entry.selector)).map((entry) => entry.selector)
      const remaining = new Set(score(outcome.remaining))
      const repaired = detected.filter((key) => !remaining.has(key))
      const confirmed = repaired.filter((key) => {
        const finding = findings.find((entry) => entry.id === key)
        return finding && finding.taskIds.every((id) => {
          const result = keyboard.find((row) => row.taskId === id)
          return result?.pass || (finding.kind === 'focus-trap' ? order.matches :
            result?.steps.some((step) => step.selector === finding.selector && step.pass)
            && !result.steps.some((step) => step.selector === finding.selector && !step.pass))
        })
      })
      const newViolations = additionalAxeViolations(
        outcome.beforeInspection.issues, outcome.afterInspection.issues, source.html, candidate.html,
      ).map(issueKey)
      const brokenSteps = originalKeyboard.flatMap((result, taskIndex) => result.steps.flatMap((step, stepIndex) =>
        step.pass && !keyboard[taskIndex].steps[stepIndex].pass ? [step.selector] : [],
      ))
      const attempts = outcome.events.filter((event) => event.type === 'developer.proposed').map((event) => ({
        patchId: event.data.id, barrier: event.data.barrierId, strategy: event.data.strategy, attempt: event.data.attempt, ...(event.data.model && { model: event.data.model }),
      }))
      const states = new Map(outcome.events.flatMap((event) =>
        event.type === 'board.changed' ? [[event.data.barrierId, event.data.state] as const] : [],
      ))
      const handoffs = [...states].filter(([, state]) => state === 'blocked').map(([barrier]) => barrier)
      const reviews = outcome.events.filter((event) => event.type === 'reviewer.decided').map((event) => event.data)
      reports.push({
        method, engineMs, observedMs: Math.round(performance.now() - started), keyboardEvidenceReused: !!previousEvidence, detected, located, repaired, confirmed, findings: findings.map(findingKey),
        tasks: count(keyboard.filter((task) => task.pass).length, site.tasks.length),
        failedTasks: keyboard.filter((task) => !task.pass).map((task) => ({
          taskId: task.taskId, failedSteps: task.steps.filter((step) => !step.pass),
        })),
        newViolations, brokenSteps, attempts, handoffs, reviews, tabOrder: order,
        ...(client && { skipped: outcome.events.flatMap((event) => event.type === 'developer.skipped' ? [event.data] : []) }),
        manualChecks: outcome.manualChecks,
        verificationStatus: verificationStatusFor(outcome.manualChecks, outcome.remaining.length > 0
          || keyboard.some((task) => !task.pass) || !order.matches, method !== 'scanner' && hasEvidence(outcome.beforeInspection, outcome.tasks)),
        effort: effortNotes(originalKeyboard, keyboard), ...(outcome.stopped && { stopped: outcome.stopped }),
        axeViolationsBefore: outcome.beforeInspection.issues.filter((entry) => entry.rule).map(issueKey),
        axeViolationsAfter: outcome.afterInspection.issues.filter((entry) => entry.rule).map(issueKey),
      })
    }
    return { id: site.id, seeded: seedKeys, originalOrder, originalKeyboard, reports }
  } finally {
    await page.close()
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    set: { type: 'string', default: 'development' }, freeze: { type: 'string' }, round: { type: 'string' },
    model: { type: 'boolean' }, 'max-cost-usd': { type: 'string' },
    group: { type: 'string' }, hash: { type: 'boolean' },
  } })
  const set = z.enum(['development', 'heldout', 'others']).parse(values.set)
  const engineSha256 = await sourceHash()
  if (values.hash) { console.log(engineSha256); return }
  if (set !== 'heldout' && values.round || set !== 'development' && values.group) {
    throw new Error('Use --round with heldout and --group with development.')
  }
  const group = z.enum(['original', 'workflows', 'review', 'all']).parse(values.group ?? 'all')
  const round = set === 'heldout' ? z.enum(['1', '2', '3']).parse(values.round) : undefined
  if (set !== 'development' && values.freeze !== engineSha256) {
    throw new Error('This run requires --freeze matching the SHA-256 hash recorded at rule freeze.')
  }
  const sites = round ? await loadUnseen(join('bench/heldout', 'round-' + round))
    : set === 'others' ? await loadUnseen(others)
    : group === 'original' ? originalSites : group === 'workflows' ? workflows
      : group === 'review' ? await loadReview() : developmentSites
  const results = 'bench/results/'
  const firstRun = round ? 'heldout-round-' + round : set === 'others' ? 'others' : undefined
  // Only the first run says something about new pages. Any later one goes to a file of its own and is marked as seen.
  const seen = !!firstRun && existsSync(results + firstRun + '.json')
  const name = seen ? (round ? 'round-' + round : set) + '-after-changes'
    : firstRun ?? (group === 'all' ? 'development' : 'development-' + group)
  const client = configuredModel(!!values.model, costLimit.parse(values['max-cost-usd']))
  if (values.model && !client) {
    console.log('Model not run. No API key. No benchmark files changed.')
    return
  }
  const methods = methodsFor(client)
  const started = new Date().toISOString()
  const wallStart = performance.now()
  const { pages, chromium } = await withBrowser(async (browser, url) => {
    const output = []
    // Run independent sites concurrently while keeping browser load bounded.
    for (let index = 0; index < sites.length; index += 3) {
      output.push(...await Promise.all(sites.slice(index, index + 3).map((site) => runSite(browser, url, site, client))))
    }
    return { pages: output, chromium: browser.version() }
  })
  const summary = methods.map((method) => {
    const rows = pages.flatMap((page) => page.reports.filter((report) => report.method === method))
    const sumTasks = (field: 'numerator' | 'denominator') => rows.reduce((total, row) => total + row.tasks[field], 0)
    const sum = (field: 'detected' | 'located' | 'confirmed' | 'repaired' | 'attempts' | 'handoffs' | 'newViolations' | 'brokenSteps') =>
      rows.reduce((total, row) => total + row[field].length, 0)
    const denominator = pages.reduce((total, page) => total + page.seeded.length, 0)
    return {
      method, seededLocated: count(sum('located'), denominator), seededFound: count(sum('detected'), denominator), seededRepaired: count(sum('repaired'), denominator),
      confirmedRepaired: count(sum('confirmed'), denominator),
      keyboardTasksFinished: count(sumTasks('numerator'), sumTasks('denominator')),
      attempts: sum('attempts'), handoffs: sum('handoffs'), newAxeViolations: sum('newViolations'), brokenSteps: sum('brokenSteps'),
      failedSites: pages.filter((page) => page.reports.some((row) => row.method === method && row.failedTasks.length)).map((page) => page.id),
      tabOrderMismatches: pages.filter((page) => page.reports.some((row) => row.method === method && !row.tabOrder.matches)).map((page) => page.id),
      engineMsTotal: rows.reduce((total, row) => total + row.engineMs, 0),
    }
  })
  const result = {
    format: 1, set, ...(round ? { round: Number(round) } : set === 'development' && { group }),
    ...((seen || group === 'review' && !firstRun) && { independent: false, notice: 'These pages have been seen and are not independent evidence. 這些頁已看過，不是獨立證據。' }),
    ...(set === 'others' && !seen && { notice: 'People outside the project wrote these pages. They were public before this run. An AI model that was not shown the engine defined the tasks.' }),
    started, engineSha256, chromium, siteCount: sites.length,
    versions: {
      axeCore: installedVersion(require, 'axe-core'),
      tabbable: installedVersion(require, 'tabbable'),
      playwright: installedVersion(requirePlaywright, 'playwright'),
      chromium,
    },
    durationMs: Math.round(performance.now() - wallStart), summary, pages,
    model: client?.report() ?? { status: 'not-run', reason: 'Only the local methods were evaluated.' },
  }
  await mkdir(results, { recursive: true })
  await writeFile(results + name + (client ? '-model' : '') + '.json', JSON.stringify(result, null, 2) + '\n', { flag: firstRun && !seen ? 'wx' : 'w' })
  console.log(JSON.stringify({ set, sites: sites.length, engineSha256, summary, model: result.model }, null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 2
})
