import { z } from 'zod'
import { focusNodeSchema, inspectionSchema, navigationNoticeSchema, observationSchema, positionSchema, predicateSchema, pressSchema, stepSchema, taskResultSchema, taskSchema } from '../contracts'

export const locationSetKey = '__accessswarmPreviewLocationSet'
export const locationCallKey = '__accessswarmPreviewLocationCall'
export const budgetKey = '__accessswarmPreviewBudget'
/** Holds the address a link had before the sandbox replaced it with `#`. */
export const originalAddress = 'data-accessswarm-navigation'
export const channel = 'accessswarm-page-v1'
const envelope = {
  channel: z.literal(channel),
  nonce: z.string().uuid(),
  id: z.number().int().nonnegative(),
}
export const requestSchema = z.discriminatedUnion('command', [
  z.strictObject({ ...envelope, command: z.literal('inspect'), extras: z.boolean() }),
  z.strictObject({ ...envelope, command: z.literal('path') }),
  z.strictObject({ ...envelope, command: z.literal('begin'), selector: z.string().optional() }),
  z.strictObject({ ...envelope, command: z.literal('observe'), selector: z.string(), setup: z.array(stepSchema).max(160).optional() }),
  z.strictObject({ ...envelope, command: z.literal('press'), steps: z.array(stepSchema).min(1).max(160), by: z.array(z.enum(['mouse', 'enter', 'space'])).min(1).max(3) }),
  z.strictObject({ ...envelope, command: z.literal('task'), task: taskSchema, mouse: z.boolean().optional() }),
  z.strictObject({ ...envelope, command: z.literal('focus'), selector: z.string() }),
  z.strictObject({ ...envelope, command: z.literal('activate'), step: stepSchema }),
  z.strictObject({ ...envelope, command: z.literal('check'), predicate: predicateSchema, immediate: z.boolean().optional() }),
  z.strictObject({ ...envelope, command: z.literal('position'), selector: z.string().optional() }),
])
export const responseSchema = z.discriminatedUnion('command', [
  z.strictObject({ ...envelope, command: z.literal('ready') }),
  z.strictObject({ ...envelope, command: z.literal('stalled'), message: z.string() }),
  z.strictObject({ ...envelope, command: z.literal('begin'), result: z.boolean() }),
  z.strictObject({ ...envelope, command: z.literal('observe'), result: observationSchema }),
  z.strictObject({ ...envelope, command: z.literal('press'), result: z.array(pressSchema) }),
  z.strictObject({ ...envelope, command: z.literal('inspect'), result: inspectionSchema }),
  z.strictObject({ ...envelope, command: z.literal('path'), result: z.array(focusNodeSchema) }),
  z.strictObject({ ...envelope, command: z.literal('task'), result: taskResultSchema }),
  z.strictObject({ ...envelope, command: z.literal('focus'), result: z.boolean() }),
  z.strictObject({ ...envelope, command: z.literal('activate'), result: z.boolean() }),
  z.strictObject({ ...envelope, command: z.literal('check'), result: z.boolean() }),
  z.strictObject({ ...envelope, command: z.literal('position'), result: positionSchema }),
  z.strictObject({ ...envelope, command: z.literal('escape') }),
  z.strictObject({ ...envelope, command: z.literal('interaction'), notice: navigationNoticeSchema }),
  z.strictObject({ ...envelope, command: z.literal('error'), message: z.string().max(512) }),
])
export type Request = z.infer<typeof requestSchema>
export type Response = z.infer<typeof responseSchema>
export type RequestBody = Request extends infer R ? R extends Request ? Omit<R, keyof typeof envelope> : never : never
