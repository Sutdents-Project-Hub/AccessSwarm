import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { syncHermes } from '../scripts/hermes-sync'

it('imports a saved run into a local board through a fake Hermes executable', { timeout: 15_000 }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'accessswarm-hermes-'))
  try {
    const executable = join(directory, 'hermes')
    const log = join(directory, 'calls.jsonl')
    writeFileSync(executable, `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const body = args.includes('--body-file') ? fs.readFileSync(0, 'utf8') : null;
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, body }) + '\\n');
if (args[3] === 'create') console.log(JSON.stringify({ id: args[4].startsWith('Barrier') ? 't_barrier' : 't_run' }));
`)
    chmodSync(executable, 0o755)
    const events = [
      { seq: 1, at: 1, taskId: 'run', type: 'run.started', agent: 'coordinator', data: { method: 'swarm', seed: 0 } },
      { seq: 2, at: 2, taskId: 'task', type: 'board.changed', agent: 'coordinator', data: { barrierId: 'upload', state: 'ready' } },
      { seq: 3, at: 3, taskId: 'task', type: 'board.changed', agent: 'coordinator', data: { barrierId: 'upload', state: 'blocked', reason: 'Needs a person.' } },
      { seq: 4, at: 4, taskId: 'run', type: 'run.finished', agent: 'coordinator', data: { passedTasks: 0, totalTasks: 1, handoffs: 1 } },
    ]
    expect(syncHermes({ pageId: 'sample', outcome: { events } }, executable, 'sample-board')).toEqual({
      board: 'sample-board', runCard: 't_run', barriers: 1, events: 4,
    })
    const calls = readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    expect(calls[0].args).toEqual(['kanban', 'boards', 'create', 'sample-board', '--name', 'AccessSwarm run'])
    expect(calls.some((call) => call.args.join(' ') === 'kanban --board sample-board block t_barrier Needs a person.')).toBe(true)
    expect(calls.at(-1).args.slice(3, 6)).toEqual(['complete', 't_run', '--force'])
    expect(calls.map((call) => call.args.join(' ')).join('\n')).not.toMatch(/--assignee|--switch|\bdispatch\b/)
    expect(() => syncHermes({ events: events.slice(1) }, executable, 'rejected')).toThrow()
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
