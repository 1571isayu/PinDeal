// 語言的型別與選字函式。不含 React，伺服器端與評審頁的程式也可以用。
// 預設中文；英文是帳號頁「語言」裡的另一個選項。選擇存在 localStorage，所有分頁共用。
export type Lang = 'en' | 'zh'

export const DEFAULT_LANG: Lang = 'zh'
const LANG_KEY = 'pindeal.lang'

export function pick(lang: Lang, en: string, zh: string): string {
  return lang === 'zh' ? zh : en
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function readLang(): Lang {
  const saved = storage()?.getItem(LANG_KEY)
  return saved === 'en' || saved === 'zh' ? saved : DEFAULT_LANG
}

export function saveLang(lang: Lang): void {
  storage()?.setItem(LANG_KEY, lang)
}

// 給地圖服務（Google、Nominatim）的語言代碼。
export function mapLanguageOf(lang: Lang): string {
  return lang === 'zh' ? 'zh-TW' : 'en'
}
