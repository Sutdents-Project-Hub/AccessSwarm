import { z } from 'zod'

export const maxHtmlBytes = 1024 * 1024
export const inputHtml = z.string().min(1).max(maxHtmlBytes).refine(
  (html) => new TextEncoder().encode(html).length <= maxHtmlBytes,
  'HTML must be 1 MiB or smaller.',
)
const selector = z.string().min(1).max(2048)
export const kind = z.enum([
  'click-only-upload', 'custom-select', 'focus-trap', 'unreachable-menu',
  'missing-alt', 'missing-label', 'low-contrast', 'colour-only-status',
  'very-small-text', 'silent-error', 'drag-only-ordering', 'removed-focus-ring',
  'unreachable-control', 'failed-activation', 'failed-submit', 'hover-menu', 'axe',
])
export const verificationStatusSchema = z.enum(['passed', 'failed', 'needs-manual-confirmation', 'not-verified'])
/** Why a check could not be settled automatically. `reason` stays coarse, `code` names the cause. */
export const manualCodeSchema = z.enum([
  'external-script', 'external-style', 'embedded-content', 'blocked-request', 'script-error', 'custom-element',
  'hover-rule', 'unsupported-event', 'page-csp', 'candidate-limit', 'time-budget', 'direct-reorder', 'model-words',
])
export const manualCheckSchema = z.strictObject({
  selector: selector.optional(), description: z.string(),
  reason: z.enum(['no-observed-effect', 'interrupted', 'uncertain']), code: manualCodeSchema.optional(),
})
export const navigationNoticeSchema = z.strictObject({ selector: selector.optional(), description: z.string() })
/** `undisclosed` means Escape then Tab does leave, but nothing visible on the page says so (WCAG 2.1.2). */
const trapSchema = z.strictObject({ selector, reason: z.enum(['cancelled', 'refocused']), undisclosed: z.boolean().optional() })
const hoverRuleSchema = z.strictObject({ selector: z.string(), declarations: z.string(), media: z.string().optional() })
const hoverRepairSchema = z.strictObject({
  selector: z.string(), declarations: z.string(),
  /** Every rule that takes part in revealing the content, with all of its declarations. */
  rules: z.array(hoverRuleSchema).max(32).optional(),
  /** The trigger already contains a visible tab stop, so it needs no tabindex of its own. */
  focusable: z.boolean().optional(),
})
/** Visible text next to a field that has no name. `text` alone points at a bare text node inside `selector`. */
const nearbyTextSchema = z.strictObject({ selector, text: z.string().max(200), bare: z.boolean().optional() })
const contrastSchema = z.strictObject({
  foreground: z.string(), background: z.string(), required: z.number(),
  /** The style rule that sets the text colour, counted in source order inside its style element. */
  rule: z.strictObject({ sheet: z.int().nonnegative(), index: z.int().nonnegative(), selector: z.string() }).optional(),
})
export const pressKeySchema = z.enum(['enter', 'space'])
const evidenceFields = {
  description: z.string().optional(), hoverRepair: hoverRepairSchema.optional(), trap: trapSchema.optional(),
  dynamic: z.boolean().optional(), nearbyText: nearbyTextSchema.optional(), contrast: contrastSchema.optional(),
  /** A repeatable selector whose current matches all react to the mouse. Used for content drawn by script. */
  pattern: z.string().max(512).optional(), hint: z.string().max(200).optional(), textEntry: z.boolean().optional(),
  /** Keys that the page already handles on this control. A repair must leave them alone. */
  handledKeys: z.array(pressKeySchema).optional(),
}
export const barrierSchema = z.strictObject({
  id: z.string(), kind, selector, severity: z.enum(['blocks', 'hinders', 'minor']),
  wcag: z.array(z.string()), who: z.array(z.enum(['keyboard', 'low-vision', 'screen-reader', 'colour-vision'])),
  evidence: z.string(), ...evidenceFields, taskIds: z.array(z.string()),
})
export const predicateSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('focus'), selector }),
  z.strictObject({ kind: z.literal('activated'), selector }),
  z.strictObject({ kind: z.literal('effect'), selector, effects: z.array(z.string().max(2048)).min(1).max(32) }),
  z.strictObject({ kind: z.literal('file'), selector, equals: z.string() }),
  z.strictObject({ kind: z.literal('text'), selector, includes: z.string() }),
  z.strictObject({ kind: z.literal('attribute'), selector, name: z.string(), equals: z.string() }),
  z.strictObject({ kind: z.literal('value'), selector, equals: z.string() }),
  z.strictObject({ kind: z.literal('checked'), selector, equals: z.boolean() }),
  z.strictObject({ kind: z.literal('before'), selector, other: selector }),
  z.strictObject({ kind: z.literal('submitted'), selector }),
])
export const action = z.enum(['focus', 'enter', 'space', 'escape', 'arrow-up', 'type', 'upload', 'select'])
export const stepSchema = z.strictObject({
  selector, action, value: z.string().max(1024).optional(),
  success: predicateSchema, description: z.string().optional(),
  /** Pointing at the control was enough for a mouse user, without a click. */
  hover: z.boolean().optional(),
})
export const taskSchema = z.strictObject({
  id: z.string().min(1).max(128), goal: z.string().min(1).max(512),
  steps: z.array(stepSchema).min(1).max(160), success: predicateSchema,
})
export const siteSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/), title: z.string().min(1), html: inputHtml,
  tasks: z.array(taskSchema).min(1),
  seeded: z.array(z.strictObject({ kind, selector })),
})
export const issueSchema = z.strictObject({
  kind, selector, evidence: z.string(), wcag: z.array(z.string()), rule: z.string().optional(), ancestors: z.array(selector).optional(), ...evidenceFields,
})
export const focusNodeSchema = z.strictObject({
  selector, label: z.string(), tabIndex: z.number(),
  rect: z.strictObject({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
})
export const controlSchema = z.strictObject({
  selector, tag: z.string(), type: z.string(), role: z.string(), label: z.string(), description: z.string().optional(),
  form: selector.nullable(), href: z.string().nullable(), disabled: z.boolean(),
  required: z.boolean(), options: z.array(z.string()), behaviorExcluded: z.boolean(), hover: z.boolean().optional(), draggableBefore: selector.optional(), readOnly: z.boolean().optional(), scripted: z.boolean().optional(), delegate: selector.optional(), ancestors: z.array(selector).optional(),
  /** The hidden native field that this visible label operates. */
  labelFor: selector.optional(), pointer: z.boolean().optional(), pattern: z.string().max(512).optional(), textEntry: z.boolean().optional(),
  /** A real button, link or field that Tab can reach. */
  native: z.boolean().optional(),
  /** Already the selected tab, option or radio, so choosing it again changes nothing. */
  chosen: z.boolean().optional(),
  /** The page listens for clicks on this text field, for example to open a list. */
  opensOnClick: z.boolean().optional(), lookalike: z.string().max(512).optional(),
  /** Elements around this one that listen for clicks, often on behalf of what is inside them. */
  containers: z.array(selector).optional(),
  maxLength: z.int().optional(), min: z.string().optional(), max: z.string().optional(), numeric: z.boolean().optional(),
  /** The `pattern` attribute of a field. */
  accepts: z.string().max(200).optional(),
  /** What a person would do before pressing this: empty fields in front of it, and other things to click there. */
  before: z.strictObject({ fields: z.array(selector), others: z.array(z.strictObject({ selector, group: selector })) }).optional(),
})
/** What one press did. `clicks` and `changes` tell a control that acts once from one that acts twice. */
export const pressSchema = z.strictObject({ pass: z.boolean(), clicks: z.int().nonnegative(), changes: z.int().nonnegative() })
export const observationSchema = z.strictObject({
  effects: z.array(z.string()), press: pressSchema.optional(), hover: z.boolean().optional(), textOnly: z.boolean().optional(), manual: z.array(manualCheckSchema).optional(), controls: z.array(controlSchema), interrupted: z.boolean().optional(),
})
/** Where keyboard focus is, in relation to the control a step wants. Shared by the simulated and the real walk. */
export const positionSchema = z.strictObject({
  active: selector.nullable(), reached: z.boolean(),
  /** One control with several tab stops of its own, such as a native date field. */
  segmented: z.boolean(), textEntry: z.boolean(),
  /** The arrow key to try first, when the wanted control sits in the same radio group or widget as the focused one. */
  arrows: z.enum(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']).optional(), current: selector.optional(),
  /** Rows and columns: `arrows` points from here to the wanted cell, so ask again after every move. */
  grid: z.boolean().optional(),
  /** Visible text beside the focused control says how to leave it. */
  exitHint: z.boolean(),
  /** That text tells people typing in this field to press Escape and then Tab. */
  escapeFirst: z.boolean().optional(),
  /** All tab stops right now, and whether one of them leads to the wanted control. */
  stops: z.array(selector), expected: z.boolean(),
})
export const inspectionSchema = z.strictObject({
  order: z.array(focusNodeSchema),
  controls: z.array(controlSchema),
  forms: z.array(selector),
  issues: z.array(issueSchema), uncertain: z.array(manualCheckSchema).optional(), noEffect: z.array(z.strictObject({ selector, description: z.string() })).optional(),
  exploredStates: z.array(z.strictObject({ path: z.array(selector), description: z.string(), revealed: z.array(selector) })).optional(),
  /** Text fields that cancel the space key, so words cannot be typed with spaces. */
  spaceBlocked: z.array(selector).optional(),
  /** The page runs its own inline script. Zero observed tasks on such a page is not a pass. */
  scripted: z.boolean().optional(),
})
export const stepResultSchema = z.strictObject({
  selector, action, pass: z.boolean(), reached: z.boolean(), detail: z.string(), mousePass: z.boolean().optional(),
  trap: trapSchema.optional(), dynamic: z.boolean().optional(), interaction: kind.optional(), interrupted: navigationNoticeSchema.optional(),
  /** The control that reveals this one on hover. */
  trigger: selector.optional(), pattern: z.string().max(512).optional(), textEntry: z.boolean().optional(),
  /** Key presses spent on this step, moving there and operating it. */
  keys: z.int().nonnegative().optional(),
  /** Style properties that changed on the operated control, for example the colour of a chosen option. */
  restyled: z.array(z.string()).optional(),
  /** Enter and Space tried on their own, each on a fresh copy of the page. */
  presses: z.strictObject({ enter: pressSchema.optional(), space: pressSchema.optional() }).optional(),
  /** How many key handlers hear a key pressed on this control. */
  keyHandlers: z.int().nonnegative().optional(),
  /** Not a native button, but announced as one, so people expect Enter and Space. */
  announcedButton: z.boolean().optional(),
})
export const effortSchema = z.strictObject({ keys: z.int().nonnegative(), stops: z.int().nonnegative() })
export const effortNoteSchema = z.strictObject({
  taskId: z.string(), before: effortSchema, after: effortSchema,
  /** False when the task could not be finished before, so `before` only covers the part that worked. */
  comparable: z.boolean(), notice: z.enum(['increased', 'long-path']).optional(),
})
export const taskResultSchema = z.strictObject({
  taskId: z.string(), pass: z.boolean(), steps: z.array(stepResultSchema),
  issues: z.array(issueSchema).optional(), focusPath: z.array(selector), hiddenFocus: z.array(selector),
  /** `keys` counts every key press in the task. `stops` is the length of the focus path. */
  effort: effortSchema.optional(),
  /** Problems the page itself ran into during this replay. */
  manual: z.array(manualCheckSchema).optional(),
})
export const checkSchema = z.strictObject({ name: z.string(), pass: z.boolean(), detail: z.string() })
export const verdictSchema = z.strictObject({
  patchId: z.string(), pass: z.boolean(), checks: z.array(checkSchema), reason: z.string().optional(),
})
export const maxProposalBytes = 12 * 1024
export const modelProposalSchema = z.strictObject({
  barrier: z.strictObject({ kind, selector, evidence: z.string().max(2048) }),
  source: z.string().min(1).refine((value) => new TextEncoder().encode(value).length <= maxProposalBytes),
  consent: z.literal(true),
  feedback: z.strictObject({
    reason: z.string().max(1024),
    step: z.strictObject({ selector, action, detail: z.string().max(512) }).optional(),
  }).optional(),
})
export const editsSchema = z.strictObject({
  edits: z.array(z.strictObject({ find: z.string().min(1).max(4096), replace: z.string().max(4096) })).min(1).max(8),
})
export const usageSchema = z.strictObject({
  inputTokens: z.int().nonnegative(), cachedTokens: z.int().nonnegative(),
  outputTokens: z.int().nonnegative(), reasoningTokens: z.int().nonnegative(),
})
export const modelMetaSchema = z.strictObject({
  model: z.string().regex(/^[a-zA-Z0-9._-]{1,96}$/), usage: usageSchema.optional(),
})
export const modelAnswerSchema = editsSchema.extend(modelMetaSchema.shape)
export const modelEventSchema = modelMetaSchema.extend({ call: z.int().min(1).max(2) })
export type ModelProposal = z.infer<typeof modelProposalSchema>
export type ModelUsage = z.infer<typeof usageSchema>
export const patchSchema = z.strictObject({
  id: z.string(), barrierId: z.string(), attempt: z.number().int().min(1).max(6), model: modelEventSchema.optional(),
  strategy: z.string(), author: z.enum(['rules', 'model']),
  /** The rule itself asks for a person to look, whatever the review says. */
  confirm: z.string().optional(),
  before: z.string(), after: z.string(), diff: z.string(),
})
export const stateSchema = z.enum(['ready', 'running', 'review', 'blocked', 'done'])
export const methodSchema = z.enum(['scanner', 'single-pass', 'single-pass-best', 'swarm'])
/** Present only when a run ended early. `unprocessed` lists the cards nobody finished. */
export const stoppedSchema = z.strictObject({ reason: z.enum(['aborted', 'time-budget']), unprocessed: z.array(z.string()) })
const eventPayload = z.discriminatedUnion('type', [
  z.object({ type: z.literal('run.started'), agent: z.literal('coordinator'), data: z.strictObject({ method: methodSchema, seed: z.number().int() }) }),
  z.object({ type: z.literal('explorer.completed'), agent: z.literal('explorer'), data: z.strictObject({
    inspection: inspectionSchema, tasks: z.array(taskResultSchema), barriers: z.array(barrierSchema),
  }) }),
  z.object({ type: z.literal('board.changed'), agent: z.literal('coordinator'), data: z.strictObject({
    barrierId: z.string(), state: stateSchema, discovered: barrierSchema.optional(), revision: z.number().int().optional(), reason: z.string().optional(),
  }) }),
  z.object({ type: z.literal('developer.proposed'), agent: z.literal('developer'), data: patchSchema }),
  z.object({ type: z.literal('developer.skipped'), agent: z.literal('developer'), data: z.strictObject({
    barrierId: z.string(), reason: z.string(), model: modelEventSchema.optional(),
  }) }),
  z.object({ type: z.literal('reviewer.decided'), agent: z.literal('reviewer'), data: verdictSchema }),
  z.object({ type: z.literal('run.finished'), agent: z.literal('coordinator'), data: z.strictObject({
    passedTasks: z.number().int(), totalTasks: z.number().int(), handoffs: z.number().int(), cardLimit: z.number().int().optional(), omitted: z.number().int().optional(), stopped: stoppedSchema.optional(),
  }) }),
])
export const eventSchema = z.intersection(
  z.object({ seq: z.number().int().positive(), at: z.number().int().positive(), taskId: z.string() }),
  eventPayload,
)
export const sourceSchema = z.strictObject({
  html: inputHtml,
  mode: z.enum(['fixture', 'user']),
})
export const outcomeSchema = z.strictObject({
  method: methodSchema, seed: z.number().int(),
  html: z.string(), diff: z.string(), events: z.array(eventSchema).readonly(), tasks: z.array(taskSchema),
  exclusions: z.array(z.string()),
  before: z.array(taskResultSchema), after: z.array(taskResultSchema),
  beforeInspection: inspectionSchema, afterInspection: inspectionSchema,
  remaining: z.array(barrierSchema), manualChecks: z.array(manualCheckSchema), verificationStatus: verificationStatusSchema, navigation: z.array(navigationNoticeSchema).optional(),
  effort: z.array(effortNoteSchema).optional(), stopped: stoppedSchema.optional(),
})

export type Barrier = z.infer<typeof barrierSchema>
export type BarrierKind = z.infer<typeof kind>
export type Issue = z.infer<typeof issueSchema>
export type FocusNode = z.infer<typeof focusNodeSchema>
export type Control = z.infer<typeof controlSchema>
export type Inspection = z.infer<typeof inspectionSchema>
export type Predicate = z.infer<typeof predicateSchema>
export type Step = z.infer<typeof stepSchema>
export type StepResult = z.infer<typeof stepResultSchema>
export type Task = z.infer<typeof taskSchema>
export type TaskResult = z.infer<typeof taskResultSchema>
export type Site = z.infer<typeof siteSchema>
export type Patch = z.infer<typeof patchSchema>
export type Verdict = z.infer<typeof verdictSchema>
export type Event = z.infer<typeof eventSchema>
export type EventPayload = z.infer<typeof eventPayload>
export type BoardState = z.infer<typeof stateSchema>
export type Method = z.infer<typeof methodSchema>
export type Source = z.infer<typeof sourceSchema>
export type Outcome = z.infer<typeof outcomeSchema>

export type VerificationStatus = z.infer<typeof verificationStatusSchema>
export type ManualCheck = z.infer<typeof manualCheckSchema>
export type ManualCode = z.infer<typeof manualCodeSchema>
export type Observation = z.infer<typeof observationSchema>
export type EffortNote = z.infer<typeof effortNoteSchema>
export type Stopped = z.infer<typeof stoppedSchema>
export type Effort = z.infer<typeof effortSchema>
export type Position = z.infer<typeof positionSchema>
export type NavigationNotice = z.infer<typeof navigationNoticeSchema>
export type PressKey = z.infer<typeof pressKeySchema>
export type PressBy = PressKey | 'mouse'
export type Press = z.infer<typeof pressSchema>

export interface PagePort {
  inspect(source: Source, extras: boolean): Promise<Inspection>
  runTask(source: Source, task: Task): Promise<TaskResult>
  observeClick?(source: Source, selector: string, setup?: Step[]): Promise<Observation>
  /**
   * Does every step but the last with the mouse, then operates the last control once. It tries the ways in `by` in turn
   * and stops after the first one that did anything, because the page is no longer fresh then. Empty when it could not get there.
   */
  pressOnce?(source: Source, steps: Step[], by: PressBy[]): Promise<Press[]>
  navigationNotices?(): NavigationNotice[]
}
