import { useEffect, useMemo, useState } from 'react'
import type { Outcome } from '../../engine/contracts'
import { separate } from '../gather'
import { getOwnPage, ownPageId } from './store'
import type { RunSession } from './store'

export interface Exported { html: string; diff: string; /** The page belongs back in a folder with its other files. */ folder: boolean }

/** What a visitor takes home: their own page with the repairs, without the files that were written into it for the check. */
export function useExport(session: RunSession, outcome: Outcome): Exported {
  const pieces = session.id === ownPageId ? getOwnPage()?.pieces : undefined
  const as = useMemo(() => ({ html: outcome.html, diff: outcome.diff, folder: false }), [outcome])
  const [own, setOwn] = useState<{ of: Outcome; value: Exported }>()
  const before = session.source.html
  useEffect(() => {
    if (!pieces?.length || outcome.diff === '') return
    let current = true
    void import('../../engine/developer').then(({ unifiedDiff }) => {
      if (!current) return
      const html = separate(outcome.html, pieces)
      setOwn({ of: outcome, value: { html, diff: unifiedDiff(separate(before, pieces), html), folder: true } })
    })
    return () => { current = false }
  }, [pieces, outcome, before])
  return own?.of === outcome ? own.value : as
}
