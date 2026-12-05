import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { pick, readLang, saveLang, type Lang } from './lang'

// 乘客畫面的語言：預設繁體中文，英文是帳號頁的另一個選項。
// 寫法：const tr = useTr()；tr('Log in', '登入')。兩種語言寫在同一行，改文字時不會漏改。

export { pick, type Lang }

type LangValue = { lang: Lang; setLang: (lang: Lang) => void }

const LangContext = createContext<LangValue>({ lang: readLang(), setLang: () => undefined })

function htmlLangOf(lang: Lang): string {
  return lang === 'zh' ? 'zh-Hant-TW' : 'en'
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const initial = readLang()
    document.documentElement.lang = htmlLangOf(initial)
    return initial
  })
  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    saveLang(next)
    document.documentElement.lang = htmlLangOf(next)
  }, [])
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang])
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export function useLang(): LangValue {
  return useContext(LangContext)
}

export function useTr(): (en: string, zh: string) => string {
  const { lang } = useLang()
  return useCallback((en: string, zh: string) => pick(lang, en, zh), [lang])
}
