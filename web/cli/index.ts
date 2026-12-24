import { configuredModel, costLimit } from './model'
import { lstat, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { inputHtml, maxHtmlBytes, methodSchema } from '../src/engine/contracts'
import { effortNotes } from '../src/engine/effort'
import { hasEvidence, manualChecksFor, verificationStatusFor } from '../src/engine/verification'
import { lookupSite } from '../src/sites'
import { checkTabOrder, openHarness, replayWithKeys, runEngine, withBrowser } from './browser'

function isFileError(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code
}

function existingOutput(path: string): Error {
  return new Error('Use --force to replace the existing output file "' + path + '".')
}

async function save(path: string, content: string, force: boolean) {
  if (!force) {
    try { await writeFile(path, content, { flag: 'wx' }) } catch (error) {
      if (isFileError(error, 'EEXIST')) throw existingOutput(path)
      throw error
    }
    return
  }
  // Rename replaces the destination directory entry without writing through a symlink.
  const directory = await mkdtemp(join(dirname(resolve(path)), '.accessswarm-write-'))
  try {
    const staged = join(directory, basename(path))
    await writeFile(staged, content, { flag: 'wx' })
    await rename(staged, path)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      model: { type: 'boolean' }, consent: { type: 'boolean' }, 'max-cost-usd': { type: 'string' },
      site: { type: 'string' }, file: { type: 'string' }, output: { type: 'string' }, write: { type: 'string' }, force: { type: 'boolean', default: false },
      method: { type: 'string', default: 'swarm' }, 'time-budget-s': { type: 'string' }, help: { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log('Usage: pnpm check-page (--site science-fair | --file page.html) [--method swarm|single-pass-best|single-pass|scanner] [--time-budget-s 300] [--output run.json] [--write repaired.html] [--force] [--model --consent --max-cost-usd 1]')
    return 0
  }
  const args = z.strictObject({
    model: z.boolean().optional(), consent: z.boolean().optional(), 'max-cost-usd': costLimit,
    site: z.string().optional(), file: z.string().optional(), output: z.string().optional(), write: z.string().optional(), force: z.boolean(), method: methodSchema,
    'time-budget-s': z.coerce.number().positive().max(3600).optional(),
  }).refine((value) => Boolean(value.site) !== Boolean(value.file), 'Pass exactly one of --site and --file.').parse(values)
  if (args.model && args.method !== 'swarm') throw new Error('--model requires the swarm method.')
  if (args.model && args.file && !args.consent) throw new Error('Sending imported HTML to OpenAI requires explicit --consent.')
  const client = configuredModel(!!args.model, args['max-cost-usd'])
  if (args.model && !client) process.stderr.write('No API key. Using built-in rules only.\n')
  const site = args.site ? lookupSite(args.site) : undefined
  if (args.site && !site) throw new Error('Unknown built-in site: ' + args.site)
  if (args.file) {
    const entry = await stat(args.file)
    if (!entry.isFile() || entry.size === 0 || entry.size > maxHtmlBytes) {
      throw new Error('Choose a regular HTML file between 1 byte and 1 MiB.')
    }
  }
  const extension = args.write && extname(args.write)
  if (args.write && !/\.html?$/i.test(extension || '')) throw new Error('--write expects an .html or .htm destination.')
  const patchPath = args.write && args.write.slice(0, -extension!.length) + '.patch'
  const outputs = [args.output, args.write, patchPath].filter((path): path is string => !!path).map((path) => resolve(path))
  const canonicalOutputs = await Promise.all(outputs.map(async (path) => join(await realpath(dirname(path)), basename(path))))
  const input = args.file && await realpath(args.file)
  if (new Set(canonicalOutputs).size !== canonicalOutputs.length
    || (input && (canonicalOutputs.includes(input) || outputs.includes(resolve(args.file!))))) {
    throw new Error('Input, report, HTML and patch must use different paths.')
  }
  if (!args.force) {
    for (const path of [args.output, args.write, patchPath]) {
      if (!path) continue
      try { await lstat(path) } catch (error) {
        if (isFileError(error, 'ENOENT')) continue
        throw error
      }
      throw existingOutput(path)
    }
  }
  const html = inputHtml.parse(site?.html ?? await readFile(args.file!, 'utf8'))
  const source = { html, mode: site ? 'fixture' : 'user' } as const
  const result = await withBrowser(async (browser, url) => {
    const page = await browser.newPage()
    await openHarness(page, url)
    const start = performance.now()
    const originalOrder = await checkTabOrder(page, source)
    const outcome = await runEngine(page, source, site?.tasks, args.method, client, originalOrder,
      args['time-budget-s'] && args['time-budget-s'] * 1000)
    const patched = { ...source, html: outcome.html }
    const unchanged = source.html === patched.html
    const repairedOrder = unchanged ? originalOrder : await checkTabOrder(page, patched)
    const original = []
    const repaired = []
    for (const task of outcome.tasks) {
      original.push(await replayWithKeys(page, source, task))
      repaired.push(unchanged ? original.at(-1)! : await replayWithKeys(page, patched, task))
    }
    const own = manualChecksFor(outcome.beforeInspection, [...original, ...repaired])
    const known = new Set(outcome.manualChecks.map((check) => JSON.stringify(check)))
    const manualChecks = [...outcome.manualChecks, ...own.filter((check) => !known.has(JSON.stringify(check)))]
    const verificationStatus = verificationStatusFor(manualChecks, outcome.remaining.length > 0
      || repaired.some((task) => !task.pass) || !repairedOrder.matches, args.method !== 'scanner' && hasEvidence(outcome.beforeInspection, outcome.tasks))
    return {
      format: 1, model: client?.report() ?? { status: 'not-run' }, manualChecks, verificationStatus, pageId: site?.id ?? 'local-html', elapsedMs: Math.round(performance.now() - start),
      outcome, keyboard: { original, repaired, originalOrder, repairedOrder }, effort: effortNotes(original, repaired),
    }
  })
  const json = JSON.stringify(result, null, 2) + '\n'
  if (args.output) await save(args.output, json, args.force)
  else process.stdout.write(json)
  if (args.write && patchPath) {
    await save(args.write, result.outcome.html, args.force)
    await save(patchPath, result.outcome.diff, args.force)
  }
  const { keyboard, outcome } = result
  const findings = outcome.events.flatMap((event) => event.type === 'explorer.completed' ? event.data.barriers
    : event.type === 'board.changed' && event.data.discovered ? [event.data.discovered] : [])
  const remainingIds = new Set(outcome.remaining.map((barrier) => barrier.id))
  const summarize = (label: string, barriers: typeof findings) => {
    process.stderr.write(label + ' (' + barriers.length + ')\n')
    for (const barrier of barriers) {
      const description = barrier.description ?? outcome.beforeInspection.controls.find((control) => control.selector === barrier.selector)?.label
      process.stderr.write('  ' + (description ?? 'Page element') + ' — ' + barrier.kind + ' (' + barrier.selector + ')\n')
    }
  }
  summarize('Found', findings)
  summarize('Resolved', findings.filter((barrier) => !remainingIds.has(barrier.id)))
  summarize('Remaining', outcome.remaining)
  const verificationMessages = {
    passed: 'Passed', failed: 'Checks failed', 'needs-manual-confirmation': 'Needs manual confirmation', 'not-verified': 'Not verified',
  }
  if (outcome.exclusions.length) {
    process.stderr.write('Left out of the preview (' + outcome.exclusions.length + ')\n')
    for (const exclusion of outcome.exclusions) process.stderr.write('  ' + exclusion + '\n')
  }
  if (outcome.stopped) process.stderr.write('Stopped early: ' + (outcome.stopped.reason === 'aborted' ? 'cancelled' : 'time budget used up')
    + '. Not processed (' + outcome.stopped.unprocessed.length + '): ' + (outcome.stopped.unprocessed.join(', ') || 'none') + '\n')
  process.stderr.write('Verification status: ' + verificationMessages[result.verificationStatus] + '\n')
  if (result.manualChecks.length) {
    process.stderr.write('Needs manual confirmation (' + result.manualChecks.length + ')\n')
    for (const item of result.manualChecks) {
      const reason = item.reason === 'interrupted' ? 'Inspection was interrupted'
        : item.code ? item.code : item.reason === 'uncertain' ? 'Confirm the observed behaviour' : 'No observable effect from a click'
      process.stderr.write('  ' + item.description + ' — ' + reason + (item.selector ? ' (' + item.selector + ')' : '') + '\n')
    }
  }
  process.stderr.write('Additional states explored: ' + (outcome.beforeInspection.exploredStates?.length ?? 0) + '.\n')
  const keyboardPasses = keyboard.repaired.filter((task) => task.pass).length
  process.stderr.write('Keyboard tasks: ' + keyboardPasses + '/' + keyboard.repaired.length
    + ' passed. No observed click effect: ' + (outcome.beforeInspection.noEffect?.length ?? 0) + '.\n')
  for (const note of result.effort) {
    if (note.notice) process.stderr.write('Effort reminder: ' + note.taskId + (note.notice === 'increased'
      ? ' now needs more keys (' + note.before.keys + ' before, ' + note.after.keys + ' after).'
      : ' passes ' + note.after.stops + ' controls on the way.') + '\n')
  }
  process.stderr.write('JSON: ' + (args.output ?? 'stdout') + '\n')
  if (args.write) process.stderr.write('HTML: ' + args.write + '\nPatch: ' + patchPath + '\n')
  return result.verificationStatus === 'passed' ? 0 : 1
}

main().then((status) => { process.exitCode = status }).catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n')
  process.exitCode = 2
})
