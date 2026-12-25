import type { BarrierKind, Event, FocusNode, ManualCheck, Outcome, Patch, StepResult, Task, TaskResult } from '../../engine/contracts'

export type AgentName = 'explorer' | 'developer' | 'reviewer'

/** What the engine asked the page to do, recorded next to its events so playback can show each real step. */
export type Probe =
  | { call: 'inspect'; order: FocusNode[] }
  | { call: 'task'; task: Task; result: TaskResult }
  | { call: 'observe'; label: string; effects: number }

/** What a picture shows, in the visitor's own words. */
export interface PersonEdit { selector: string; text: string
  /** Finds the picture when the page draws it itself. */
  pattern?: string }

export type LogEntry = { type: 'event'; event: Event } | { type: 'probe'; probe: Probe }
  /** The visitor described pictures. `html` is the page with their words. Everything after it belongs to the second look. */
  | { type: 'words'; edits: readonly PersonEdit[]; html: string }

/** The check in progress right now, shown whenever playback has caught up with a longer run. */
export interface LiveCheck {
  call: Probe['call']
  label: string
  position: number
  total: number
}

export type Reason =
  | { type: 'skipped' } | { type: 'enter' } | { type: 'picker' } | { type: 'escape' } | { type: 'arrow' }
  | { type: 'unchanged' } | { type: 'broke'; count: number } | { type: 'new-problems'; count: number }
  | { type: 'focus-hidden' } | { type: 'text-entry' } | { type: 'state-hidden' } | { type: 'script-broke' } | { type: 'repeats' }
  | { type: 'no-rule' } | { type: 'model-failed'; detail: string } | { type: 'other'; detail: string }

export interface Attempt {
  number: number
  strategy: string
  author: 'rules' | 'model'
  model?: Patch['model']
  added: number
  removed: number
  diff: string
  passed?: boolean
  reason?: Reason
  checks?: { name: string; pass: boolean; detail: string }[]
}

export type CardPlace = 'waiting' | 'developer' | 'reviewer' | 'done' | 'person'

export interface Card {
  id: string
  kind: BarrierKind
  selector: string
  label: string
  /** The scanner's own words, for problems that have no kind of their own. */
  evidence?: string
  place: CardPlace
  attempts: Attempt[]
  /** Found only after an earlier repair opened the way to it. */
  late?: boolean
  /** Back in play because a later repair changed the page. */
  retried?: boolean
  reason?: Reason
  /** The visitor's own description. No agent repaired this one. */
  words?: string
}

export type SceneKind = 'start' | 'stop' | 'found' | 'take' | 'propose' | 'hand' | 'step' | 'verdict'
  | 'return' | 'accept' | 'person' | 'late' | 'words' | 'finish'

export interface Scene {
  kind: SceneKind
  /** Milliseconds at normal speed. */
  duration: number
  agent?: AgentName
  html: string
  order: string[]
  /** How many of the Tab stops have been reached so far. */
  lit: number
  cards: Card[]
  active?: string
  /** Confirmed steps replayed on the page so it shows its own response. */
  replayed: { task: string; steps: Task['steps'] }
  step?: { selector: string; action: StepResult['action']; pass: boolean; reached: boolean; value?: string }
  pass?: boolean
  reason?: Reason
  attempt?: Attempt
  totals?: { passed: number; total: number; people: number }
  /** How many pictures the visitor described. */
  described?: number
}

export type { Event, ManualCheck, Outcome }
