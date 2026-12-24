import { z } from 'zod/mini'

/** Messages between the interface and the small observer that lives inside a displayed page. */
export const viewChannel = 'accessswarm-view-v1'

const rect = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
export type Rect = z.infer<typeof rect>

export const viewKeys = ['Tab', 'Enter', 'Shift', 'Escape', ' ', 'ArrowUp', 'ArrowDown'] as const
export type ViewKey = (typeof viewKeys)[number]

export const viewMessage = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('layout'), height: z.number(),
    order: z.array(z.object({ selector: z.string(), label: z.string(), rect })),
    watched: z.record(z.string(), z.nullable(z.object({ rect, text: z.string() }))),
  }),
  z.object({ type: z.literal('key'), key: z.enum(viewKeys), shift: z.boolean(), down: z.boolean() }),
  z.object({
    type: z.literal('focus'), selector: z.nullable(z.string()), rect: z.nullable(rect),
    /** The page needs the first Escape itself, so leaving takes two. */
    escape: z.optional(z.enum(['field', 'window'])),
  }),
  z.object({ type: z.literal('file'), name: z.string() }),
  z.object({ type: z.literal('leave') }),
])
export type ViewMessage = z.infer<typeof viewMessage>
export type ViewLayout = Extract<ViewMessage, { type: 'layout' }>

/** One recorded step that the engine already confirmed, replayed so the page shows its own response. */
export interface ReplayStep {
  selector: string
  action: 'focus' | 'enter' | 'space' | 'escape' | 'arrow-up' | 'type' | 'upload' | 'select'
  value?: string
  fileInput?: string
  /** On a text field, Enter stands for opening its list, which the down arrow does first. */
  opens?: boolean
}

export type ViewCommand =
  | { type: 'watch'; selectors: string[] }
  | { type: 'replay'; step: ReplayStep }
  | { type: 'press'; key: 'Tab' | 'ShiftTab' | 'Enter' }
