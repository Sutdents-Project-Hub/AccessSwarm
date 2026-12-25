import { existsSync } from 'node:fs'
import { z } from 'zod'
import { createProposalHandler, defaultModel, maxOutputTokens, maxRequestBytes } from '../api/propose'
import { modelProposalSchema, usageSchema } from '../src/engine/contracts'
import type { ModelProposal } from '../src/engine/contracts'

const prices: Record<string, [number, number]> = { 'gpt-6.2-sol': [2, 10], 'gpt-6-luna': [0.1, 0.5] }
const dollars = (value: number) => Number(value.toFixed(8))

export function configuredModel(enabled: boolean, limit: number) {
  if (!enabled) return
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')
  if (!process.env.OPENAI_API_KEY) return
  const model = process.env.OPENAI_MODEL || defaultModel
  return meteredModel(model, limit, createProposalHandler({ model, credential: process.env.OPENAI_API_KEY,
    // The spending cap is the limit here. The limit per minute protects a public server.
    limitPerMinute: Infinity }))
}

export function meteredModel(model: string, limit: number, handler: (request: Request) => Promise<Response>) {
  if (!Object.hasOwn(prices, model)) throw new Error('No local price estimate for this model. No requests sent.')
  const [input, output] = prices[model]
  const estimate = (i: number, o: number) => (i * input + o * output) / 1_000_000
  // Reserve before awaiting, including concurrent benchmark pages. UTF-8 bytes
  // bound text tokens. Leave room for the fixed schema and instructions.
  const ceiling = estimate(maxRequestBytes + 4096, maxOutputTokens)
  let retained = 0
  let estimated = 0
  let calls = 0
  let missingUsage = 0
  let budgetSkips = 0
  const usage = { inputTokens: 0, cachedTokens: 0, outputTokens: 0, reasoningTokens: 0 }
  return {
    async propose(value: ModelProposal): Promise<unknown> {
      const request = modelProposalSchema.parse(value)
      if (retained + ceiling > limit) {
        budgetSkips++
        return { error: 'budget', model }
      }
      retained += ceiling
      calls++
      const response = await handler(new Request('http://localhost/api/propose', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      }))
      const data: unknown = await response.json()
      const parsed = z.object({ usage: usageSchema }).safeParse(data)
      if (parsed.success) {
        const tokens = parsed.data.usage
        const cost = estimate(tokens.inputTokens, tokens.outputTokens)
        retained += cost - ceiling
        estimated += cost
        for (const key of Object.keys(usage) as (keyof typeof usage)[]) usage[key] += tokens[key]
      } else missingUsage++
      return data
    },
    report() {
      return { model, calls, usage: { ...usage }, estimatedUsd: dollars(estimated), maxCostUsd: limit,
        reservedUsd: dollars(retained), missingUsage, budgetSkips, status: calls ? 'attempted' : 'not-run' }
    },
  }
}

export type ModelClient = ReturnType<typeof meteredModel>
export const costLimit = z.coerce.number().positive().finite().default(1)
