// 語言的型別與選字函式。不含 React，伺服器端的程式也可以用。
export type Lang = 'en' | 'zh'

export function pick(lang: Lang, en: string, zh: string): string {
  return lang === 'zh' ? zh : en
}
