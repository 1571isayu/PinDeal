import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

// 乘客畫面的語言：英文或繁體中文。選擇存在 localStorage，所有分頁共用。
// 寫法：const tr = useTr()；tr('Log in', '登入')。兩種語言寫在同一行，改文字時不會漏改。

import { pick, type Lang } from './lang'

export { pick, type Lang }

const LANG_KEY = 'pindeal.lang'

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

// 沒選過時：瀏覽器是中文就用中文，否則英文。
export function readLang(): Lang {
  const saved = storage()?.getItem(LANG_KEY)
  if (saved === 'en' || saved === 'zh') return saved
  const browser = globalThis.navigator?.language ?? ''
  return browser.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

type LangValue = { lang: Lang; setLang: (lang: Lang) => void }

const LangContext = createContext<LangValue>({ lang: 'en', setLang: () => undefined })

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang)
  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    storage()?.setItem(LANG_KEY, next)
    document.documentElement.lang = next === 'zh' ? 'zh-Hant-TW' : 'en'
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

// 狀態列上的切換鈕：顯示「另一種語言」，按了就切換。
export function LangToggle() {
  const { lang, setLang } = useLang()
  return (
    <button
      type="button"
      className="lang-toggle"
      onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
      aria-label={lang === 'zh' ? 'Switch to English' : '切換成中文'}
    >
      {lang === 'zh' ? 'EN' : '中'}
    </button>
  )
}
