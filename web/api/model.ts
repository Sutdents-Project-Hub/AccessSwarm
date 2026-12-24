/**
 * Tells the interface whether this server can ask GPT for repairs.
 * It never returns the key or any part of it.
 */
export function modelStatus(settings: { credential?: string; model?: string }): Response {
  const model = settings.model || 'gpt-6.2-sol'
  const enabled = Boolean(settings.credential) && /^[a-zA-Z0-9._-]{1,96}$/.test(model)
  return Response.json(enabled ? { enabled, model } : { enabled: false }, { headers: { 'Cache-Control': 'no-store' } })
}

export function GET(): Response {
  return modelStatus({ credential: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL })
}
