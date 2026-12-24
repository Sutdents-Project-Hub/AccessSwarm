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
export const manualCheckSchema = z.strictObject({
  selector: selector.optional(), description: z.string(),
  reason: z.enum(['no-observed-effect', 'interrupted', 'uncertain']),
})
export const navigationNoticeSchema = z.strictObject({ selector: selector.optional(), description: z.string() })
const trapSchema = z.strictObject({ selector, reason: z.enum(['cancelled', 'refocused']) })
const hoverRepairSchema = z.strictObject({ selector: z.string(), declarations: z.string() })
export const barrierSchema = z.strictObject({
  id: z.string(), kind, selector, severity: z.enum(['blocks', 'hinders', 'minor']),
  wcag: z.array(z.string()), who: z.array(z.enum(['keyboard', 'low-vision', 'screen-reader', 'colour-vision'])),
  evidence: z.string(), description: z.string().optional(), hoverRepair: hoverRepairSchema.optional(), trap: trapSchema.optional(), dynamic: z.boolean().optional(), taskIds: z.array(z.string()),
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
  kind, selector, evidence: z.string(), wcag: z.array(z.string()), rule: z.string().optional(), ancestors: z.array(selector).optional(), description: z.string().optional(), hoverRepair: hoverRepairSchema.optional(), trap: trapSchema.optional(), dynamic: z.boolean().optional(),
})
export const focusNodeSchema = z.strictObject({
  selector, label: z.string(), tabIndex: z.number(),
  rect: z.strictObject({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
})
export const controlSchema = z.strictObject({
  selector, tag: z.string(), type: z.string(), role: z.string(), label: z.string(), description: z.string().optional(),
  form: selector.nullable(), href: z.string().nullable(), disabled: z.boolean(),
  required: z.boolean(), options: z.array(z.string()), behaviorExcluded: z.boolean(), hover: z.boolean().optional(), draggableBefore: selector.optional(), readOnly: z.boolean().optional(), scripted: z.boolean().optional(), delegate: selector.optional(), ancestors: z.array(selector).optional(),
})
export const observationSchema = z.strictObject({
  effects: z.array(z.string()), hover: z.boolean().optional(), controls: z.array(controlSchema), interrupted: z.boolean().optional(),
})
export const inspectionSchema = z.strictObject({
  order: z.array(focusNodeSchema),
  controls: z.array(controlSchema),
  forms: z.array(selector),
  issues: z.array(issueSchema), uncertain: z.array(manualCheckSchema).optional(), noEffect: z.array(selector).optional(),
  exploredStates: z.array(z.strictObject({ path: z.array(selector), description: z.string(), revealed: z.array(selector) })).optional(),
})
export const stepResultSchema = z.strictObject({
  selector, action, pass: z.boolean(), reached: z.boolean(), detail: z.string(), mousePass: z.boolean().optional(),
  trap: trapSchema.optional(), dynamic: z.boolean().optional(), interaction: kind.optional(), interrupted: navigationNoticeSchema.optional(),
})
export const taskResultSchema = z.strictObject({
  taskId: z.string(), pass: z.boolean(), steps: z.array(stepResultSchema),
  issues: z.array(issueSchema).optional(), focusPath: z.array(selector), hiddenFocus: z.array(selector),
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
  before: z.string(), after: z.string(), diff: z.string(),
})
export const stateSchema = z.enum(['ready', 'running', 'review', 'blocked', 'done'])
const eventPayload = z.discriminatedUnion('type', [
  z.object({ type: z.literal('run.started'), agent: z.literal('coordinator'), data: z.strictObject({ method: z.enum(['scanner', 'single-pass', 'swarm']), seed: z.number().int() }) }),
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
    passedTasks: z.number().int(), totalTasks: z.number().int(), handoffs: z.number().int(), cardLimit: z.number().int().optional(), omitted: z.number().int().optional(),
  }) }),
])
export const eventSchema = z.intersection(
  z.object({ seq: z.number().int().positive(), at: z.number().int().positive(), taskId: z.string() }),
  eventPayload,
)
export const methodSchema = z.enum(['scanner', 'single-pass', 'swarm'])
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
export type Observation = z.infer<typeof observationSchema>
export type NavigationNotice = z.infer<typeof navigationNoticeSchema>

export interface PagePort {
  inspect(source: Source, extras: boolean): Promise<Inspection>
  runTask(source: Source, task: Task): Promise<TaskResult>
  observeClick?(source: Source, selector: string, setup?: Step[]): Promise<Observation>
  navigationNotices?(): NavigationNotice[]
}
