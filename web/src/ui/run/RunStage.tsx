import { useMemo } from 'react'
import { useText } from '../../i18n'
import { FocusPath } from '../preview/FocusPath'
import type { Mark } from '../preview/FocusPath'
import { PagePreview } from '../preview/PagePreview'
import type { PageSource } from '../preview/frame'
import type { Rect, ReplayStep, ViewLayout } from '../preview/protocol'
import { crowdedAt, isKeyboardKind } from './director'
import type { Scene } from './types'
import type { Task } from '../../engine/contracts'
import { problemTitle, reasonText, stepText } from './words'
import { useState } from 'react'

export const replaySteps = (steps: Task['steps']): ReplayStep[] => steps.map((step) => ({
  selector: step.selector, action: step.action, value: step.value,
  ...(step.success.kind === 'file' && { fileInput: step.success.selector }),
  ...(step.action === 'enter' && step.success.kind !== 'submitted' && { opens: true }),
}))

/** The page being repaired, with the recorded focus path and the current step drawn on it. */
export function RunStage({ scene, mode, onFail, zoom }: { scene: Scene; mode: PageSource['mode']; onFail?: () => void; zoom: number }) {
  const t = useText()
  const [seen, setSeen] = useState<ViewLayout>()
  const watch = useMemo(() => [...new Set([...scene.cards.map((card) => card.selector), ...scene.order, ...(scene.step ? [scene.step.selector] : [])])],
    [scene.cards, scene.order, scene.step])
  const replayed = useMemo(() => replaySteps(scene.replayed.steps), [scene.replayed])
  const source = useMemo(() => ({ html: scene.html, mode }), [scene.html, mode])
  const active = scene.cards.find((card) => card.id === scene.active)
  const wanted = scene.step?.selector ?? active?.selector ?? scene.order[Math.max(0, scene.lit - 1)]
  const follow: Rect | null = (wanted && seen?.watched[wanted]?.rect) || null

  const marks = (layout: ViewLayout): Mark[] => {
    const result = new Map<string, Mark>()
    for (const card of scene.cards) {
      const rect = layout.watched[card.selector]?.rect
      if (!rect) continue
      if (scene.cards.length > crowdedAt && card.id !== scene.active && card.place !== 'done' && !isKeyboardKind(card.kind)) continue
      const failing = card.id === scene.active && scene.kind === 'verdict' && !scene.pass
      const reached = scene.order.includes(card.selector)
      result.set(card.selector, {
        selector: card.selector, rect, skipped: isKeyboardKind(card.kind) && !reached,
        tone: card.place === 'done' ? 'fixed' : failing ? 'fail' : card.place === 'person' ? 'ask' : 'open',
        label: failing ? reasonText(t, scene.reason)
          : card.id === scene.active && card.place !== 'done' ? problemTitle(t, card) : undefined,
      })
    }
    const { step } = scene
    const rect = step && layout.watched[step.selector]?.rect
    if (step && rect) {
      result.set(step.selector, { selector: step.selector, rect, tone: step.pass ? 'fixed' : 'fail', skipped: !step.reached, label: stepText(t, step) })
    }
    return [...result.values()]
  }

  return <PagePreview source={source} title={t.run.page} zoom={zoom} watch={watch} replayed={replayed} follow={follow} onFail={onFail}
    onMessage={(message) => { if (message.type === 'layout') setSeen(message) }}
    overlay={(layout, size) => {
      const repaired = new Set(scene.cards.filter((card) => card.attempts.length > 0).map((card) => card.selector))
      const stops = scene.order.slice(0, scene.lit).flatMap((selector) => {
        const rect = layout.watched[selector]?.rect
        return rect ? [{ selector, rect, repaired: repaired.has(selector) }] : []
      })
      return <FocusPath {...size} stops={stops} marks={marks(layout)} moving={scene.kind === 'stop'}/>
    }}/>
}
