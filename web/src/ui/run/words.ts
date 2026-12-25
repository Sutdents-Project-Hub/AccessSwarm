import type { Dictionary } from '../../i18n'
import type { BarrierKind } from '../../engine/contracts'
import type { LiveCheck, ManualCheck, Reason, Scene } from './types'

export function reasonText(t: Dictionary, reason: Reason | undefined): string {
  if (!reason) return t.reasons.unchanged
  if (reason.type === 'other') return reason.detail
  if (reason.type === 'model-failed') return t.modelFailures[reason.detail] ?? t.reasons['model-failed']
  if (reason.type === 'broke') return t.reasons.broke(reason.count)
  if (reason.type === 'new-problems') return t.reasons['new-problems'](reason.count)
  return t.reasons[reason.type]
}

/** Stands in for the name of a control that only exists after a script has drawn it. */
export const drawnLater = 'drawn-later'

/** Controls without any name arrive as their tag, such as `img`. */
export const labelText = (t: Dictionary, label: string) => t.things[label] ?? label

/** The scanner finds many kinds of problem. Its own words say which one, in plain language where we have it. */
export function problemTitle(t: Dictionary, { kind, evidence }: { kind: BarrierKind; evidence?: string }): string {
  if (kind !== 'axe' || !evidence) return t.barriers[kind][0]
  return t.scanner[evidence] ?? (/aria/i.test(evidence) ? t.scannerAria : evidence)
}

const outlined = '-with-visible-focus'
export function strategyText(t: Dictionary, strategy: string): string {
  const own = t.strategies[strategy]
  if (own) return own
  const base = strategy.endsWith(outlined) ? t.strategies[strategy.slice(0, -outlined.length)] : undefined
  return base ? t.withOutline(base) : t.strategyFallback
}

/** Without a code the engine names the control, except when even the mouse could not finish the step. */
export function personText(t: Dictionary, check: ManualCheck): { title: string; line: string; detail?: string; fromPage?: boolean } {
  const known = check.code ? t.result.peopleCodes[check.code] : check.reason === 'uncertain' ? t.result.peopleMouse : undefined
  if (!known) return { title: check.description, line: t.result.peopleReasons[check.reason] ?? t.result.peopleOther, fromPage: true }
  const said = check.description.slice(check.description.indexOf(': ') + 2).trim()
  const detail = check.code === 'script-error' ? said : check.code === 'model-words' ? (said ? t.result.quoted(said) : t.result.decoration) : undefined
  return { title: known[0], line: known[1], detail }
}

const counted: readonly [RegExp, string][] = [
  [/^(\d+) controls? were not tried/, 'control'], [/^(\d+) tasks? could not be replayed/, 'task'], [/with (\d+) findings not processed/, 'barrier'],
  [/^(\d+) more elements? that/, 'element'], [/^(\d+) more controls? in/, 'opened'], [/^(\d+) further screens? opened/, 'screen'],
]
/** The engine counts what it left out in a sentence of its own. An unknown sentence keeps the general words. */
function untriedPart(t: Dictionary, { code, description }: ManualCheck): string | undefined {
  for (const [pattern, name] of counted) {
    const found = pattern.exec(description)
    if (found) return Number(found[1]) ? t.run.untried[name](Number(found[1])) : undefined
  }
  return code && t.result.peopleCodes[code]?.[1]
}

/** Things for a person to judge, each once, apart from the parts that a check never got to. */
export function sortChecks(t: Dictionary, checks: readonly ManualCheck[]): { people: { check: ManualCheck; parts: string[] }[]; untried: string[] } {
  const people: { check: ManualCheck; parts: string[] }[] = []
  const untried = new Set<string>()
  for (const check of checks) {
    const part = untriedPart(t, check)
    if (check.code === 'time-budget') { if (part) untried.add(part); continue }
    // Several counts of the same limit are one thing to look at.
    const same = check.code === 'candidate-limit' && people.find((entry) => entry.check.code === check.code)
    if (!same) people.push({ check, parts: check.code === 'candidate-limit' && part ? [part] : [] })
    else if (part) same.parts.push(part)
  }
  return { people, untried: [...untried] }
}

export function stepText(t: Dictionary, step: NonNullable<Scene['step']>): string {
  if (!step.pass) {
    const reason = !step.reached ? 'skipped' : step.action === 'upload' ? 'picker' : step.action === 'escape' ? 'escape'
      : step.action === 'arrow-up' ? 'arrow' : step.action === 'enter' || step.action === 'space' ? 'enter' : 'unchanged'
    return t.reasons[reason]
  }
  if (step.action === 'type') return t.lines.typed(step.value ?? '')
  if (step.action === 'select') return t.lines.chose(step.value ?? '')
  if (step.action === 'upload') return t.lines.file(step.value ?? '')
  return t.lines.works[step.action] ?? t.lines.works.enter
}

/** What the active agent says. Every value comes from the scene, which comes from the event stream. */
export function sceneText(t: Dictionary, scene: Scene): string {
  const card = scene.cards.find((entry) => entry.id === scene.active)
  switch (scene.kind) {
    case 'start': return t.lines.start
    case 'stop': return t.lines.stop(scene.lit, scene.order.length)
    case 'found': return t.lines.found(scene.order.length, scene.cards.length)
    case 'late': return t.lines.late
    case 'take': return t.lines.take
    case 'propose': return strategyText(t, scene.attempt?.strategy ?? '')
    case 'hand': return t.lines.hand
    case 'step': return stepText(t, scene.step!)
    case 'verdict': return scene.pass ? t.lines.pass : t.lines.fail + t.space + reasonText(t, scene.reason)
    case 'return': return t.lines.again((card?.attempts.length ?? 0) + 1)
    case 'accept': return card?.attempts.some((attempt) => attempt.passed) ? t.lines.accepted : t.lines.solved
    case 'person': return t.lines.person + (card?.reason?.type === 'model-failed' ? t.space + reasonText(t, card.reason) : '')
    case 'words': return t.lines.words(scene.described ?? 0)
    case 'finish': return t.lines.finish(scene.totals?.passed ?? 0, scene.totals?.total ?? 0)
  }
}

export function liveText(t: Dictionary, live: LiveCheck, reviewing: boolean): string {
  if (live.call === 'inspect') return reviewing ? t.live.inspect.reviewer : t.live.inspect.explorer
  if (live.call === 'observe') return t.live.observe(live.label, live.position)
  return t.live.task(live.label, live.position, live.total)
}
