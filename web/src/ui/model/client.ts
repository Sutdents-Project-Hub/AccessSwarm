import { useEffect, useState } from 'react'

/*
 * Everything the interface knows about the optional GPT repairs lives here.
 * `GET /api/model` says whether the server has a key. `POST /api/propose` answers the engine.
 */
export interface ModelStatus { enabled: boolean; model?: string }

let known: Promise<ModelStatus> | undefined

async function readStatus(): Promise<ModelStatus> {
  try {
    const response = await fetch('/api/model', { headers: { Accept: 'application/json' } })
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return { enabled: false }
    const data = await response.json() as { enabled?: unknown; model?: unknown }
    if (data.enabled !== true || typeof data.model !== 'string') return { enabled: false }
    return { enabled: true, model: data.model }
  } catch {
    return { enabled: false }
  }
}

export function useModelStatus(): ModelStatus {
  const [status, setStatus] = useState<ModelStatus>({ enabled: false })
  useEffect(() => {
    let active = true
    known ??= readStatus()
    void known.then((value) => { if (active) setStatus(value) })
    return () => { active = false }
  }, [])
  return status
}

/** Sends one request. The engine validates whatever comes back and keeps working without it. */
export async function proposeRepair(proposal: unknown, signal: AbortSignal): Promise<unknown> {
  const response = await fetch('/api/propose', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(proposal), signal,
  })
  return response.json()
}
