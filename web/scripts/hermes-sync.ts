import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { eventSchema } from '../src/engine/contracts'
import type { BoardState, Event } from '../src/engine/contracts'

const eventList = z.array(eventSchema).min(2).max(20_000).refine((events) =>
  events[0]?.type === 'run.started' && events.at(-1)?.type === 'run.finished'
  && events.every((event, index) => event.seq === index + 1), 'Expected a completed run with uninterrupted event sequence.')
const savedRun = z.union([
  z.object({ outcome: z.object({ events: eventList }), pageId: z.string().optional() }),
  z.object({ events: eventList, pageId: z.string().optional() }),
])
const cliId = z.object({ id: z.string().regex(/^t_[A-Za-z0-9_-]+$/) })

export function syncHermes(input: unknown, executable = 'hermes', board = 'accessswarm-' + randomUUID().slice(0, 12)) {
  const run = savedRun.parse(input)
  const events = 'outcome' in run ? run.outcome.events : run.events
  z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).parse(board)
  const call = (args: string[], stdin?: string) => execFileSync(executable, ['kanban', ...args], {
    encoding: 'utf8', input: stdin, stdio: ['pipe', 'pipe', 'pipe'], timeout: 5000, maxBuffer: 1024 * 1024,
  }).trim()
  const command = (...args: string[]) => call(['--board', board, ...args])
  const create = (title: string, body: string): string => cliId.parse(
    JSON.parse(call(['--board', board, 'create', title, '--body-file', '-', '--json'], body)),
  ).id
  const cards = new Map<string, { id: string; state: BoardState }>()
  const patchCards = new Map<string, string>()
  let root: string
  try {
    call(['boards', 'create', board, '--name', 'AccessSwarm run'])
    root = create('AccessSwarm · ' + (run.pageId ?? 'saved run').slice(0, 100), 'Imported keyboard verification events. Cards are unassigned.')
    for (const event of events) {
      const note = (id: string, detail: string) => command('comment', id, '[' + event.seq + '] ' + detail, '--author', 'AccessSwarm')
      if (event.type === 'board.changed') {
        const { barrierId, state, reason } = event.data
        const existing = cards.get(barrierId)
        if (!existing) cards.set(barrierId, { id: create('Barrier · ' + barrierId.slice(0, 200), 'Finding from ' + root), state })
        const card = cards.get(barrierId)!
        note(card.id, state + (reason ? ' · ' + reason : ''))
        card.state = state
        if (state === 'done') command('complete', card.id, '--force', '--result', reason ?? 'Review passed.')
        if (state === 'blocked') command('block', card.id, reason ?? 'Needs a person.')
      } else if (event.type === 'developer.proposed') {
        const id = cards.get(event.data.barrierId)?.id ?? root
        patchCards.set(event.data.id, id)
        note(id, 'Attempt ' + event.data.attempt + ' · ' + event.data.strategy)
      } else if (event.type === 'reviewer.decided') {
        note(patchCards.get(event.data.patchId) ?? root, event.data.pass ? 'Reviewer passed the patch.' : event.data.reason ?? 'Reviewer rejected the patch.')
      } else {
        note(root, formatRootEvent(event))
      }
    }
    command('complete', root, '--force', '--result', 'Imported ' + events.length + ' AccessSwarm events.')
  } catch (cause) {
    throw new Error('Hermes sync failed on board ' + board + '. Check the local board for a partial import.', { cause })
  }
  return { board, runCard: root, barriers: cards.size, events: events.length }
}

function formatRootEvent(event: Extract<Event, { type: 'run.started' | 'run.finished' | 'explorer.completed' | 'developer.skipped' }>): string {
  switch (event.type) {
    case 'run.started': return 'Method ' + event.data.method + ', seed ' + event.data.seed + '.'
    case 'run.finished': return event.data.passedTasks + '/' + event.data.totalTasks + ' simulated tasks passed · ' + event.data.handoffs + ' handoffs.'
    case 'explorer.completed': return event.data.barriers.length + ' barriers found.'
    case 'developer.skipped': return event.data.reason
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: pnpm hermes:sync <run.json>')
    console.log(JSON.stringify(syncHermes(JSON.parse(readFileSync(process.argv[2], 'utf8')), process.env.HERMES_BIN)))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
