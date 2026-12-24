/** Clock times and dates differ between two runs of the same action. */
const volatile = /\b\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:\s?[ap]\.?m\.?)?|\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?|\b\d{10,13}\b/gi
const steady = (effect: string) => effect.replace(volatile, '~')
const effectSubject = /^(?:dom:(?:#(?:\\.|[^:\\])*|html(?: > [\w-]+:nth-of-type\(\d+\))*):|(?:attribute|value):[^=]*=)/
/** An effect ending in this mark only promises that the named part of the page changes. */
export const anyContent = '\u2026'

export function includesEffect(observed: string[], expected: string): boolean {
  if (expected.endsWith(anyContent)) return observed.some((effect) => effect.startsWith(expected.slice(0, -1)))
  return observed.some((effect) => effect === expected || steady(effect) === steady(expected))
}

/** Compares two runs of the same mouse action and keeps the exact text only where both agree. */
export function commonEffects(first: string[], second: string[]): string[] {
  return [...new Set(first.flatMap((effect) => {
    if (includesEffect(second, effect)) return [effect]
    const prefix = effectSubject.exec(effect)?.[0]
    return prefix && second.some((other) => other.startsWith(prefix)) ? [prefix + anyContent] : []
  }))]
}
