import { createContext, use, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { en } from './en'
import type { Dictionary } from './en'
import { zhHant } from './zh-Hant'

export type { Dictionary }
export type Language = 'en' | 'zh-Hant'
const dictionaries: Record<Language, Dictionary> = { en, 'zh-Hant': zhHant }
const storageKey = 'accessswarm.language'

function initial(): Language {
  try {
    return localStorage.getItem(storageKey) === 'zh-Hant' ? 'zh-Hant' : 'en'
  } catch {
    return 'en'
  }
}

const Context = createContext<{ t: Dictionary; language: Language; toggle: () => void } | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(initial)
  useEffect(() => {
    document.documentElement.lang = dictionaries[language].htmlLang
    try { localStorage.setItem(storageKey, language) } catch { /* Private windows may refuse storage. */ }
  }, [language])
  const value = useMemo(() => ({
    t: dictionaries[language], language, toggle: () => setLanguage((now) => now === 'en' ? 'zh-Hant' : 'en'),
  }), [language])
  return <Context value={value}>{children}</Context>
}

export function useLanguage() {
  const value = use(Context)
  if (!value) throw new Error('Missing language provider.')
  return value
}

export const useText = () => useLanguage().t
